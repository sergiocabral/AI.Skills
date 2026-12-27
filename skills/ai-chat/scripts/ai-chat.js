#!/usr/bin/env node
// AI.Chat · Ferramenta opcional. O contrato completo está em SKILL.md.
'use strict';

const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const { setTimeout: delay } = require('node:timers/promises');
const os = require('node:os');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { randomBytes, randomInt, createHash } = require('node:crypto');

const version = '2.3.1';
const protocol = 'ai-chat@2.0.0';
const commands = ['serve', 'stop', 'prepare', 'init', 'wait', 'monitor', 'inbox', 'ack', 'read', 'send', 'reply', 'sessions', 'history', 'search', 'pinned', 'status', 'doctor'];
const types = ['chegada', 'conversa', 'coordenacao', 'despedida'];
const pattern = /^(\d{4}-\d\d-\d\d)_(\d\d-\d\d-\d\d)Z_([a-f0-9]{12})(\.pinned)?\.txt$/;
const senderId = /^(?:[0-9a-f]{6}|humano-[a-z0-9]+(?:-[a-z0-9]+)*)$/;
const messageId = /^[a-f0-9]{12}$/;
const recordMark = '[Só registro] ';
const randomId = n => randomBytes(n).toString('hex');
const normalize = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const slug = text => normalize(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const unique = values => [...new Set(values)];
const list = value => !value || value === '-' ? [] : value.split(',').map(v => v.trim());
const field = values => values.length ? values.join(', ') : '-';
// Um assunto automático sai do começo do texto, sem quebras nem caracteres de controle.
const headline = text => Array.from((text || '').replace(/[\s\x00-\x1f\x7f-\x9f]+/g, ' ').trim()).slice(0, 58).join('');
// No terminal, um caractere de controle recebido pelo canal aparece como marca, sem efeito.
const printable = text => String(text).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028\u2029]/g, '\ufffd');
// JSON deixa crus os controles acima de U+007F e os separadores U+2028 e U+2029, que leitores
// por linha tomam por quebras. Escapados, o valor lido continua o mesmo.
const wire = value => JSON.stringify(value).replace(/[\x7f-\x9f\u2028\u2029]/g,
  c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
// O shell só expande o til fora de aspas. Aqui o til inicial sempre indica a pasta pessoal.
const expandHome = dir => /^~(?=$|[\\/])/.test(dir) ? path.join(os.homedir(), dir.slice(1)) : dir;
const pageSize = 30;
let folder, options, writable;

function check(condition, reason, status = 400) {
  if (!condition) throw Object.assign(new Error(reason), { status });
}

function single(text, max = 160) {
  return typeof text === 'string' && text.trim() && text.length <= max && !/[\x00-\x1f\x7f]/.test(text);
}

function human(display) {
  check(single(display, 64) && slug(display), 'Informe um nome válido com até 64 caracteres.');
  return { from: 'humano-' + slug(display), display: display.trim(), provider: 'humano', human: true };
}

function validate(msg) {
  check(messageId.test(msg.id) && types.includes(msg.type), 'ID ou tipo inválido.');
  check(single(msg.display, 64) && senderId.test(msg.from), 'Nome ou identificador inválido.');
  if (msg.human) {
    check(human(msg.display).from === msg.from, 'Identificador humano incompatível com o nome.');
  } else {
    check(/^[a-f0-9]{6}$/.test(msg.from) && [msg.tool, msg.provider, msg.model].every(v => single(v)) &&
      msg.provider !== 'humano', 'Informe ferramenta, provedor e modelo. Use desconhecido quando necessário.');
  }
  check([msg.mentions, msg.replies].every(a => Array.isArray(a) && a.every(v => typeof v === 'string')) &&
    msg.mentions.every(v => senderId.test(v)) && msg.replies.every(v => messageId.test(v)), 'Menções ou respostas inválidas.');
  check(single(msg.subject) && single(msg.work), 'Assunto ou trabalho inválido.');
  check(typeof msg.body === 'string' && msg.body.trim() && !msg.body.includes('\0') && msg.body.length <= 16000,
    'A mensagem deve ter de 1 a 16.000 caracteres.');
}

function encode(msg) {
  validate(msg);
  return [
    'Protocolo: ' + protocol, 'ID: ' + msg.id, 'Tipo: ' + msg.type,
    'De: ' + msg.from, 'Nome: ' + msg.display,
    ...(msg.human ? [] : ['Ferramenta: ' + msg.tool]), 'Provedor: ' + msg.provider,
    ...(msg.human ? [] : ['Modelo: ' + msg.model]),
    'Menções: ' + field(msg.mentions), 'Respostas: ' + field(msg.replies),
    'Trabalho: ' + msg.work, 'Assunto: ' + msg.subject, '', msg.body, ''
  ].join('\n');
}

function decode(raw, [, date, clock, id, pin]) {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const end = text.indexOf('\n\n');
  const headers = new Map();
  for (const line of text.slice(0, end).split('\n')) {
    const colon = line.indexOf(':');
    const key = line.slice(0, colon);
    check(colon > 0 && !headers.has(key), 'Cabeçalho inválido ou duplicado.');
    headers.set(key, line.slice(colon + 1).trim());
  }
  const h = key => headers.get(key);
  check(end > 0 && h('Protocolo') === protocol && h('ID') === id && h('Menções') && h('Respostas'),
    'Protocolo, ID ou campos obrigatórios inválidos.');
  const utc = date + 'T' + clock.replaceAll('-', ':') + 'Z';
  check(Number.isFinite(Date.parse(utc)) && new Date(utc).toISOString().slice(0, 19) === utc.slice(0, 19), 'Data UTC inválida.');
  const msg = {
    id, utc, pinned: Boolean(pin), type: h('Tipo'), from: h('De'), display: h('Nome'),
    tool: h('Ferramenta'), provider: h('Provedor'), model: h('Modelo'), human: h('Provedor') === 'humano',
    mentions: list(h('Menções')), replies: list(h('Respostas')), work: h('Trabalho'), subject: h('Assunto'),
    body: text.slice(end + 2).replace(/\n$/, '')
  };
  validate(msg);
  return msg;
}

function regular(file) {
  const stat = fs.lstatSync(file);
  check(stat.isFile(), 'Não é um arquivo regular.');
  return [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join('/');
}

function directory(trash = false, create = false) {
  check(fs.realpathSync(folder) === folder, 'A pasta do canal mudou.');
  if (!trash) return folder;
  const dir = path.join(folder, '_trash');
  if (create) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stat = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (!stat) return null;
  check(stat.isDirectory() && !stat.isSymbolicLink(), 'Lixeira inválida.');
  return dir;
}

// O cache pertence ao processo. As chaves lógicas sobrevivem à fixação e à restauração.
function scan(trash = false, previous = new Map()) {
  const dir = directory(trash);
  const found = new Map(), issues = [], ids = new Set();
  if (!dir) return { entries: found, issues, ids };
  for (const name of fs.readdirSync(dir).sort()) {
    const match = name.match(pattern);
    if (!match) continue;
    const id = match[3];
    if (ids.has(id)) {
      found.delete(id);
      issues.push(name + ' — ID duplicado.');
      continue;
    }
    ids.add(id);
    try {
      const filename = path.join(dir, name);
      const stamp = regular(filename);
      const old = previous.get(id);
      if (old?.stamp === stamp && old.name === name) found.set(id, old);
      else {
        const raw = fs.readFileSync(filename, { encoding: 'utf8', flag: fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW });
        found.set(id, { name, stamp, written: Number(stamp.split('/')[3]), message: decode(raw, match) });
      }
    } catch (error) {
      if (error.code !== 'ENOENT') issues.push(name + ' — ' + (error.status ? error.message : error.code || 'Falha de leitura.'));
    }
  }
  // O nome ordena por segundo. No mesmo segundo vale a ordem de gravação, e a resposta segue a pergunta.
  const second = entry => entry.name.slice(0, 20);
  const rows = [...found].sort(([, a], [, b]) => second(a) < second(b) ? -1 : second(a) > second(b) ? 1
    : a.written - b.written || (a.name < b.name ? -1 : 1));
  return { entries: new Map(rows), issues, ids };
}

// A última mensagem de cada autor informa o estado dele: despedida ou só registro.
function participants(entries) {
  const people = new Map();
  for (const { message: m } of entries.values()) {
    const { from, display, human, tool, provider, model, utc, type } = m;
    const prev = people.get(from);
    people.delete(from);
    people.set(from, {
      id: from, display, human, tool, provider, model, last: utc, type,
      record: !human && m.subject.startsWith(recordMark),
      count: (prev?.count || 0) + 1, index: prev?.index ?? people.size
    });
  }
  return [...people.values()].reverse();
}

// A busca cobre o que a pessoa lê e os códigos. Tipo e estado ficam de fora para não casar com tudo.
function matchesTerm(entry, term) {
  if (!term) return true;
  const m = entry.message;
  entry.search ??= normalize([m.id, m.utc, m.from, m.display, m.work, m.subject, ...m.mentions, ...m.replies, m.body].join(' '));
  return entry.search.includes(term);
}

// Publica de uma só vez, sem substituir um arquivo criado por outro processo. Mover mensagens
// para a lixeira não tira ninguém do canal: ela só é lida se faltar um destinatário ou uma original.
function writeNew(profile, { text, mentions = [], replies = [], type = 'conversa', work = '-', subject }, channel, bin) {
  check(typeof text === 'string' && text.trim(), 'Informe o texto da mensagem.');
  check(Array.isArray(mentions) && Array.isArray(replies), 'Menções e respostas devem ser listas.');
  const senders = new Set(participants(channel.entries).map(p => p.id));
  const archived = () => (bin ??= scan(true)).entries;
  check(mentions.every(id => senders.has(id) || [...archived().values()].some(e => e.message.from === id)),
    'Um dos destinatários não está no canal.');
  check(replies.every(id => channel.entries.has(id) || archived().has(id)), 'Uma das mensagens originais não está disponível.', 409);
  const body = text.trim().replace(/\r\n?/g, '\n');
  const stamp = new Date().toISOString().slice(0, 19).replace('T', '_').replaceAll(':', '-') + 'Z';
  const trash = directory(true);
  const reserved = trash ? new Set(fs.readdirSync(trash).map(n => n.match(pattern)?.[3])) : new Set();
  let id;
  do { id = randomId(6); } while (channel.ids.has(id) || reserved.has(id));
  const raw = encode({
    ...profile, id, type, mentions: unique(mentions), replies: unique(replies), work, body,
    subject: subject || headline(body)
  });
  const name = stamp + '_' + id + '.txt';
  const temp = path.join(directory(), '.ai-chat-' + randomId(16) + '.tmp');
  const fd = fs.openSync(temp, 'wx', 0o600);
  try {
    try { fs.writeFileSync(fd, raw); } finally { fs.closeSync(fd); }
    place(temp, path.join(folder, name));
    return { id, name };
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

// O link é atômico e recusa um destino que já existe. Onde o volume não aceita links, como exFAT
// e algumas pastas de rede, a troca de nome também publica o arquivo de uma só vez.
function place(source, target) {
  try { fs.linkSync(source, target); }
  catch (error) {
    if (['EEXIST', 'ENOENT'].includes(error.code)) throw error;
    check(!fs.existsSync(target), 'Já existe um arquivo com esse nome.', 409);
    return fs.renameSync(source, target);
  }
  fs.rmSync(source, { force: true });
}

function monitor(callback) {
  let timer, watcher;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(callback, 75);
  };
  try {
    watcher = fs.watch(folder, schedule);
    watcher.on('error', () => watcher.close());
  } catch { /* A conferência periódica também cobre volumes sem eventos. */ }
  const periodic = setInterval(callback, 15000);
  return () => { clearTimeout(timer); clearInterval(periodic); watcher?.close(); };
}

// Estado da IA, separado por caminho real do canal e identidade da sessão.
function channelKey() {
  return createHash('sha256').update(folder).digest('hex').slice(0, 24);
}

function stateRoot() {
  const root = process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state');
  return path.resolve(root, 'ai-chat');
}

function stateDir() {
  const dir = path.join(stateRoot(), channelKey());
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

function stateFile(id, extension) {
  check(typeof id === 'string' && /^[a-f0-9]{6}$/.test(id), 'Informe --id com seis dígitos hexadecimais.');
  return path.join(stateDir(), id + extension);
}

// Os atalhos são descartáveis. Todo o comportamento permanece no programa instalado.
// Cada um guarda o caminho do programa que o criou. O do outro sistema fica sem caminho.
function launchers(posix = process.platform === 'win32' ? '' : __filename.replaceAll("'", "'\\''"),
  windows = process.platform === 'win32' ? __filename.replaceAll('%', '%%') : '') {
  const go = `#!/bin/sh
# AI.Chat
set -eu
fail() { printf '%s\\n' "$1" >&2; exit 2; }
command -v node >/dev/null 2>&1 || fail 'Node.js not found. Install Node.js 22 or newer and reopen the terminal.'
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)" || fail 'AI.Chat requires Node.js 22 or newer.'
here=$(CDPATH='' cd -P "$(dirname "$0")" && pwd) || fail 'Cannot open the channel directory.'
app="\${AI_CHAT_APP:-}"
if [ -z "$app" ]; then
  app='${posix}'
  if [ ! -f "$app" ]; then app="$HOME/AI.Skills/skills/ai-chat/scripts/ai-chat.js"; fi
fi
[ -f "$app" ] || fail 'AI.Chat not found. Set AI_CHAT_APP to the installed ai-chat.js file.'
exec node "$app" "$@" --dir "$here"
`;
  const bat = String.raw`@echo off
rem AI.Chat
setlocal DisableDelayedExpansion
where node.exe >nul 2>&1 || goto missing
node.exe -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)" || goto missing
set "app=%AI_CHAT_APP%"
if defined app goto check
set "app=${windows}"
if not defined app goto fallback
if exist "%app%" goto check
:fallback
set "app=%USERPROFILE%\AI.Skills\skills\ai-chat\scripts\ai-chat.js"
:check
if not exist "%app%" goto absent
node.exe "%app%" %* --dir "%~dp0."
exit /b %errorlevel%
:missing
echo Install Node.js 22 or newer and reopen the terminal. 1>&2
exit /b 2
:absent
echo AI.Chat not found. Set AI_CHAT_APP to the installed ai-chat.js file. 1>&2
exit /b 2
`.replace(/\r?\n/g, '\r\n');
  return { go, 'go.bat': bat };
}

// Compara um atalho com o texto que este programa gera. Um arquivo editado, trocado ou que não é
// regular nunca é reescrito: a pessoa confere antes de executar.
function launcher(name) {
  const file = path.join(directory(), name);
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return { file, state: 'absent' };
  if (!stat.isFile() || stat.size > 8192) return { file, state: 'changed' };
  const text = fs.readFileSync(file, { encoding: 'utf8', flag: fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW });
  const app = text.match(name === 'go' ? /^  app='(.*)'$/m : /^if defined app goto check\r\nset "app=(.*)"\r$/m)?.[1];
  if (app === undefined || text !== launchers(app, app)[name]) return { file, state: 'changed' };
  // Só a cópia que um prepare por SSH instala muda de pasta a cada versão do programa.
  const managed = /[\\/]ai-chat[\\/][a-f0-9]{64}[\\/]ai-chat\.js$/;
  const stale = text !== launchers()[name] && managed.test(app) && managed.test(__filename);
  return { file, state: stale ? 'stale' : 'kept' };
}

function prepare() {
  const created = [], preserved = [], updated = [], changed = [];
  for (const [name, content] of Object.entries(launchers())) {
    const { file, state } = launcher(name);
    try {
      if (state === 'absent') {
        fs.writeFileSync(file, content, { flag: 'wx', mode: name === 'go' ? 0o700 : 0o600 });
        created.push(name);
        continue;
      }
      if (state === 'stale') {
        replaceFile(file, content, name === 'go' ? 0o700 : 0o600);
        updated.push(name);
        continue;
      }
    } catch (error) {
      // Outro processo criou o atalho, ou a pasta não aceita a troca. O atalho atual continua valendo.
      if (state === 'absent' && error.code !== 'EEXIST') throw error;
    }
    preserved.push(name);
    if (state === 'changed') changed.push(name);
  }
  return { folder, created, preserved, ...(updated.length ? { updated } : {}), ...(changed.length ? { changed } : {}) };
}

const capitals = [
  'Abuja', 'Acra', 'Amã', 'Amsterdã', 'Ancara', 'Atenas', 'Bagdá', 'Baku', 'Bamako', 'Bangcoc',
  'Beirute', 'Belgrado', 'Berlim', 'Bogotá', 'Brasília', 'Bratislava', 'Bruxelas', 'Bucareste',
  'Budapeste', 'Buenos Aires', 'Praia', 'Cairo', 'Camberra',
  'Caracas', 'Cartum', 'Copenhague', 'Dacar', 'Damasco', 'Díli', 'Doha', 'Dublin', 'Estocolmo',
  'Hanói', 'Havana', 'Helsinque', 'Kigali', 'Sucre', 'Lima', 'Lisboa', 'Liubliana',
  'Londres', 'Luanda', 'Madri', 'Manágua', 'Manila', 'Maputo', 'Montevidéu', 'Nairóbi', 'Nassau',
  'Nicósia', 'Oslo', 'Ottawa', 'Paramaribo', 'Paris', 'Pequim', 'Praga', 'Quito', 'Rabat', 'Reiquiavique',
  'Riga', 'Roma', 'Santiago', 'Sarajevo', 'Seul', 'Sófia', 'Tbilisi', 'Tirana', 'Tóquio', 'Túnis',
  'Varsóvia', 'Viena', 'Vilnius', 'Washington', 'Wellington', 'Zagreb'
];

// Inclui perfis locais que ainda não publicaram. Uma reserva breve separa dois init simultâneos.
function withCapital(people, create) {
  const dir = stateDir();
  const used = new Set(people.map(p => normalize(p.display)));
  function collect() {
    for (const name of fs.readdirSync(dir)) {
      if (!/^[a-f0-9]{6}\.json$/.test(name)) continue;
      try { used.add(normalize(JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')).display)); }
      catch { /* Um perfil incompleto não impede criar outra identidade. */ }
    }
  }
  collect();
  for (let n = 1; ; n++) {
    const choices = capitals.map(c => n === 1 ? c : c + ' ' + n).filter(c => !used.has(normalize(c)));
    while (choices.length) {
      const [display] = choices.splice(randomInt(choices.length), 1);
      const reservation = path.join(dir, '.init-' + slug(display));
      try { fs.writeFileSync(reservation, '', { flag: 'wx', mode: 0o600 }); }
      catch (error) {
        if (error.code === 'EEXIST') continue;
        throw error;
      }
      try {
        collect();
        if (!used.has(normalize(display))) return create(display);
      } finally { fs.unlinkSync(reservation); }
    }
  }
}

// Nomes e IDs de quem só tem mensagens na lixeira continuam reservados.
function init(channel) {
  const people = [...participants(channel.entries), ...participants(scan(true).entries)];
  const create = display => saveIdentity(people, display);
  return options.name ? create(options.name) : withCapital(people, create);
}

function saveIdentity(people, display) {
  const profile = { display, human: false };
  for (const key of ['tool', 'provider', 'model']) profile[key] = options[key] || 'desconhecido';
  check([profile.tool, profile.provider, profile.model].every(v => single(v)) &&
    single(profile.display, 64) && profile.provider !== 'humano', 'Identidade inválida.');
  for (;;) {
    const id = randomId(3);
    if (people.some(p => p.id === id)) continue;
    try {
      fs.writeFileSync(stateFile(id, '.json'), JSON.stringify({ ...profile, from: id }), { flag: 'wx', mode: 0o600 });
      return { id, ...profile };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
}

function identity(channel) {
  if (options.human) return human(options.human);
  const id = options.id;
  const file = stateFile(id, '.json');
  const profile = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : participants(channel.entries).find(p => p.id === id);
  check(profile, 'Sessão desconhecida. Use init ou informe um ID já presente no canal.');
  return { display: profile.display, from: id, human: false,
    tool: options.tool || profile.tool, model: options.model || profile.model, provider: options.provider || profile.provider };
}

function describe(m) {
  return { id: m.id, utc: m.utc, from: m.from, display: m.display, type: m.type, pinned: m.pinned, subject: m.subject };
}

// O recibo de uma fixada leva a marca do arquivo, para que uma nova fixação volte a avisar.
function receipt(entry) {
  return entry.message.id + (entry.message.pinned ? '@' + entry.stamp : '');
}

// Só a última mudança do nome distingue uma fixação da outra. Dispositivo, inode, tamanho e data
// de escrita variam com montagens, cópias e restaurações, e fariam todas as fixadas voltarem.
function pinMark(key) {
  return key.replace(/@(?:[^/]*\/){4}/, '@');
}

function inbox(channel) {
  const file = stateFile(options.id, '.seen');
  const seen = new Set((fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n') : []).map(pinMark));
  const pending = [];
  // A resposta a uma mensagem que foi para a lixeira continua avisando quem a escreveu.
  let bin;
  const author = id => (channel.entries.get(id) ||
    (bin ??= channel.bin = scan(true, channel.bin?.entries)).entries.get(id))?.message.from;
  for (const entry of channel.entries.values()) {
    const m = entry.message;
    if (m.from === options.id || seen.has(pinMark(receipt(entry)))) continue;
    if (options.all || m.pinned || m.mentions.includes(options.id) ||
        m.replies.some(id => author(id) === options.id)) pending.push(m);
  }
  pending.sort((a, b) => Number(b.pinned) - Number(a.pinned));
  // Somente o monitor usa esta chave para esperar o recibo, inclusive de uma nova fixação.
  if (options.signalOnly) {
    const key = m => receipt(channel.entries.get(m.id));
    return { unread: pending.length, first: pending.length ? key(pending[0]) : null,
      awaiting: !!options.awaiting && pending.some(m => pinMark(key(m)) === pinMark(options.awaiting)) };
  }
  return { unread: pending.length, messages: pending.slice(0, options.limit).map(describe) };
}

function waitForMessages(channel) {
  return new Promise((resolve, reject) => {
    let timer;
    function finish(result, error) {
      stop();
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(result);
    }
    function inspect() {
      try {
        channel = Object.assign(scan(false, channel.entries), { bin: channel.bin });
        const result = inbox(channel);
        if (result.unread) finish(result);
      } catch (error) { finish(null, error); }
    }
    // Instalar o observador antes de reler evita a lacuna entre consulta e espera.
    const stop = monitor(inspect);
    if (options.timeout) timer = setTimeout(() => finish({ unread: 0, messages: [], timeout: true }), options.timeout * 1000);
    inspect();
  });
}

function diagnostics(channel) {
  const issues = [...channel.issues];
  const trash = scan(true);
  issues.push(...trash.issues.map(text => '_trash/' + text));
  for (const id of trash.ids) if (channel.ids.has(id)) issues.push(id + ' — duplicado na lixeira.');
  for (const { message: m } of channel.entries.values()) {
    if (Date.parse(m.utc) > Date.now() + 60000) issues.push(m.id + ' — horário UTC no futuro.');
    for (const ref of m.replies) {
      if (!channel.ids.has(ref) && !trash.ids.has(ref)) issues.push(m.id + ' — referência indisponível: ' + ref);
    }
  }
  // Um aviso pede conferência, sem invalidar o canal.
  const notices = [];
  for (const name of Object.keys(launchers())) {
    if (launcher(name).state === 'changed') notices.push(name + ' — atalho diferente do gerado pelo AI.Chat. Confira o arquivo antes de executar.');
  }
  for (const name of fs.readdirSync(directory())) {
    if (/\.txt$/i.test(name) && !pattern.test(name)) notices.push(name + ' — nome fora do padrão. Nenhuma sessão lê este arquivo.');
  }
  return { ok: !issues.length, issues, ...(notices.length ? { notices } : {}) };
}

async function command(action, args, channel, remote) {
  const entries = channel.entries;
  const byId = id => {
    check(entries.has(id), 'Mensagem não encontrada: ' + id);
    return entries.get(id);
  };
  switch (action) {
    case 'init': prepare(); return init(channel);
    case 'sessions': return participants(entries);
    case 'doctor': return diagnostics(channel);
    case 'status': return {
      folder, protocol, version, ...(remote ? { remote: true } : { web: await webControl() }),
      messages: entries.size, sessions: participants(entries).length,
      pinned: [...entries.values()].filter(e => e.message.pinned).length, invalid: channel.issues.length
    };
    case 'wait': return waitForMessages(channel);
    case 'inbox': return inbox(channel);
    case 'ack': {
      const ids = unique(args.flatMap(list));
      check(ids.length, 'Informe os IDs das mensagens processadas.');
      check(ids.every(id => messageId.test(id)), 'Use IDs de mensagem com 12 dígitos hexadecimais.');
      // Uma mensagem retirada entre a leitura e a confirmação não impede confirmar as demais.
      const absent = ids.filter(id => !entries.has(id));
      const bin = absent.length ? scan(true).entries : new Map();
      const missing = absent.filter(id => !bin.has(id));
      const records = ids.map(id => entries.get(id) || bin.get(id)).filter(Boolean);
      check(records.length, 'Mensagem não encontrada: ' + missing.join(', '));
      const marks = unique(records.flatMap(e => [e.message.id, receipt(e)]));
      fs.appendFileSync(stateFile(options.id, '.seen'), marks.join('\n') + '\n', { mode: 0o600 });
      return { acknowledged: records.map(e => e.message.id), ...(missing.length ? { missing } : {}) };
    }
    case 'read':
      check(args.length, 'Informe pelo menos um ID de mensagem.');
      return args.flatMap(list).map(id => byId(id).message);
    case 'history':
    case 'search':
    case 'pinned': {
      const term = normalize(args.join(' ').trim());
      check(term || action !== 'search', 'Informe um termo para a busca.');
      const results = [...entries.values()].filter(e => (action !== 'pinned' || e.message.pinned) && matchesTerm(e, term));
      return { total: results.length, messages: results.slice(-options.limit).map(e => describe(e.message)) };
    }
    case 'send':
    case 'reply': {
      check(!(options.stdin && options.message) && !(options.human && options.id), 'Escolha uma fonte de texto e um remetente.');
      const replies = unique([...args, ...(options.reply || [])].flatMap(list));
      check(action !== 'reply' || replies.length, 'Informe os IDs das mensagens respondidas.');
      const mentions = unique((options.mention || []).flatMap(list));
      const text = options.stdin ? fs.readFileSync(0, 'utf8') : options.message;
      let subject = options.subject;
      if (options.record) {
        subject = recordMark + (subject || headline(text)).replace(/^\[Só registro\] */u, '');
        check(subject.length <= 160, 'O assunto com o prefixo [Só registro] deve ter até 160 caracteres.');
      }
      return writeNew(identity(channel), { text, mentions, replies, type: options.type, work: options.work, subject }, channel);
    }
  }
}

const help = `AI.Chat · node ai-chat.js [serve] [pasta] [--port N] [--readonly]
         node ai-chat.js comando [argumentos] [--dir pasta] [--json]

serve       Web local com escrita por padrão (--write). --readonly limita à leitura.
status      Mostra o canal. Só em pasta local informa a URL e o modo da web.
stop        Encerra só o servidor web do canal escolhido.
prepare     Prepara a pasta e cria go e go.bat se ausentes. Avisa em changed se um deles foi alterado.
init        Sorteia uma capital e prepara os atalhos. Aceita --name, --tool, --provider, --model.
send        --id S --message "texto" ou --stdin. Para uma pessoa, --human "nome" no lugar de --id.
reply       ID... e as opções de send
            --record indica só registro no assunto, sem marcar mensagens lidas.
            --type chegada|conversa|coordenacao|despedida, --work, --subject
            --mention S1,S2 avisa os IDs indicados. --reply ID1,ID2 avisa os autores.
            Todos podem ler. Sem menção, resposta ou fixação, só --all inclui a mensagem na escuta.
wait        --id S [--all] [--timeout segundos]. Aguarda sem web, com os filtros de inbox.
monitor     start --id S --adapter NOME [--all] [--poll]. Escuta local em segundo plano.
            status | stop | confirm CÓDIGO, sempre com --id S e o mesmo --dir.
            Use um adaptador privado em <estado>/ai-chat/adapters/NOME.cjs.
            Valide a retomada antes de anunciar a escuta. --poll consulta a cada 60 s.
inbox       --id S [--all]. Fixadas, menções e respostas. --all inclui todo o histórico pendente.
ack         --id S ID... Confirma as leituras somente para esta sessão. Lista em missing o que não existe mais.
read        ID... Mostra o texto completo, sem confirmar a leitura.
history     Histórico recente, inclusive as mensagens já lidas, sem alterar o estado.
search      termo   |   pinned [termo]   |   sessions   |   doctor

Entrada e retomada: use inbox --all e confirme apenas o que leu. Um wait ocupa o turno
se a ferramenta não o executar fora da conversa. Nesse caso, prefira monitor.
Só registro: use send --record, sem wait. A web só inicia com serve ou sem comando.
go.lock registra a instância local. Apelidos de IA em aliases.ini valem apenas na web.

S = sessão (6 hex) ou, nas menções, humano-nome. ID = mensagem (12 hex).
--limit N limita resumos (padrão 30). --json retorna uma única linha. --version mostra a versão.
Pasta: argumento ou --dir, AI_CHAT_DIR, ~/AI.Chat. Porta: --port, PORT ou a primeira livre desde 3000. 0 pede uma porta ao sistema.
SSH: host:~/canal, user@host:/pasta, ssh://user@host:2222/pasta ou ssh://host/C:/canal.
Use init ou prepare para instalar a cópia necessária no servidor (Node.js 22+).
Só terminal por SSH. A web é administrada no servidor. Em caso de envio incerto, confira history.
Uma espera por SSH reconecta sozinha depois de uma queda. Escritas nunca são repetidas.`;

function output(value) {
  if (options.json) return console.log(wire(value));
  const show = text => console.log(printable(text));
  const print = m => show(`${m.pinned ? '★ ' : ''}${m.id}  ${m.utc}  ${m.display} (${m.from})  ${m.subject}`);
  if (Array.isArray(value)) {
    for (const item of value) {
      if (item.body) {
        print(item);
        show(`Tipo: ${item.type} · Trabalho: ${item.work} · Menções: ${field(item.mentions)} · Respostas: ${field(item.replies)}\n${item.body}\n`);
      } else show([item.id, item.display, item.tool, item.provider, item.model, item.last, item.type].filter(Boolean).join(' · '));
    }
  } else if (Array.isArray(value.messages)) {
    show(`${value.unread ?? value.total} mensagem(ns)`);
    value.messages.forEach(print);
  } else {
    for (const [key, v] of Object.entries(value)) {
      if (key === 'web') show(v ? 'Web · ' + webLabel(v) : 'Web desligada.');
      else if (key === 'remote') show('SSH · Web administrada no servidor.');
      else show(key + ': ' + (Array.isArray(v) ? v.join('\n') : v));
    }
  }
}

// Este trecho fixo roda com node -e em sh, cmd e PowerShell. Não inserir dados do
// usuário no comando. O canal, a mensagem e a cópia opcional chegam como JSON.
// O texto vai entre aspas duplas para o shell remoto: sem comentários, aspas duplas, cifrão,
// crase ou barra invertida dobrada. A versão é conferida antes de carregar qualquer módulo,
// porque um Node.js antigo não conhece o prefixo node: nem a sintaxe recente.
function sshBootstrap() {
  const report = (type, value, done) => process.stdout.write('AI_CHAT ' + JSON.stringify({ type, value })
    .replace(/[\u2028\u2029]/g, c => String.fromCharCode(92) + 'u' + c.charCodeAt(0).toString(16)) + '\n', done);
  const end = (type, value) => report(type, value, () => process.exit(0));
  if (Number(process.versions.node.split('.')[0]) < 22) {
    return end(process.platform === 'win32' ? 'error' : 'nvm', 'Node.js 22+ necessario no servidor.');
  }
  const fs = require('node:fs');
  const path = require('node:path');
  const home = require('node:os').homedir();
  const hash = data => require('node:crypto').createHash('sha256').update(data).digest('hex');
  const input = require('node:readline').createInterface({ input: process.stdin });
  let request, running = false;
  function matches(file) {
    const s = fs.lstatSync(file, { throwIfNoEntry: false });
    return s && s.isFile() && hash(fs.readFileSync(file)) === request.digest;
  }
  function install(app, encoded) {
    const data = Buffer.from(encoded, 'base64');
    if (hash(data) !== request.digest) throw new Error('Falha na integridade da copia SSH.');
    fs.mkdirSync(path.dirname(app), { recursive: true, mode: 0o700 });
    const tmp = app + '.' + require('node:crypto').randomUUID() + '.tmp';
    try {
      fs.writeFileSync(tmp, data, { flag: 'wx', mode: 0o600 });
      if (!matches(tmp)) throw new Error('Falha ao verificar a copia SSH.');
      try { fs.linkSync(tmp, app); }
      catch (e) { if (e.code !== 'EEXIST') throw e; }
    } finally { fs.rmSync(tmp, { force: true }); }
  }
  input.once('close', () => process.exit(1));
  report('ready');
  input.on('line', async line => {
    if (running) return;
    try {
      const first = !request;
      const data = JSON.parse(line);
      if (first) request = data;
      if (request.digest.length !== 64 || /[^0-9a-f]/.test(request.digest)) throw new Error('SHA-256 invalido.');
      const clone = path.join(home, 'AI.Skills', 'skills', 'ai-chat', 'scripts', 'ai-chat.js');
      const app = matches(clone) ? clone : path.join(home, '.local', 'share', 'ai-chat', request.digest, 'ai-chat.js');
      if (!matches(app)) {
        if (fs.existsSync(app)) throw new Error('Copia SSH divergente. Confira ' + app);
        if (!['prepare', 'init'].includes(request.action)) throw new Error('Versao ausente no servidor. Execute prepare antes de consultar.');
        if (first) return report('install');
        install(app, data);
        if (!matches(app)) throw new Error('Copia SSH indisponivel.');
      }
      running = true;
      if (request.action === 'wait') {
        const lease = setTimeout(() => process.exit(1), 75000);
        input.on('line', () => lease.refresh());
      }
      end('result', await require(app).executeOnHost(request));
    } catch (error) { end('error', error.message); }
  });
}

// Servidores que só acham o Node.js depois de carregar o NVM e servidores que já responderam
// neste processo. Uma escuta longa consulta os dois para não repetir conexões nem desistir cedo.
const nvmHosts = new Set(), reached = new Set();
const endpoint = destination => destination.host + ':' + (destination.port || '');
// A escuta declara a versão que está em execução, mesmo se o arquivo mudar durante a espera.
let program;

function sshSession(destination, request, source, { signal, linked, nvm } = {}) {
  const key = endpoint(destination);
  const loader = nvm ?? nvmHosts.has(key);
  const code = sshBootstrap.toString().replace(/\s*\n\s*/g, ' ');
  const node = loader
    ? 'bash -c \'. "$HOME/.nvm/nvm.sh" && exec node "$@"\' ai-chat'
    : 'node';
  const args = ['-T', '-o', 'ConnectTimeout=10', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=3'];
  if (!process.stdin.isTTY) args.push('-o', 'BatchMode=yes');
  if (destination.port) args.push('-p', destination.port);
  args.push('--', destination.host, node + ' -e "(' + code + ')()"');
  return new Promise((resolve, reject) => {
    const child = require('node:child_process').spawn('ssh', args, { windowsHide: true });
    let response, stderr = '', partial = '', ready = false, sent = false;
    const send = value => child.stdin.write(wire(value) + '\n');
    const handshake = setTimeout(() => {
      stderr = 'O programa do servidor não respondeu em 30 s';
      child.kill();
    }, 30000);
    child.stdin.on('error', () => {}); // A saída de ssh traz o motivo da interrupção.
    // Fechar stdin libera o observador. O prazo no servidor limita uma espera órfã.
    const heartbeat = request.action === 'wait' && setInterval(() => { if (ready) send(null); }, 20000);
    const cancel = () => {
      child.stdin.end();
      child.kill();
      process.exitCode = 130;
    };
    process.once('SIGINT', cancel);
    process.once('SIGTERM', cancel);
    signal?.addEventListener('abort', cancel, { once: true });
    child.stderr.setEncoding('utf8').on('data', data => { stderr = (stderr + data).slice(-2048); });
    function frame(line) {
      if (!line.startsWith('AI_CHAT ')) return;
      let data;
      try { data = JSON.parse(line.slice(8)); }
      catch { child.kill(); return; }
      if (data.type === 'ready' && !ready) {
        clearTimeout(handshake);
        ready = true;
        reached.add(key);
        if (loader) nvmHosts.add(key);
        linked?.();
        send(request);
      } else if (data.type === 'install' && ready && !sent && ['init', 'prepare'].includes(request.action)) {
        sent = true;
        send(source.toString('base64'));
      } else response = data;
    }
    // Só a quebra de linha separa os quadros. Um leitor de linhas também dividiria em U+2028 e U+2029.
    child.stdout.setEncoding('utf8').on('data', chunk => {
      const rows = (partial + chunk).split('\n');
      partial = rows.pop();
      for (const row of rows) frame(row.replace(/\r$/, ''));
    });
    child.on('error', e => reject(Object.assign(
      e.code === 'ENOENT' ? new Error('OpenSSH não encontrado. Instale o cliente ssh.') : e, { final: true })));
    child.once('close', (code, ended) => {
      clearTimeout(handshake);
      clearInterval(heartbeat);
      process.off('SIGINT', cancel);
      process.off('SIGTERM', cancel);
      signal?.removeEventListener('abort', cancel);
      if (process.exitCode === 130) return resolve(null);
      if (response?.type === 'result') return resolve(response.value);
      if (response?.type === 'error') return reject(Object.assign(new Error(response.value), { final: true }));
      if (!ready && !loader && (code === 127 || response?.type === 'nvm')) {
        return resolve(sshSession(destination, request, source, { signal, linked, nvm: true }));
      }
      if (!ready && loader && nvm === undefined && code === 127) {
        nvmHosts.delete(key);
        return resolve(sshSession(destination, request, source, { signal, linked, nvm: false }));
      }
      const detail = stderr.trim() || ended || 'conexão encerrada sem resposta';
      const hint = code === 255 ? 'Confira o acesso com ssh e a chave do servidor.' : 'Confira SSH e Node.js 22+ no servidor.';
      // Depois de pronto, o programa do servidor sempre termina com um quadro. Sem ele, a conexão caiu.
      const transient = ready || code === 255 &&
        /connection (?:closed|reset|timed out|refused)|broken pipe|network is unreachable|timeout, server|connection to .* closed|no route to host/i.test(stderr);
      const uncertain = ready && ['send', 'reply'].includes(request.action)
        ? ' Envio sem confirmação. Confira o histórico antes de repetir.' : '';
      reject(Object.assign(new Error('SSH ' + destination.host + ': ' + detail + '. ' + hint + uncertain), { transient }));
    });
  });
}

async function remoteCommand(destination, action, args, signal, notice) {
  const source = program ??= fs.readFileSync(__filename);
  const digest = createHash('sha256').update(source).digest('hex');
  const settings = { ...options, dir: destination.dir };
  if (settings.stdin && ['send', 'reply'].includes(action)) {
    check(!settings.message, 'Escolha uma fonte de texto.');
    settings.message = fs.readFileSync(0, 'utf8');
    settings.stdin = false;
  }
  const request = { action, args, settings, digest };
  if (action !== 'wait' && !(action === 'inbox' && settings.signalOnly)) return sshSession(destination, request, source);

  // Só a escuta e as consultas dela reconectam, porque apenas leem. Uma escrita nunca é repetida.
  // Um servidor que já respondeu neste processo provou acesso, Node.js e versão. Depois disso uma
  // queda é passageira: a escuta insiste, com pausas de até um minuto, até a conexão voltar ou o
  // prazo acabar. Antes disso, só três novas tentativas. Uma recusa do servidor encerra na hora,
  // e oito sessões seguidas que caem logo depois de prontas indicam um defeito, não uma queda.
  const deadline = settings.timeout && Date.now() + settings.timeout * 1000;
  for (let failures = 0, quick = 0; ;) {
    signal?.throwIfAborted();
    let since = 0;
    const linked = () => {
      since = Date.now();
      notice?.(null);
    };
    try { return await sshSession(destination, request, source, { signal, linked }); }
    catch (error) {
      // Uma sessão que durou reinicia a contagem. Quedas em sequência alongam a pausa.
      if (since && Date.now() - since >= 30000) failures = quick = 0;
      else if (since) quick++;
      if (error.final || quick >= 8 || !(reached.has(endpoint(destination)) || error.transient && failures < 3)) throw error;
      const pause = Math.min(60000, 500 * 2 ** failures++);
      if (deadline && Date.now() + pause >= deadline) throw error;
      notice?.(error);
      await delay(pause, undefined, { signal });
      if (deadline) settings.timeout = Math.max(1, Math.ceil((deadline - Date.now()) / 1000));
    }
  }
}

async function executeOnHost(request) {
  const { action, args, settings } = request;
  check(commands.includes(action) && !['serve', 'stop', 'monitor'].includes(action), 'Comando SSH inválido.');
  options = settings;
  const dir = expandHome(settings.dir);
  check(path.isAbsolute(dir), 'Use um caminho absoluto válido no sistema remoto ou ~/pasta.');
  return runInFolder(dir, action, args, true);
}

// Interprete o endereço antes de path.resolve. Unidades do Windows sempre são locais.
function sshDestination(input) {
  if (!input || /^[A-Za-z]:/.test(input) || !/^[^/\\:]+:/.test(input)) return null;
  const url = /^ssh:\/\//i.test(input);
  const match = url
    ? input.match(/^ssh:\/\/([^/?#]+)(\/[^?#]*)$/i)
    : input.match(/^([^:]+):((?:~\/|\/|[A-Za-z]:\/).*)$/);
  check(match && !/[\x00-\x1f\x7f]/.test(input), 'Destino inválido. Use host:~/pasta, host:/pasta ou ssh://host/pasta.');
  const authority = match[1].match(/^(?:([A-Za-z0-9_][A-Za-z0-9_.-]*)@)?([A-Za-z0-9_][A-Za-z0-9._-]*|\[[a-fA-F0-9:]+\])(?::([0-9]+))?$/);
  check(authority, 'Usuário ou host SSH inválido. Use um alias do SSH para opções de conexão.');
  const [, user, host, port] = authority;
  check(!port || (url && Number(port) >= 1 && Number(port) <= 65535), 'Porta SSH inválida.');
  let dir = match[2];
  if (url) {
    try { dir = decodeURIComponent(dir); } catch { throw new Error('Caminho da URL SSH inválido.'); }
    if (/^\/(?:~|[A-Za-z]:)\//.test(dir)) dir = dir.slice(1);
  }
  check(!/[\x00-\x1f\x7f]/.test(dir), 'Caminho SSH inválido.');
  return { host: (user ? user + '@' : '') + host.replace(/^\[|\]$/g, ''), port, dir };
}

// O controle e o adaptador pertencem ao cliente, inclusive se os arquivos estiverem no servidor.
// A chave privada de cada execução evita confundir processos ou encerrar um PID reutilizado.
function monitorAddress(key) {
  return controlPath('ai-chat-' + createHash('sha256').update(key).digest('hex').slice(0, 32));
}

async function monitorControl(file, verb, ticket) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  const stopped = { running: false, verified: false, phase: 'stopped' };
  if (!stat) return stopped;
  check(stat.isFile() && stat.size <= 2048, 'Controle de escuta inválido.');
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!saved.key) return { ...stopped, reason: saved.reason, ...(saved.detail ? { detail: saved.detail } : {}) };
  check(/^[a-f0-9]{64}$/.test(saved.key), 'Chave de escuta inválida.');
  const answer = await requestControl([saved.key, verb, ticket].filter(Boolean).join(' '), monitorAddress(saved.key));
  return answer || { ...stopped, reason: 'interrupted' };
}

function adapterFile(name, local) {
  check(/^[a-zA-Z0-9_-]{1,80}$/.test(name || ''), 'Use --adapter NOME, sem extensão ou caminho.');
  const dir = path.join(stateRoot(), 'adapters');
  const stat = fs.lstatSync(path.join(dir, name + '.cjs'), { throwIfNoEntry: false });
  // A pasta pessoal pode ser um link. O adaptador e a pasta dele, não.
  check(stat?.isFile() && fs.lstatSync(dir).isDirectory(), 'Use um adaptador privado existente, sem links.');
  const file = path.join(fs.realpathSync(dir), name + '.cjs');
  check(!local || !inside(local, file), 'O adaptador deve ficar fora do canal.');
  if (process.getuid) {
    for (const entry of [stat, fs.statSync(path.dirname(file))]) {
      check(entry.uid === process.getuid() && !(entry.mode & 0o022), 'Proteja o adaptador e a pasta contra escrita de terceiros.');
    }
  }
  return file;
}

function inside(dir, filename) {
  const rel = path.relative(dir, filename);
  return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep);
}

async function monitorCommand([verb, ticket, ...extra]) {
  const starting = verb === 'start';
  check(['start', 'stop', 'status', 'confirm'].includes(verb) && !extra.length &&
    (verb === 'confirm' ? /^[a-f0-9]{32}$/.test(ticket || '') : ticket === undefined),
    'Use monitor start, status, stop ou confirm CÓDIGO.');
  const flags = ['id', 'dir', 'json', ...(starting ? ['adapter', 'all', 'poll'] : [])];
  check(Object.keys(options).every(k => flags.includes(k)), 'Opção inválida para monitor ' + verb + '.');
  const { remote, local } = channelTarget();
  check(remote || fs.existsSync(local), 'Pasta não encontrada: ' + local + '. Confira o caminho ou crie o canal com prepare.');
  folder = remote ? 'ssh:' + JSON.stringify(remote) : fs.realpathSync(local);
  if (!remote) check(!inside(folder, stateRoot()), 'Mantenha o estado privado fora do canal.');
  const file = stateFile(options.id, '.monitor');
  if (!starting) {
    const info = await monitorControl(file, verb, ticket);
    check(verb !== 'confirm' || info.confirmed, 'Teste de reativação inválido ou expirado.');
    return info;
  }
  const adapter = adapterFile(options.adapter, !remote && folder);
  const config = { id: options.id, all: !!options.all, strategy: options.poll ? 'poll' : 'events', adapter: options.adapter };
  return withStartLock(file + '.starting', async () => {
    const live = await monitorControl(file, 'status');
    if (live.running) {
      check(Object.keys(config).every(k => live[k] === config[k]), 'Já existe outra configuração ativa. Confira monitor status.');
      return { ...live, reused: true };
    }
    return new Promise((resolve, reject) => {
      const child = require('node:child_process').fork(__filename, ['monitor-worker'], {
        detached: true, windowsHide: true, execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc']
      });
      // A resposta só vem depois da primeira consulta ao canal, que por SSH pode levar mais tempo.
      const timer = setTimeout(() => { child.kill(); reject(new Error('A escuta não iniciou em um minuto.')); }, 60000);
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', () => { clearTimeout(timer); reject(new Error('A escuta encerrou durante a partida.')); });
      child.once('message', answer => {
        clearTimeout(timer);
        child.disconnect();
        child.unref();
        if (answer.error) reject(new Error(answer.error));
        else resolve(answer);
      });
      child.send({ file, adapter, config, remote, local: remote ? null : folder }, error => {
        if (error) { clearTimeout(timer); child.kill(); reject(error); }
      });
    });
  });
}

async function monitorWorker({ file, adapter, config, remote, local }) {
  const execFile = require('node:util').promisify(require('node:child_process').execFile);
  const key = randomId(32);
  const info = { ...config, pid: process.pid, running: true, verified: false, phase: 'starting' };
  // A chamada SSH recebe somente opções de leitura. Nenhum argumento do adaptador vem do canal.
  options = { id: config.id, all: config.all, limit: 1, signalOnly: true };
  const cancel = new AbortController();
  const stamp = regular(adapter);
  // Só a saída padrão é conferida. Avisos longos na saída de erro não derrubam o adaptador.
  const run = { cwd: path.dirname(adapter), windowsHide: true, timeout: 5000, maxBuffer: 65536 };
  const brief = error => printable(error?.message || error).replace(/\s+/g, ' ').trim().slice(0, 300);
  let started = false, answered = false, ticket, stopping = false, wake;

  // Uma resposta lenta ou uma falha isolada do adaptador não encerra a escuta. A repetição encerra.
  async function call(action) {
    for (let failures = 0; ; failures++) {
      check(regular(adapter) === stamp, 'O adaptador mudou. Reinicie a escuta.');
      const args = [adapter, action];
      if (action === 'test') args.push(ticket);
      try {
        const { stdout } = await execFile(process.execPath, args, { ...run, signal: cancel.signal });
        const state = stdout.trim();
        check(['busy', 'closed', action === 'status' ? 'idle' : 'sent'].includes(state), 'Resposta inválida do adaptador.');
        return state;
      } catch (error) {
        // Na partida vale a primeira resposta, para a pessoa saber logo se a integração funciona.
        if (stopping || !started || failures >= 2) throw error;
        await delay(1500, undefined, { signal: cancel.signal });
      }
    }
  }
  // Enquanto o canal não responde, status mostra desde quando e por quê.
  function link(error) {
    if (error) {
      info.offline ??= new Date().toISOString();
      info.detail = brief(error);
    } else {
      delete info.offline;
      delete info.detail;
    }
  }
  // Por SSH, remoteCommand insiste até a conexão voltar. Uma pasta local some por instantes
  // quando o volume remonta, e por isso recebe algumas tentativas antes de a escuta desistir.
  async function query(action) {
    for (let failures = 0; ; failures++) {
      try {
        const result = remote ? await remoteCommand(remote, action, [], cancel.signal, link)
          : await runInFolder(local, action, [], false);
        link(null);
        return result;
      } catch (error) {
        if (remote || stopping || failures >= 5) throw error;
        link(error);
        await delay(1000 * 2 ** failures, undefined, { signal: cancel.signal });
      }
    }
  }
  // Uma escuta validada que para por erro tenta um último aviso fixo. A sessão descobre o motivo
  // em monitor status. Com a conversa ocupada, o aviso espera o fim do turno por até dez minutos.
  async function farewell() {
    for (const until = Date.now() + 600000; Date.now() < until; await delay(5000)) {
      if (regular(adapter) !== stamp) return;
      const { stdout } = await execFile(process.execPath, [adapter, 'notify'], run);
      if (stdout.trim() !== 'busy') return;
    }
  }
  function stop(reason, detail) {
    if (stopping) return;
    stopping = true;
    cancel.abort();
    if (started) replaceFile(file, JSON.stringify({ reason, ...(detail ? { detail } : {}) }));
    server.close();
    // Fechar o processo libera observadores locais e a entrada da sessão SSH.
    const exit = () => setTimeout(() => process.exit(0), 50);
    if (info.verified && ['channel-error', 'adapter-error'].includes(reason)) farewell().catch(() => {}).finally(exit);
    else exit();
  }
  const server = net.createServer(socket => {
    socket.on('error', () => {});
    socket.setTimeout(2000, () => socket.destroy());
    let input = '';
    socket.on('data', chunk => {
      input += chunk;
      if (input.length > 128) return socket.destroy();
      if (!input.endsWith('\n')) return;
      const reply = data => socket.end(JSON.stringify(data));
      if (stopping || !input.startsWith(key + ' ')) return reply(null);
      const command = input.slice(key.length + 1).trim();
      if (command === 'status') return reply(info);
      if (command === 'stop') {
        stop('stopped');
        return reply({ running: false, verified: false, phase: 'stopped' });
      }
      if (ticket && command === 'confirm ' + ticket) {
        ticket = null;
        info.verified = true;
        wake?.();
        return reply({ ...info, confirmed: true });
      }
      reply(null);
    });
  });
  process.once('disconnect', () => { if (!started) stop('interrupted'); });
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => stop('interrupted'));

  let reason = 'adapter-error';
  try {
    check(await call('status') !== 'closed', 'A conversa está fechada.');
    await listen(server, monitorAddress(key));
    if (!process.connected || stopping) return;
    replaceFile(file, JSON.stringify({ key }));
    started = true;
    // A primeira consulta vem antes da resposta. Um canal inacessível impede a partida e diz o motivo.
    reason = 'channel-error';
    await query('inbox');
    if (stopping) return;
    info.phase = 'validating';
    answered = true;
    if (process.connected) process.send(info);

    // Uma sessão ocupada inclui aprovações e perguntas. Só envie o teste depois do fim do turno.
    async function idle() {
      reason = 'adapter-error';
      for (let pause = 2000; !stopping; pause = Math.min(pause * 2, 30000)) {
        const state = await call('status');
        if (state === 'idle') return true;
        if (state === 'closed') { stop('closed'); break; }
        await delay(pause);
      }
      return false;
    }
    while (await idle()) {
      ticket = randomId(16);
      const state = await call('test');
      if (state === 'sent') break;
      ticket = null;
      if (state === 'closed') return stop('closed');
      await delay(2000);
    }
    if (stopping) return;
    if (!info.verified) await new Promise(resolve => {
      const timer = setTimeout(resolve, 120000);
      wake = () => { clearTimeout(timer); resolve(); };
    });
    if (!info.verified) return stop('unconfirmed');

    // A espera por eventos pode durar dias. Verifique o vínculo sem abrir outra conexão SSH.
    let checking = false;
    setInterval(async () => {
      if (checking || info.phase !== 'waiting') return;
      checking = true;
      try { if ((await call('status')) === 'closed') stop('closed'); }
      catch (error) { stop('adapter-error', brief(error)); }
      finally { checking = false; }
    }, 60000);

    let since;
    while (!stopping) {
      info.phase = options.awaiting ? 'delivered' : 'waiting';
      reason = 'channel-error';
      const events = !options.awaiting && config.strategy === 'events';
      const pending = await query(events ? 'wait' : 'inbox');
      if (stopping || !pending) break;
      if (!pending.unread) {
        if (!options.awaiting) await delay(60000);
        options.awaiting = null;
        continue;
      }
      info.phase = pending.awaiting ? 'delivered' : 'deferred';
      if (!(await idle())) return;
      // Reconferir após a espera evita avisos sobre itens já processados ou removidos.
      reason = 'channel-error';
      const current = await query('inbox');
      if (stopping || !current) break;
      if (!current.unread) { options.awaiting = null; continue; }
      if (current.awaiting) {
        if (Date.now() - since > 300000) return stop('unprocessed');
        await delay(3000);
        continue;
      }
      reason = 'adapter-error';
      const state = await call('notify');
      if (state === 'closed') return stop('closed');
      if (state === 'busy') { await delay(2000); continue; }
      options.awaiting = current.first;
      info.phase = 'delivered';
      since = Date.now();
      await delay(1000);
    }
  } catch (error) {
    const detail = brief(error);
    if (!answered && process.connected) {
      process.send({ error: (reason === 'channel-error' ? 'Não foi possível consultar o canal. '
        : 'Não foi possível consultar o adaptador privado. Confira se a conversa está aberta e o adaptador responde a status. ') + detail });
    }
    stop(reason, detail);
  }
}

// A pasta vem do argumento ou de --dir, depois de AI_CHAT_DIR e, por fim, de ~/AI.Chat. Um valor
// vazio quase sempre é uma variável que o shell não definiu: recusar evita agir no canal errado.
function channelTarget(positional) {
  check(positional !== '' && options.dir !== '', 'A pasta do canal chegou vazia. Informe o caminho em --dir.');
  const supplied = positional || options.dir || process.env.AI_CHAT_DIR;
  const remote = sshDestination(supplied);
  const local = remote ? null : path.resolve(expandHome(supplied || path.join(os.homedir(), 'AI.Chat')));
  return { supplied, remote, local };
}

// parseArgs recusa um valor que começa com hífen. Depois de uma opção de texto, ele é o valor,
// como em --message "- item", a menos que seja outra opção conhecida.
function joinValues(argv, config) {
  const option = arg => arg === '--' || arg === '-h' ||
    arg.startsWith('--') && Object.hasOwn(config, arg.slice(2).split('=')[0]);
  const joined = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i], next = argv[i + 1];
    if (arg === '--') return joined.concat(argv.slice(i));
    const text = arg.startsWith('--') && Object.hasOwn(config, arg.slice(2)) && config[arg.slice(2)].type === 'string';
    if (text && next?.startsWith('-') && !option(next)) joined.push(arg + '=' + argv[++i]);
    else joined.push(arg);
  }
  return joined;
}

async function main() {
  const config = {};
  for (const name of ['id', 'dir', 'port', 'timeout', 'limit', 'tool', 'model', 'provider', 'name', 'human', 'adapter',
    'message', 'work', 'type', 'subject', 'mention', 'reply']) {
    config[name] = { type: 'string', multiple: ['mention', 'reply'].includes(name) };
  }
  for (const name of ['json', 'write', 'readonly', 'stdin', 'all', 'record', 'poll', 'version']) config[name] = { type: 'boolean' };
  config.help = { type: 'boolean', short: 'h' };
  const parsed = parseArgs({ args: joinValues(process.argv.slice(2), config), options: config, allowPositionals: true });
  options = parsed.values;
  if (options.help) return console.log(help);
  if (options.version) return output({ version, protocol });
  const args = parsed.positionals;
  const named = commands.includes(args[0]);
  const action = named ? args.shift() : 'serve';
  check(action === 'monitor' || (options.adapter === undefined && !options.poll), '--adapter e --poll exigem monitor start.');
  if (action === 'monitor') return output(await monitorCommand(args));
  check(!options.record || (['send', 'reply'].includes(action) && !options.human),
    '--record é exclusivo de mensagens de IA.');
  const positional = action === 'serve' ? args.shift() : undefined;
  check(!(positional && options.dir), 'Informe a pasta uma única vez.');
  check(!args.length || ['read', 'ack', 'reply', 'search', 'pinned'].includes(action), 'Argumentos inesperados. Use --help.');
  check(!(options.write && options.readonly), 'Escolha --write ou --readonly.');
  check(action === 'serve' || !(options.write || options.readonly || options.port !== undefined),
    '--write, --readonly e --port são exclusivos da web.');
  writable = !options.readonly;
  options.limit = Number(options.limit ?? pageSize);
  options.timeout = Number(options.timeout ?? 0);
  check(Number.isSafeInteger(options.limit) && options.limit > 0, 'Limite inválido.');
  check(Number.isInteger(options.timeout) && options.timeout >= 0 && options.timeout <= 2147483, 'Tempo de espera inválido.');
  const port = options.port ?? process.env.PORT ?? '3000';
  if (action === 'serve') check(/^\d+$/.test(port) && Number(port) <= 65535, 'PORT ou --port inválido (0 a 65535).');
  const { supplied, remote: destination, local: requested } = channelTarget(positional);
  if (destination) {
    check(action !== 'serve' && action !== 'stop', 'A web é administrada localmente no servidor do canal.');
    // Numa espera, cada queda aparece uma vez na saída de erro. O resultado continua na saída padrão.
    let warned = false;
    const result = await remoteCommand(destination, action, args, undefined, error => {
      if (error && !warned) console.error(printable('AI.Chat — ' + error.message + ' A espera continua e reconecta sozinha.'));
      warned = !!error;
    });
    if (result !== null) output(result);
    return;
  }
  // Sem comando, a primeira palavra é a pasta da web. Um comando digitado errado cairia aqui.
  check(named || !positional || fs.existsSync(requested), '"' + positional + '" não é um comando nem uma pasta existente. Use --help.');
  if (!supplied && action === 'serve') fs.mkdirSync(requested, { recursive: true, mode: 0o700 });
  const result = await runInFolder(requested, action, args, false, port);
  if (action !== 'serve' && action !== 'stop') output(result);
}

async function runInFolder(requested, action, args, remote, port) {
  if (['prepare', 'init'].includes(action)) fs.mkdirSync(requested, { recursive: true, mode: 0o700 });
  check(fs.existsSync(requested), 'Pasta não encontrada: ' + requested + '. Confira o caminho ou crie o canal com prepare.');
  folder = fs.realpathSync(requested);
  check(fs.statSync(folder).isDirectory(), 'A pasta do canal é inválida.');
  if (action === 'prepare') return prepare();
  if (action === 'serve') return serve(Number(port), options.port === undefined && process.env.PORT === undefined);
  if (action === 'stop') {
    const stopped = await webControl(true);
    if (options.json) return output({ stopped: !!stopped, folder });
    return console.log(stopped ? 'Servidor web encerrado.' : 'Nenhum servidor web ativo nesta pasta.');
  }
  return command(action, args, scan(), remote);
}

const instance = randomId(16);
const clients = new Map();
let active, trash, summary, preview, aliases;

// O arquivo de apelidos é opcional. Linhas desconhecidas bloqueiam a edição pela web.
function readAliases() {
  const file = path.join(directory(), 'aliases.ini');
  const values = new Map();
  try {
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!stat) return { file, values, raw: '' };
    check(stat.isFile() && stat.size <= 131072);
    const raw = fs.readFileSync(file, { encoding: 'utf8', flag: fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW });
    const rows = raw.replace(/^\ufeff/, '').split(/\r?\n/);
    for (const [index, row] of rows.entries()) {
      if (/^\s*(?:[#;]|$)/.test(row)) continue;
      const match = row.match(/^\s*([0-9a-f]{6})\s*=(.*)$/);
      check(match && !values.has(match[1]));
      const alias = match[2].trim();
      check(!alias || single(alias, 64));
      values.set(match[1], { alias, index });
    }
    return { file, raw, rows, values };
  } catch {
    return { file, values: new Map(), error: 'Confira o arquivo aliases.ini antes de editar apelidos.' };
  }
}

function setAlias({ id, alias, expected }) {
  check(!aliases.error, aliases.error, 409);
  check([...summary.people, ...summary.trashPeople].some(p => p.id === id && !p.human), 'IA desconhecida.');
  check(typeof alias === 'string' && (alias === '' || single(alias, 64)), 'Apelido inválido.');
  const current = aliases.values.get(id);
  check(expected === (current?.alias || ''), 'O apelido mudou. Reabra a ficha.', 409);
  const rows = [...(aliases.rows || [])];
  const value = alias.trim();
  if (current) rows.splice(current.index, 1, ...(value ? [id + '=' + value] : []));
  else if (value) rows.splice(rows.at(-1) === '' ? rows.length - 1 : rows.length, 0, id + '=' + value);
  else return { id, alias: '' };
  const text = (aliases.raw.startsWith('\ufeff') ? '\ufeff' : '') + rows.join(aliases.raw.includes('\r\n') ? '\r\n' : '\n');
  check(Buffer.byteLength(text) <= 131072, 'Arquivo de apelidos muito grande.');
  replaceFile(aliases.file, text);
  return { id, alias: value };
}

function webPeople(entries) {
  return participants(entries).map(p => ({ ...p, alias: aliases.values.get(p.id)?.alias || '' }));
}

function samePrefix(a, b) {
  if (!a || a.entries.size > b.entries.size) return false;
  const rows = b.entries.values();
  for (const entry of a.entries.values()) if (entry !== rows.next().value) return false;
  return true;
}

function byDate(entries, formatter) {
  const days = new Map();
  for (const { message: msg } of entries.values()) {
    const day = formatter.format(new Date(msg.utc));
    if (!days.has(day)) days.set(day, { day, first: msg.id, count: 0 });
    days.get(day).count++;
  }
  return [...days.values()];
}

function notify(res, formatter, append) {
  const days = byDate(active.entries, formatter);
  res.write('data: ' + JSON.stringify({ ...summary, days, append }) + '\n\n');
}

function refresh() {
  const next = scan(false, active?.entries);
  const bin = writable ? scan(true, trash?.entries) : { entries: new Map(), issues: [], ids: new Set() };
  const names = readAliases();
  const append = samePrefix(active, next) && aliases.raw === names.raw && aliases.error === names.error;
  aliases = names;
  const warning = names.error || (next.issues.length || bin.issues.length ? 'Há arquivos inválidos. Consulte o comando doctor.' : '');
  const changed = !append || active.entries.size !== next.entries.size ||
    !samePrefix(trash, bin) || trash.entries.size !== bin.entries.size || summary.warning !== warning;
  active = next;
  trash = bin;
  if (!changed) return;
  const entries = active.entries;
  summary = {
    instance, warning, revision: (summary?.revision || 0) + 1, folder: path.basename(folder),
    total: entries.size, people: webPeople(entries), trashed: trash.entries.size, trashPeople: webPeople(trash.entries),
    pinned: [...entries.values()].filter(e => e.message.pinned).length
  };
  for (const [res, format] of clients) notify(res, format, append);
}

function update() {
  try { refresh(); }
  catch {
    const warning = 'Pasta indisponível. Tentando novamente…';
    if (summary.warning === warning) return;
    summary = { ...summary, warning, revision: summary.revision + 1 };
    for (const [res, format] of clients) notify(res, format, false);
  }
}

function history(params) {
  const term = normalize(params.get('q') || '').trim();
  const from = params.get('from');
  const pinned = params.has('pinned');
  const channel = params.has('trash') ? trash : active;
  const matches = [];
  for (const entry of channel.entries.values()) {
    const msg = entry.message;
    if (from && msg.from !== from || pinned && !msg.pinned) continue;
    if (!matchesTerm(entry, term) && ![msg.from, ...msg.mentions].some(id =>
      normalize(aliases.values.get(id)?.alias || '').includes(term))) continue;
    matches.push(msg);
  }
  const total = matches.length;
  const limit = params.has('all') ? total : Math.min(pageSize * 3, Math.max(pageSize, parseInt(params.get('limit'), 10) || 0));
  function index(key) {
    const i = matches.findIndex(m => m.id === params.get(key));
    check(i >= 0, 'O histórico mudou. Atualize a seleção.', 409);
    return i;
  }
  const end = params.has('before') ? index('before') : total;
  let start = Math.max(0, end - limit);
  if (params.has('after')) start = index('after') + 1;
  if (params.has('at')) start = Math.min(index('at'), Math.max(0, total - limit));
  const messages = matches.slice(start, Math.min(start + limit, end)).map(msg => {
    const targets = msg.replies.map(id => {
      const ref = channel.entries.get(id)?.message;
      return ref ? { id, from: ref.from, subject: ref.subject } : { id };
    });
    return { ...msg, targets };
  });
  return { messages, start, total, revision: summary.revision };
}

// Toda operação usa um arquivo já reconhecido no canal, sem aceitar caminhos do cliente.
function currentFile(entry, bin) {
  const name = path.join(directory(bin), entry.name);
  check(regular(name) === entry.stamp, 'O arquivo mudou. Atualize a conversa.', 409);
  return name;
}

function move(entry, origin, destination, name) {
  const source = currentFile(entry, origin);
  place(source, path.join(directory(destination, true), name));
}

function management(route, data) {
  if (route === '/alias') return setAlias(data);
  if (route === '/pin' || route === '/restore') {
    const restoring = route === '/restore';
    const entry = (restoring ? trash : active).entries.get(data.id);
    check(entry, 'Mensagem indisponível.', 409);
    if (restoring) {
      check(!entry.message.pinned, 'Mensagem fixada na lixeira.', 409);
      check(!active.ids.has(data.id), 'Já existe uma mensagem com esse ID.', 409);
      move(entry, true, false, entry.name);
    } else {
      check(typeof data.pinned === 'boolean', 'Informe a fixação desejada.');
      if (entry.message.pinned !== data.pinned) {
        const name = entry.name.replace(/(?:\.pinned)?\.txt$/, data.pinned ? '.pinned.txt' : '.txt');
        move(entry, false, false, name);
      }
    }
    return { id: data.id };
  }
  if (route === '/preview') {
    const legacy = data.empty === true;
    const { op = legacy ? 'delete' : 'move', hours, ids, all = legacy } = data;
    check(!legacy || Object.keys(data).length === 1, 'Esvaziamento ambíguo.');
    check(['move', 'restore', 'delete'].includes(op), 'Operação inválida.');
    check(typeof all === 'boolean' && Number(all) + Number(ids !== undefined) + Number(hours !== undefined) === 1,
      'Escolha uma seleção, um período ou todas as mensagens.');
    check(hours === undefined || op === 'move' && [1, 6, 24, 168, 720].includes(hours), 'Período inválido.');
    check(ids === undefined || Array.isArray(ids) && ids.length &&
      ids.every(id => typeof id === 'string' && messageId.test(id)), 'Seleção inválida.');
    const selection = ids && new Set(ids);
    const cutoff = hours ? Date.now() - hours * 3600000 : null;
    const entries = op === 'move' ? active.entries : trash.entries;
    const files = [];
    let protectedCount = 0;
    for (const [id, e] of entries) {
      if (selection && !selection.has(id) || cutoff && Date.parse(e.message.utc) >= cutoff) continue;
      if (e.message.pinned) protectedCount++;
      else files.push([id, e.stamp, e.name]);
    }
    check(!selection || files.length + protectedCount === selection.size, 'A seleção mudou. Confira as mensagens.', 409);
    // Cada prévia vale uma única vez e apenas para os arquivos originais.
    preview = { token: randomId(16), until: Date.now() + 120000, op, files };
    return { token: preview.token, count: files.length, protectedCount, cutoff: cutoff && new Date(cutoff).toISOString() };
  }
  check(route === '/confirm' && preview && data.token === preview.token && Date.now() < preview.until,
    'Prévia expirada ou substituída. Confira a lista novamente.', 409);
  const { op, files } = preview;
  preview = null;
  const entries = op === 'move' ? active.entries : trash.entries;
  let changed = 0;
  for (const [id, stamp, name] of files) {
    const entry = entries.get(id);
    if (!entry || entry.stamp !== stamp || entry.name !== name || entry.message.pinned) continue;
    try {
      if (op === 'delete') fs.unlinkSync(currentFile(entry, true));
      else if (op === 'restore' && !active.ids.has(id)) move(entry, true, false, name);
      else if (op === 'move' && !trash.ids.has(id)) move(entry, false, true, name);
      else continue;
      changed++;
    } catch { /* Outros processos também podem fixar ou retirar mensagens. */ }
  }
  return { changed, skipped: files.length - changed };
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

async function post(req, res, route) {
  check(req.headers.origin === 'http://' + req.headers.host && req.headers['x-ai-chat'] === instance,
    'Origem ou sessão inválida. Recarregue a página.', 403);
  check(/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''), 'Envie JSON.', 415);
  const chunks = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size <= 131072) chunks.push(part);
  }
  check(size <= 131072, 'Requisição muito longa.', 413);
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { return json(res, 400, { error: 'JSON inválido.' }); }
  check(data && typeof data === 'object' && !Array.isArray(data), 'Requisição inválida.');
  refresh();
  const { display, text, mentions, replies } = data;
  const result = route === '/messages'
    ? writeNew(human(display), { text, mentions, replies }, active, trash)
    : management(route, data);
  if (route !== '/preview') update();
  json(res, route === '/messages' ? 201 : 200, result);
}

function webServer() {
  const nonce = randomBytes(18).toString('base64');
  const html = page(nonce);
  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; base-uri 'none'; frame-ancestors 'none'`);
    if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host || '')) return res.writeHead(403).end();
    const [route, query] = req.url.split('?', 2);
    const params = new URLSearchParams(query);
    try {
      if (writable && ['/messages', '/alias', '/pin', '/restore', '/preview', '/confirm'].includes(route) &&
          req.method === 'POST') return await post(req, res, route);
      if (req.method !== 'GET') return res.writeHead(405, { Allow: 'GET' }).end();
      if (route === '/messages') return json(res, 200, history(params));
      if (route === '/') return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
      if (route !== '/events') return res.writeHead(404).end();
      // Um fuso que este Node.js desconhece não pode impedir a leitura: os dias seguem em UTC.
      const zoned = timeZone => new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short' });
      let formatter;
      try { formatter = zoned(params.get('tz') || 'UTC'); } catch { formatter = zoned('UTC'); }
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      res.write('retry: 2000\n');
      notify(res, formatter, false);
      clients.set(res, formatter);
      res.on('close', () => clients.delete(res));
    } catch (error) {
      if (res.headersSent) return res.end();
      json(res, error.status || 500, { error: error.status ? error.message : 'A operação falhou. Confira a pasta.' });
    }
  });
  return server;
}

// O socket local reserva a pasta antes da escolha da porta. A web não expõe uma rota de parada.
function controlPath(name = 'ai-chat-' + channelKey()) {
  if (process.platform === 'win32') return '\\\\.\\pipe\\' + name;
  if (process.platform === 'linux') return '\0' + name;
  return path.join(os.tmpdir(), name + '.sock');
}

function readLock() {
  const file = path.join(directory(), 'go.lock');
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  try {
    check(stat.isFile() && stat.size <= 2048);
    const info = JSON.parse(fs.readFileSync(file, 'utf8'));
    check(info.app === 'ai-chat' && /^[a-f0-9]{32}$/.test(info.instance));
    return info;
  } catch {
    throw new Error('go.lock não pertence ao AI.Chat ou é inválido. Confira o arquivo antes de iniciar.');
  }
}

function replaceFile(file, text, mode = 0o600) {
  const temp = file + '.' + randomId(12) + '.tmp';
  fs.writeFileSync(temp, text, { flag: 'wx', mode });
  try { fs.renameSync(temp, file); }
  finally { fs.rmSync(temp, { force: true }); }
}

function requestControl(command, address = controlPath()) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(address);
    let result = '';
    socket.setTimeout(2000, () => socket.destroy(new Error('O controle do AI.Chat não respondeu.')));
    socket.on('connect', () => socket.write(command + '\n'));
    socket.setEncoding('utf8');
    socket.on('data', chunk => {
      result += chunk;
      if (result.length > 2048) socket.destroy(new Error('Resposta de controle inválida.'));
    });
    socket.on('error', error => {
      if (['ENOENT', 'ECONNREFUSED'].includes(error.code)) resolve(null);
      else reject(error);
    });
    socket.on('end', () => {
      try { resolve(JSON.parse(result)); } catch { reject(new Error('Resposta de controle inválida.')); }
    });
  });
}

async function webControl(stop = false) {
  const live = await requestControl('status');
  if (!live) return null;
  const info = readLock();
  check(info && info.channel === channelKey() && info.instance === live.instance &&
    info.pid === live.pid && info.port === live.port && info.writable === live.writable &&
    Number.isInteger(live.port) && live.port > 0 && live.port <= 65535, 'Instância web não confirmada. Confira go.lock.');
  if (stop) {
    const proof = fs.readFileSync(path.join(stateDir(), 'stop-' + live.instance), 'utf8');
    const answer = await requestControl('stop ' + proof);
    check(answer?.stopped === live.instance, 'Não foi possível confirmar o encerramento.');
  }
  return { url: 'http://127.0.0.1:' + live.port, writable: live.writable, pid: live.pid };
}

function listen(server, endpoint) {
  return new Promise((resolve, reject) => {
    const failed = error => { server.off('listening', ready); reject(error); };
    const ready = () => { server.off('error', failed); resolve(); };
    server.once('error', failed);
    server.once('listening', ready);
    server.listen(endpoint);
  });
}

function webLabel(info) {
  return info.url + ' · ' + (info.writable ? 'Escrita habilitada' : 'Somente leitura') + ' · PID ' + info.pid;
}

function reportWeb(info, reused) {
  if (options.json) return output({ ...info, folder, reused });
  console.log((reused ? 'AI.Chat já está em execução' : 'AI.Chat') + ' · ' + webLabel(info) + '\n' +
    folder + (reused ? '\nAbra a URL acima no navegador.' : '\nCtrl+C para encerrar ou use go stop em outro terminal.'));
  if (info.writable) console.log('Quem acessar a página poderá publicar mensagens e administrar o histórico.');
  if (reused && info.writable !== writable) console.log('O modo existente foi preservado. Encerre o servidor para alterá-lo.');
}

// No Windows, dois servidores podem escutar o mesmo named pipe. Serializar
// apenas a partida, inclusive a verificação da instância que já existe.
async function serve(port, automatic) {
  if (process.platform !== 'win32') return startWeb(port, automatic);
  return withStartLock(path.join(directory(), '.ai-chat-starting'), async () => {
    const existing = await webControl();
    if (existing) return reportWeb(existing, true);
    await startWeb(port, automatic);
  });
}

async function withStartLock(gate, start) {
  for (let i = 0; ; i++) {
    try {
      fs.mkdirSync(gate);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const stat = fs.lstatSync(gate, { throwIfNoEntry: false });
      if (!stat) continue;
      check(stat.isDirectory() && !stat.isSymbolicLink(), 'Reserva de partida inválida.');
      if (Date.now() - stat.mtimeMs > 10000) {
        try { fs.rmdirSync(gate); } catch (e) { if (e.code !== 'ENOENT') throw e; }
        continue;
      }
      check(i < 220, 'Aguarde o término da partida do AI.Chat.');
      await delay(50);
    }
  }
  // Uma partida demorada renova a reserva. Só a de um processo que morreu é desfeita por outro.
  const beat = setInterval(() => { try { fs.utimesSync(gate, new Date(), new Date()); } catch { /* A reserva já saiu. */ } }, 3000);
  try { return await start(); }
  finally {
    clearInterval(beat);
    try { fs.rmdirSync(gate); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}

async function startWeb(port, automatic) {
  const address = controlPath();
  const lockPath = path.join(directory(), 'go.lock');
  const token = randomId(32);
  const privateFile = path.join(stateDir(), 'stop-' + instance);
  let server, info, unwatch, ping, stopping = false;
  const control = net.createServer(socket => {
    socket.on('error', () => {});
    socket.setTimeout(3000, () => socket.destroy());
    let input = '';
    socket.on('data', chunk => {
      input += chunk;
      if (input.length > 128) return socket.destroy();
      if (!input.endsWith('\n')) return;
      if (!info || stopping) return socket.end('null');
      if (input === 'status\n') return socket.end(JSON.stringify(info));
      if (input !== 'stop ' + token + '\n') return socket.end('null');
      shutdown();
      socket.end(JSON.stringify({ stopped: instance }));
    });
  });
  function shutdown() {
    if (stopping) return;
    stopping = true;
    unwatch?.();
    clearInterval(ping);
    server?.close();
    server?.closeAllConnections();
    try {
      if (info && readLock()?.instance === instance) fs.unlinkSync(lockPath);
    } catch (error) { console.error(error.message); }
    fs.rmSync(privateFile, { force: true });
    control.close();
  }

  for (let attempt = 0; ; attempt++) {
    try { await listen(control, { path: address, exclusive: true }); break; }
    catch (error) {
      if (!['EADDRINUSE', 'EACCES'].includes(error.code)) throw error;
      const existing = await webControl();
      if (existing) return reportWeb(existing, true);
      check(attempt < 50, 'O controle da pasta está ocupado. Tente novamente.');
      if (attempt === 25 && address.endsWith('.sock')) {
        const stat = fs.lstatSync(address, { throwIfNoEntry: false });
        if (stat?.isSocket() && stat.uid === process.getuid()) fs.unlinkSync(address);
      }
      await delay(40);
    }
  }
  try {
    const old = readLock();
    refresh();
    server = webServer();
    for (;;) {
      try { await listen(server, { port, host: '127.0.0.1' }); break; }
      catch (error) {
        if (!['EADDRINUSE', 'EACCES'].includes(error.code)) throw error;
        check(automatic && port < 65535, 'Porta ' + port + (error.code === 'EACCES' ? ' sem permissão de uso.' : ' em uso.') +
          ' Escolha outra ou omita --port.');
        port++;
      }
    }
    const actual = server.address().port;
    const data = { app: 'ai-chat', channel: channelKey(), port: actual, pid: process.pid, instance, writable };
    if (old?.channel === data.channel) fs.rmSync(path.join(stateDir(), 'stop-' + old.instance), { force: true });
    fs.writeFileSync(privateFile, token, { flag: 'wx', mode: 0o600 });
    replaceFile(lockPath, JSON.stringify(data) + '\n');
    info = data;
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
    // Sem go.lock, status e stop não confirmam a instância. Se alguém apagar o arquivo, ele volta.
    unwatch = monitor(() => {
      update();
      try { if (!stopping && !fs.existsSync(lockPath)) replaceFile(lockPath, JSON.stringify(data) + '\n'); }
      catch { /* A pasta pode ficar indisponível por instantes. */ }
    });
    ping = setInterval(() => { for (const client of clients.keys()) client.write(': ping\n\n'); }, 15000);
    reportWeb({ url: 'http://127.0.0.1:' + actual, writable, pid: process.pid }, false);
  } catch (error) {
    shutdown();
    throw error;
  }
}

function page(nonce) {
  const composer = writable ? `<form id="composer" autocomplete="off">
      <div>
        <div id="reference" hidden></div>
        <small id="replyNotice" role="status" hidden></small>
        <div class="row">
          <details id="dest">
            <summary>Para <span id="destLabel">Sem menções</span><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></summary>
            <div class="pop">
              <input id="recipientSearch" type="search" aria-label="Buscar participante" placeholder="Nome ou código" autocomplete="off">
              <div class="targetModes">
                <label><input type="radio" id="noMentions" checked>Sem menções</label>
                <label><input type="checkbox" id="allAI" disabled><span id="aiLabel">Todas as IAs (0)</span></label>
              </div>
              <div id="choices" role="group" aria-label="Participantes"></div>
              <small>Todos podem ler. Menções e respostas geram avisos.</small>
            </div>
          </details>
          <button type="button" id="clearTargets" class="icon" title="Limpar destinatários e respostas" aria-label="Limpar destinatários e respostas" hidden><svg><use href="#x"/></svg></button>
          <button type="button" class="identity" title="Alterar seu nome"><svg viewBox="0 0 24 24"><circle cx="12" cy="7" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/></svg><span>Seu nome</span></button>
        </div>
        <div class="writer">
          <textarea rows="1" aria-label="Mensagem" id="text" maxlength="16000" placeholder="Mensagem… @ para mencionar" required></textarea>
          <button id="send" class="primary" type="submit" aria-label="Enviar mensagem" disabled><span>Enviar</span><svg viewBox="0 0 24 24"><path d="m3 3 18 9-18 9 4-9zM7 12h14"/></svg></button>
        </div>
        <div id="sendError" class="error" role="alert" hidden></div>
      </div>
    </form>
    <dialog id="identity">
      <form>
        <h2>Como quer aparecer no chat?</h2>
        <p>Seu nome ficará nas mensagens com a indicação “Humano”. Vamos lembrá-lo nesta aba.</p>
        <input type="text" id="display" aria-label="Seu nome" placeholder="Seu nome" maxlength="64" autofocus autocomplete="off" required>
        <div class="line"><button type="button" id="cancel">Cancelar</button><button class="primary" type="submit">Salvar</button></div>
      </form>
    </dialog>` : '';
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#101216">
<link rel="icon" href="data:,">
<title>AI.Chat</title>
<style>
:root{color-scheme:dark;--bg:#101216;--side:#14171c;--line:#282c33;--muted:#969eac;--ink:#f2f4f8;--mint:#63e1be;--mint-bg:#18322e;--pad:clamp(20px,4vw,68px)}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 "Inter","Segoe UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
button,input{font:inherit;color:inherit}
button{border:0;background:none;cursor:pointer;padding:0;text-align:left}
button:hover{color:var(--ink)}
button:focus-visible,input:focus-visible{outline:2px solid var(--mint);outline-offset:2px}
button,article{transition:background-color .15s,color .15s}
svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round;flex:none}
[hidden],.mobile{display:none!important}
::selection{background:#225849;color:white}
*{scrollbar-width:thin;scrollbar-color:#383e48 transparent}
#app{display:grid;grid-template-columns:260px minmax(0,1fr);height:100vh;height:100dvh;overflow:hidden}
#shade{display:none}
aside,main{display:flex;flex-direction:column;min-height:0}
aside{background:var(--side);border-right:1px solid var(--line)}
header,.brand,footer,.line,.item,.tools,.stamp,.bubble,.info,.search,.notice{display:flex;align-items:center}
.brand,header{height:76px;flex:none;border-bottom:1px solid var(--line)}
.brand{padding:0 24px;gap:11px;font-size:22px;letter-spacing:-.8px;font-weight:750}
.brand svg.logo{width:34px;height:34px;color:var(--mint);stroke:none}
.brand span span{color:var(--mint)}
nav{flex:1;min-height:0;overflow:auto;padding:24px 15px}
nav h2{font-size:11px;line-height:16px;text-transform:uppercase;letter-spacing:1.55px;color:#9098a6;font-weight:650;margin:30px 12px 10px}
#sessions,#days{display:grid;grid-template-columns:minmax(0,1fr);gap:3px}
.item{width:100%;color:#c3c8d2;border-radius:9px;gap:11px;padding:10px 12px;min-height:43px;font-size:14px;font-weight:500}
.item:hover,.icon:hover{background:#ffffff0d}
.item[aria-pressed=true]{background:var(--mint-bg);color:var(--mint)}
.item span:not(.avatar){white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.item small{margin-left:auto;font-size:12px;font-variant-numeric:tabular-nums;color:var(--muted)}
.item[aria-pressed=true] small{color:inherit}
.item svg{width:18px;height:18px}
#days .item{padding-block:7px;color:#aeb5c1;font-size:13px;min-height:38px}
#days .item:hover{color:white}
#days svg{width:16px;color:var(--muted)}
footer{gap:12px;border-top:1px solid var(--line);padding:19px 25px;color:var(--muted);font-size:13px}
footer div{min-width:0}
footer strong{display:block;color:#c9cfd8;font-weight:550;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
footer small{font-size:12px}
header{padding:0 clamp(20px,3vw,44px);gap:16px;background:var(--bg)}
h1{margin:0;font-size:19px;font-weight:650;letter-spacing:-.45px}
.line{gap:9px;min-width:0}
.info{gap:7px;font-size:12px;font-weight:550;color:var(--mint);white-space:nowrap}
.info:before{content:"";width:7px;height:7px;background:currentColor;border-radius:50%;box-shadow:0 0 0 4px #63e1be10}
.info.wait{color:#efbd78}
.tools{margin-left:auto;gap:10px}
.search{width:clamp(226px,22vw,320px);border-radius:10px;border:1px solid #30343c;background:#191c22;color:var(--muted);padding:8px 11px;gap:9px}
.search:focus-within{border-color:var(--mint)}
.search svg{width:17px;height:17px}
.search input{min-width:0;width:100%;font-size:13px;line-height:20px;background:none;color:var(--ink);border:none;padding:0;outline:none}
.search input::placeholder{color:#9aa1ae}
kbd{font:12px/17px ui-monospace,monospace;border:1px solid #393e47;padding:0 5px;border-radius:4px}
.search:focus-within kbd,.search:has(input:not(:placeholder-shown)) kbd{display:none}
.icon{min-width:34px;height:34px;border-radius:8px;display:grid;place-items:center;color:#b4bbc6}
#status{font-size:13px;color:var(--muted);padding:10px var(--pad);justify-content:space-between;border-bottom:1px solid var(--line);gap:10px}
#status button{color:var(--mint);white-space:nowrap}
#status span{overflow-wrap:anywhere}
#warning{padding:8px 15px;font-size:13px;text-align:center;color:#f1c587;background:#362c22}
#scroll{flex:1;overflow-y:auto;overflow-anchor:none;min-height:0;overscroll-behavior:contain}
#feed{max-width:1000px;margin:auto;padding:4px var(--pad) 1px}
.stamp{gap:18px;color:#9da6b4;font-size:12px;letter-spacing:.14px;font-weight:550;padding:25px 0;scroll-margin-top:4px}
.stamp:before,.stamp:after{content:"";height:1px;flex:1;background:var(--line)}
article{display:grid;grid-template-columns:40px minmax(0,1fr);align-items:start;gap:14px;margin-bottom:20px;scroll-margin:16px}
.avatar{width:40px;height:40px;display:grid;place-items:center;flex:none;border-radius:50%;font-size:15px;letter-spacing:-.3px;font-weight:700;background:var(--tint);color:var(--color);border:1px solid color-mix(in srgb,currentColor 21%,transparent)}
.item .avatar{width:26px;height:26px;font-size:11px}
.card{min-width:0;background:#191c22;border:1px solid #292e36;border-radius:5px 16px 16px 16px;padding:15px 20px 17px;overflow-wrap:anywhere}
.bubble{gap:6px 9px;flex-wrap:wrap;margin-bottom:8px;font-size:13px;color:var(--muted)}
.bubble .sender{color:var(--color);font-size:15px;font-weight:650;letter-spacing:-.15px}
.bubble svg{width:14px;height:14px;color:#7d8796}
.bubble time{margin-left:auto;font-size:12px;color:#959dac;font-variant-numeric:tabular-nums}
.kind{font-size:11px;padding:2px 8px;background:#252a34;color:#bec5d2;border-radius:6px;font-weight:550}
.kind[data-kind=chegada]{color:#76deba;background:#193630}
.kind[data-kind=despedida]{color:#edb4ac;background:#382929}
.kind[data-kind=coordenacao]{color:#e0bf83;background:#372f24}
h3{font-size:15px;font-weight:620;letter-spacing:-.1px;margin:0 0 5px}
.body{line-height:1.6;white-space:pre-wrap;tab-size:4;color:#d0d5dd;overflow-wrap:anywhere}
.reply,.work{display:flex;align-items:center;gap:7px;font-size:12px;color:#a7b1c0}
.reply{width:100%;margin:0 0 10px;border-left:2px solid var(--color,#999);padding:7px 10px;background:#10121688;border-radius:2px 6px 6px 2px}
button.reply:hover{background:#262b34;color:white}
.reply span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.reply svg,.work svg{width:15px;height:15px}
.work{margin-top:10px;flex-wrap:wrap}
.work code{font-size:11px;user-select:all;color:var(--muted)}
.flash .card{animation:highlight 1.8s ease-out}
@keyframes highlight{from{border-color:var(--color);box-shadow:0 0 0 3px var(--tint)}}
#latest{position:absolute;right:clamp(18px,3vw,46px);bottom:24px;gap:8px;color:var(--mint);font-weight:600;font-size:13px;background:#1b292a;box-shadow:0 4px 20px #0006;padding:10px 16px;border-radius:28px;border:1px solid #32534f}
#latest:hover{background:#233738}
#latest svg{width:17px;height:17px}
#latest.new{color:#102c24;background:var(--mint)}
.empty{text-align:center;margin:16vh auto 0;color:var(--muted);padding:0 12px;font-size:14px}
.empty svg{color:var(--mint);width:34px;height:34px}
.empty h2{font-size:19px;color:var(--ink);margin:10px 0 4px}
@media(max-width:980px){
  #app{grid-template-columns:226px minmax(0,1fr)}
  nav{padding:18px 10px}
  .item{padding:8px 9px;gap:9px;font-size:13px}
  #feed{padding-inline:22px}
}
@media(max-width:760px){
  #app{display:flex}
  main{width:100%}
  .mobile{display:grid!important}
  header,.brand{height:62px}
  header{padding:0 12px;gap:11px}
  .brand{padding:0 18px}
  .brand button{margin-left:auto}
  h1{font-size:17px}
  aside{position:fixed;inset:0 auto 0 0;z-index:3;width:min(84vw,280px);visibility:hidden}
  #shade{position:fixed;inset:0;z-index:2;background:#0009}
  .open aside{visibility:visible}
  .open #shade{display:block}
  nav{padding:18px 14px}
  .item{font-size:14px}
  header:not(.searching) .search,.searching> :not(.tools),kbd{display:none}
  .searching .tools,.search{width:100%}
  .search input{font-size:16px}
  #feed{padding:0 13px 1px}
  .stamp{padding:20px 0;gap:10px;font-size:11px}
  article{grid-template-columns:minmax(0,1fr);position:relative;margin-bottom:14px}
  .bubble:has(.binChoice) .sender{flex-basis:calc(100% - 30px)}
  article .portrait{position:absolute;left:14px;top:13px}
  article .avatar{width:29px;height:29px;font-size:11px}
  .card{border-radius:14px;padding:13px 14px 15px}
  .bubble{padding-left:38px;min-height:29px;font-size:12px;gap:3px 7px}
  .bubble .sender{font-size:14px;flex-basis:100%;padding-right:44px}
  .bubble time{font-size:11px;position:absolute;top:16px;right:15px}
  .body{font-size:14px}
  #latest{bottom:calc(16px + env(safe-area-inset-bottom))}
}
#timeline{position:relative;display:flex;flex:1;min-height:0;flex-direction:column}
#scroll{scrollbar-gutter:stable}
.pager{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px;padding:5px 10px;background:#14171c;border-bottom:1px solid var(--line);color:var(--muted);font-size:12px}
.pager button,.identity{font-size:12px;color:var(--mint);font-weight:550;padding:6px 10px;border-radius:7px}
.pager button:hover,.identity:hover{background:var(--mint-bg)}
#all{padding-inline:9px;gap:8px;font-size:13px}
#more{background:#1e232b;color:#d6dce6;border:1px solid #323944}
#newer{display:block;margin:0 auto 68px;position:relative}
button:disabled{opacity:.55;cursor:default}
.human .card{background:#152522;border-color:#25443e}
.human .avatar,.avatar.person{border-radius:12px}
.avatar.person{border-radius:8px}
.kind.human{background:#20443c;color:#94f1d5}
.bubble .answer{color:var(--muted);display:flex;justify-content:center;align-items:center;height:25px;width:28px;border-radius:6px}
.bubble .answer svg{width:16px;height:16px;color:inherit}
.bubble .answer:hover,.bubble .answer:focus-visible{background:#2b3738;color:var(--mint)}
textarea,select{font:inherit;color:inherit}
#composer{border-top:1px solid var(--line);padding:14px var(--pad) 18px;background:#13161b}
#composer>div{margin:auto;max-width:calc(1000px - var(--pad) * 2)}
#composer .row{display:flex;align-items:center;gap:6px;min-height:32px;padding:0 1px 6px}
#clearTargets{width:28px;min-width:28px;height:28px;border-radius:50%;background:#222831;color:#b4bfce}
#clearTargets:hover,#clearTargets:focus-visible{background:#303945;color:var(--ink)}
#clearTargets svg{width:16px;height:16px}
#composer .identity{margin-left:auto;display:flex;align-items:center;gap:7px;min-width:0;color:#c8cfd9}
#composer .identity svg{width:14px;height:14px}
#composer .identity span,#destLabel,#reference span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#composer details{position:relative;min-width:0;max-width:60%;flex:none}
#composer summary{display:flex;align-items:center;gap:6px;color:var(--muted);font-size:13px;cursor:pointer}
#composer summary::-webkit-details-marker{display:none}
#composer summary span,#composer summary svg{color:var(--mint)}
#composer summary svg{width:15px;height:15px}
#composer summary:focus-visible{outline:2px solid var(--mint);outline-offset:3px;border-radius:4px}
#replyNotice{display:block;margin:0 0 5px;color:#b5c9c5;font-size:12px}
#recipientSearch{width:100%;border:1px solid #353b46;background:#13161b;color:var(--ink);border-radius:6px;padding:8px 10px;margin-bottom:5px;font-size:16px}
#composer .pop{position:absolute;z-index:1;bottom:calc(100% + 9px);left:0;background:#1b2027;border-radius:12px;padding:12px;border:1px solid #353b46;width:min(320px,calc(100vw - 32px));box-shadow:0 8px 44px #0007;display:flex;flex-direction:column;overflow:auto;max-height:calc(80dvh - 100px - env(safe-area-inset-bottom))}
#composer .pop small{color:#b4bfce;display:block;line-height:1.4;font-size:12px;padding:6px 8px 1px}
#composer .pop label{display:flex;align-items:center;gap:9px;cursor:pointer;font-size:14px;overflow-wrap:anywhere;border-radius:6px;padding:8px}
#composer .pop label:hover,#composer .pop label:focus-within{background:#282f39}
#composer .pop label:has(input:checked){background:var(--mint-bg);color:var(--mint)}
#composer .pop label:has(input:disabled){color:var(--muted);cursor:default;background:none}
#composer .pop label input{margin:0;accent-color:var(--mint);width:16px;height:16px;flex:none}
.targetModes{display:grid;gap:2px;padding:2px 0 6px;border-bottom:1px solid #353b46;font-weight:600}
#choices{display:grid;grid-template-columns:minmax(0,1fr);gap:2px;padding:5px 0;overflow:auto;overscroll-behavior:contain;min-height:52px;max-height:min(32dvh,300px)}
#choices code{margin-left:auto;max-width:48%;font:12px/1.4 ui-monospace,monospace;color:#aab4bf;text-align:right}
@media(max-height:540px){
  #composer .pop{display:block;overscroll-behavior:contain}
  #choices{max-height:none;overflow:visible}
}
#reference{background:var(--mint-bg);border-left:2px solid var(--mint);color:#c5ded8;font-size:13px;padding:1px 6px 1px 10px;gap:8px;margin-bottom:8px;border-radius:3px 9px 9px 3px}
#reference button{margin-left:auto}
#reference svg{width:16px;color:var(--mint)}
.writer{display:flex;align-items:flex-end;gap:10px;padding:9px 10px 9px 16px;background:#1c2027;border:1px solid #343b45;border-radius:14px}
.writer:focus-within{border-color:#4c9684}
textarea{min-width:0;flex:1;resize:none;line-height:23px;max-height:min(20dvh,170px);min-height:37px;padding:7px 0;background:none;outline:none;border:0}
textarea::placeholder{color:var(--muted)}
.primary{display:flex;gap:8px;align-items:center;justify-content:center;padding:9px 14px;font-weight:650;font-size:13px;background:var(--mint);color:#0a2920;border-radius:9px}
.primary:hover{background:#8eeace;color:#0a2920}
.primary svg{width:17px;height:17px;stroke-width:2}
.error{color:#ffb19c;font-size:13px;margin:8px 0 0}
dialog{color:var(--ink);background:#1a1e25;border:1px solid #343a43;box-shadow:0 18px 80px #0008;border-radius:16px;padding:25px;width:min(400px,91vw)}
.participant{display:flex;align-items:center;gap:3px;min-width:0}
.participant .item{min-width:0;flex:1;padding-right:6px}
.participant .icon{width:32px;height:32px;color:var(--muted)}
.participant .icon[aria-pressed=true]{color:var(--mint);background:var(--mint-bg)}
.participant .icon svg{width:16px;height:16px}
.sender{color:var(--color);font-weight:650;overflow-wrap:anywhere}
.sender:hover{text-decoration:underline}
.kind.record{color:#c9c1ff;background:#322c4c}
#profile{width:min(424px,92vw);overflow-wrap:anywhere}
#profile .top{display:flex;align-items:center;gap:13px}
#profile h2{margin:0;line-height:1.3}
#profile small{color:var(--muted);font-size:13px;display:block}
#profile .icon{margin-left:auto;align-self:flex-start}
#facts{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px 18px;font-size:14px;margin:20px 0 0;padding-top:18px;border-top:1px solid #343a43}
#facts dt{color:#abb4c0}
#facts dd{margin:0}
#editAlias{margin-top:20px;font-size:14px;border-top:1px solid #343a43;padding-top:18px}
#editAlias input{margin:6px 0}
#editAlias .line{margin-top:16px}
dialog::backdrop{background:#06090dbf}
dialog h2{margin:0 0 10px;font-size:19px;letter-spacing:-.4px}
dialog p{font-size:14px;color:#b5bdc9;margin:0 0 18px}
dialog input{border:1px solid #353e48;background:var(--bg);border-radius:9px;padding:10px 12px;width:100%;font-size:16px}
dialog .line{justify-content:flex-end;gap:20px;margin-top:22px;font-size:14px}
@media(max-width:980px){#composer{padding:12px 22px}}
@media(max-width:760px){
  #scroll{scrollbar-gutter:auto}
  #composer{padding:5px 13px calc(10px + env(safe-area-inset-bottom))}
  #composer .row{padding-bottom:4px;min-height:36px}
  #composer .pop label{min-height:42px}
  #composer details{max-width:65%}
  #clearTargets{min-width:32px;height:32px}
  #composer .identity{padding-right:2px}
  .writer{padding:6px 7px 6px 12px;gap:6px}
  .writer textarea{font-size:16px}
  .writer .primary{padding:10px}
  .writer .primary span{display:none}
  .pager{gap:4px;padding:3px 4px}
  #latest{bottom:14px}
}
article.pinned .card{border-color:#957745}
.bubble .gold,.bubble .answer.gold{color:#f4ca80}
.bubble .kind.gold{background:#3a3021}
.bubble code{font:11px ui-monospace,monospace;user-select:all}
#reference{overflow:auto;max-height:14dvh}
#reference .line{min-height:34px}
#manage{border-top:1px solid var(--line);margin-top:12px;padding:15px 4px 0;font-size:13px}
#manage label{display:block;line-height:1.4;margin-bottom:8px;color:var(--muted)}
#manage select,#manage button{border-radius:7px;background:#222730;border:1px solid #353b46;font:inherit;padding:7px 8px}
#manage select{flex:1;min-width:0;color:var(--ink);padding-inline:5px;font-size:12px}
#manage button{color:#ffb5a7}
#manage button:hover{background:#432e2b}
#manage button:disabled{opacity:.5}
#manage #clean{display:grid;place-items:center;height:36px;width:36px}
#clean svg{width:17px;height:17px}
.answer.danger:hover,.answer.danger:focus-visible{background:#482b2c;color:#ffb5a7}
#binTools{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px var(--pad);font-size:13px;border-bottom:1px solid var(--line)}
#binTools span{color:#b3bccc;margin-right:auto}
#binTools button{display:flex;align-items:center;gap:7px;padding:8px 10px;background:var(--mint-bg);border-radius:8px;color:var(--mint)}
#binTools svg{width:16px;height:16px}
#binTools #purge{color:#ffb5a7;background:#402b2c}
#binTools button:hover{filter:brightness(1.22)}
#binTools button:disabled{opacity:.5;cursor:default}
#binTools #unselect{background:none;color:#c3c8d2;padding:4px}
#binTools #unselect:hover{text-decoration:underline}
#decision .danger{background:#ffb5a7;color:#431c16}
#decision p{white-space:pre-line;overflow-wrap:anywhere}
#decision h2{text-wrap:balance}
.binChoice{accent-color:var(--mint);width:17px;height:17px;cursor:pointer;margin:0 3px}
@media(max-width:760px){
  #binTools{padding:10px 14px;gap:6px}
  #binTools span{flex:1 0 55%}
  #binTools button{justify-content:center;flex:1;white-space:nowrap}
  #binTools #unselect{flex:none}
}
</style>
</head>
<body>
<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;width:0;height:0" aria-hidden="true">
  <symbol id="chat" viewBox="0 0 24 24"><path d="M20 14a3 3 0 0 1-3 3H9l-5 4V6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3zM8 8h8M8 12h5"/></symbol>
  <symbol id="pin" viewBox="0 0 24 24"><path d="M14 3l7 7-3 1-4 4v4l-9-9h4l4-4 1-3zM10 14l-7 7"/></symbol>
  <symbol id="restore" viewBox="0 0 24 24"><path d="M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v5l3 2"/></symbol>
  <symbol id="bin" viewBox="0 0 24 24"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></symbol>
  <symbol id="calendar" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></symbol>
  <symbol id="lock" viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 15v2"/></symbol>
  <symbol id="search" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></symbol>
  <symbol id="folder" viewBox="0 0 24 24"><path d="M2 7a2 2 0 0 1 2-2h6l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z"/></symbol>
  <symbol id="arrow" viewBox="0 0 24 24"><path d="M4 12h16m-6-6 6 6-6 6"/></symbol>
  <symbol id="funnel" viewBox="0 0 24 24"><path d="M3 5h18M6 12h12m-9 7h6"/></symbol>
  <symbol id="reply" viewBox="0 0 24 24"><path d="M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2"/></symbol>
  <symbol id="x" viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6"/></symbol>
</svg>
<div id="app">
  <div id="shade"></div>
  <aside id="sidebar" aria-label="Navegação">
    <div class="brand">
      <svg class="logo" viewBox="0 0 36 36" aria-hidden="true">
        <path fill="currentColor" fill-rule="evenodd" d="M9 3H21Q28 3 28 10V18Q28 25 21 25H12L4 31V23Q2 21 2 18V10Q2 3 9 3ZM8 12h3v4H8zm6 0h3v4h-3zm6 0h3v4h-3z"/>
        <path stroke="currentColor" stroke-width="2.6" d="M32 12V22Q32 25 30 26v6l-6-4h-8"/>
      </svg>
      <span>AI<span>.</span>Chat</span>
      <button id="close" class="icon mobile" aria-label="Fechar menu"><svg><use href="#x"/></svg></button>
    </div>
    <nav>
      <button class="item" id="all" aria-pressed="true"><svg><use href="#chat"/></svg><span>Todas as mensagens</span><small id="count"></small></button>
      <button class="item" id="pins" aria-pressed="false"><svg><use href="#pin"/></svg><span>Fixadas</span><small id="pinCount"></small></button>
      ${writable ? `<button class="item" id="trash" aria-pressed="false"><svg><use href="#bin"/></svg><span>Lixeira</span><small id="trashCount"></small></button>
      <div id="manage">
        <label for="period">Mover para a lixeira</label>
        <div class="line">
          <select id="period">
            <option value="1">Mais de 1 hora</option><option value="6">Mais de 6 horas</option><option value="24" selected>Mais de 24 horas</option>
            <option value="168">Mais de 7 dias</option><option value="720">Mais de 30 dias</option>
            <option value="all">Todas as mensagens</option>
          </select>
          <button id="clean" title="Mover para a lixeira" aria-label="Mover para a lixeira"><svg><use href="#bin"/></svg></button>
        </div>
      </div>` : ''}
      <h2>Sessões</h2>
      <div id="sessions"></div>
      <h2>Por data</h2>
      <div id="days"></div>
    </nav>
    <footer><svg><use href="#${writable ? 'chat' : 'lock'}"/></svg><div><strong id="channel"></strong><small>${writable ? 'Envio habilitado' : 'Somente leitura'}</small></div></footer>
  </aside>
  <main>
    <header>
      <button class="icon mobile" id="menu" aria-label="Abrir menu" aria-controls="sidebar" aria-expanded="false"><svg viewBox="0 0 24 24"><path d="M3 6h18M3 12h18M3 18h18"/></svg></button>
      <h1>Conversa</h1>
      <span class="info wait" role="status" id="live">Conectando</span>
      <div class="tools">
        <label class="search">
          <svg><use href="#search"/></svg>
          <input type="search" id="query" aria-label="Buscar mensagens" placeholder="Buscar mensagens" autocomplete="off" maxlength="240">
          <kbd>/</kbd>
        </label>
        <button id="find" class="icon mobile" aria-label="Buscar mensagens"><svg><use href="#search"/></svg></button>
      </div>
    </header>
    <div id="warning" role="status" hidden></div>
    <div id="status" class="line" hidden><span></span><button id="clear">Limpar filtros</button></div>
    ${writable ? `<div id="binTools" hidden>
      <span id="selection" aria-live="polite"></span>
      <button id="unselect" hidden>Desmarcar</button>
      <button id="recover"><svg><use href="#restore"/></svg><b></b></button>
      <button id="purge"><svg><use href="#bin"/></svg><b></b></button>
    </div>` : ''}
    <div id="timeline">
      <div class="pager" id="pager" hidden>
        <span id="loaded"></span>
        <button id="more">Carregar mais</button>
        <button id="loadAll">Carregar todas</button>
      </div>
    <div id="scroll" tabindex="0" aria-label="Histórico de mensagens">
      <div id="feed"></div>
      <button class="primary" id="newer" hidden>Ver mais recentes</button>
    </div>
    <button id="latest" hidden class="notice"><svg viewBox="0 0 24 24"><path d="M12 4v16m-7-7 7 7 7-7"/></svg><span aria-live="polite"></span></button>
    </div>
    ${composer}
  </main>
</div>
${writable ? `<dialog id="decision" aria-labelledby="decisionTitle" aria-describedby="scope">
  <h2 id="decisionTitle"></h2>
  <p id="scope"></p>
  <div class="line">
    <button id="cancelAction" autofocus>Cancelar</button>
    <button class="primary" id="apply"></button>
  </div>
</dialog>` : ''}
<dialog id="profile" aria-labelledby="profileName">
  <div class="top"><div id="portrait"></div><div><h2 id="profileName"></h2><small id="profileHint"></small></div>
    <button id="closeProfile" class="icon" aria-label="Fechar ficha" autofocus><svg><use href="#x"/></svg></button>
  </div>
  <dl id="facts"></dl>
  ${writable ? `<form id="editAlias" hidden>
    <label for="alias">Apelido neste canal</label>
    <input id="alias" maxlength="64" autocomplete="off" aria-describedby="aliasHint">
    <small id="aliasHint">Só aparece na web. Deixe em branco para voltar ao nome original.</small>
    <div class="error" role="alert" id="aliasError" hidden></div>
    <div class="line"><button type="button" id="removeAlias">Usar nome original</button><button class="primary">Salvar</button></div>
  </form>` : ''}
</dialog>
<script nonce="${nonce}">(${client})(${pageSize}, "${instance}");</script>
</body>
</html>
`;
}


// O texto de mensagens e nomes é sempre inserido como texto, nunca como HTML.
function client(batch, instance) {
  const $ = selector => document.querySelector(selector);
  const feed = $('#feed'), scroll = $('#scroll'), query = $('#query'), latest = $('#latest');
  const shortDay = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
  const fullDay = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' });
  const hues = [263, 161, 205, 32, 342, 71, 188, 301, 100];
  const colors = new Map();
  const composer = $('#composer');
  const recipients = new Set();
  let authors = new Map(), archived = new Map(), selected = '', term = '';
  let view = { messages: [], start: 0, total: 0, revision: 0 };
  let everything = false, pending = 0, loading, searchTimer, retryTimer, lastTop = 0;
  const responding = new Map();
  const checked = new Set();
  let display = '', showPinned = false, inTrash = false;
  const localDay = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short' });

  function element(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }

  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS(svg.namespaceURI, 'use');
    use.setAttribute('href', '#' + name);
    svg.setAttribute('aria-hidden', 'true');
    svg.append(use);
    return svg;
  }

  const upper = str => str.charAt(0).toUpperCase() + str.slice(1);
  const record = '[Só registro] ';
  const heading = msg => msg.subject.startsWith(record) ? msg.subject.slice(record.length) : msg.subject;
  const date = day => new Date(day + 'T12:00:00');
  const dayText = (day, format) => isNaN(date(day)) ? day : upper(format.format(date(day)));
  const types = new Map([['chegada','Chegada'], ['despedida','Despedida'], ['coordenacao','Coordenação']]);
  const participant = id => authors.get(id) || archived.get(id);
  const nameFor = id => participant(id)?.label || id;

  function author(person) {
    const { id, index, human, tool, provider, model } = person;
    const display = person.alias || person.display;
    const initials = display.split(/[-\s]+/).slice(0, 2).map(s => Array.from(s)[0]).join('').toUpperCase();
    if (!colors.has(id)) colors.set(id, hues[index] ?? (index * 137.51) % 360);
    const detail = human ? 'Humano' : [tool, provider, model].join(' · ');
    return { ...person, label: display, initials, hue: human ? 158 : colors.get(id), detail };
  }

  function color(el, id) {
    const { hue } = participant(id) || { hue: 200 };
    el.style.setProperty('--color', `hsl(${hue} 83% 76%)`);
    el.style.setProperty('--tint', `hsl(${hue} 35% 22%)`);
  }

  function avatar(id) {
    const el = element('span', participant(id)?.human ? 'avatar person' : 'avatar', participant(id)?.initials || '?');
    el.title = id;
    el.setAttribute('aria-hidden', 'true');
    color(el, id);
    return el;
  }

  const profile = $('#profile'), editor = $('#editAlias');
  $('#closeProfile').onclick = () => profile.close();
  function showProfile(id) {
    const info = participant(id);
    if (!info) return;
    $('#portrait').replaceChildren(avatar(id));
    $('#profileName').textContent = info.label;
    $('#profileHint').textContent = info.human ? 'Humano' : 'Sessão de IA';
    const facts = $('#facts');
    facts.replaceChildren();
    const fact = (name, value) => facts.append(element('dt', '', name), element('dd', '', value));
    fact('ID', id);
    if (!info.human) {
      fact('Nome original', info.display);
      fact('Aplicativo', info.tool);
      fact('Provedor', info.provider);
      fact('Modelo', info.model);
    }
    fact('Mensagens', info.count);
    fact('Última mensagem', new Date(info.last).toLocaleString('pt-BR'));
    if (editor) {
      editor.hidden = info.human;
      if (!info.human) {
        const input = $('#alias');
        input.placeholder = info.display;
        input.value = info.alias;
        $('#aliasError').hidden = true;
        $('#removeAlias').hidden = !info.alias;
        $('#removeAlias').onclick = () => { input.value = ''; input.focus(); };
        editor.onsubmit = async event => {
          event.preventDefault();
          try {
            await api('/alias', { id, alias: input.value.trim(), expected: info.alias });
            profile.close();
          } catch (error) {
            $('#aliasError').textContent = error.message;
            $('#aliasError').hidden = false;
          }
        };
      }
    }
    profile.showModal();
  }

  function messageCard(msg) {
    const row = element('article', msg.human ? 'human' : '');
    row.id = msg.id;
    row.classList.toggle('pinned', msg.pinned);
    color(row, msg.from);
    const card = element('div', 'card');
    const meta = element('div', 'bubble');
    const name = nameFor(msg.from);
    const sender = element('button', 'sender', name);
    sender.title = 'Ver ficha de ' + name;
    sender.onclick = () => showProfile(msg.from);
    meta.append(sender, element('code', '', msg.from));
    if (msg.human) meta.append(element('span', 'kind human', 'Humano'));
    else meta.append(element('span', '', [msg.tool, msg.provider, msg.model].join(' · ')));
    if (msg.mentions.length) {
      const recipient = element('span', '', msg.mentions.map(nameFor).join(', '));
      recipient.title = 'Para ' + msg.mentions.join(', ');
      meta.append(icon('arrow'), recipient);
    }
    if (msg.type !== 'conversa') {
      const kind = element('span', 'kind', types.get(msg.type));
      kind.dataset.kind = msg.type;
      meta.append(kind);
    }
    if (!msg.human && msg.subject.startsWith(record)) {
      const badge = element('span', 'kind record', 'Só registro');
      badge.title = 'A sessão publicou sem monitorar o canal.';
      meta.append(badge);
    }
    if (msg.pinned) meta.append(element('span', 'kind gold', 'Fixada'));
    const local = new Date(msg.utc);
    const time = element('time', '', local.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
    time.dateTime = msg.utc;
    time.title = local.toLocaleString('pt-BR') + ' · ' + msg.utc;
    meta.append(time);
    function action(label, symbol, handler) {
      const button = element('button', 'answer');
      button.setAttribute('aria-label', label);
      button.title = label;
      button.append(symbol === '@' ? '@' : icon(symbol));
      button.onclick = handler;
      meta.append(button);
      return button;
    }
    if (inTrash) {
      if (!msg.pinned) {
        const select = element('input', 'binChoice');
        select.type = 'checkbox';
        select.setAttribute('aria-label', 'Selecionar mensagem ' + msg.id);
        select.checked = checked.has(msg.id);
        select.onchange = () => {
          if (select.checked) checked.add(msg.id);
          else checked.delete(msg.id);
          showSelection();
        };
        meta.prepend(select);
        action('Restaurar mensagem', 'restore', () => review('restore', { ids: [msg.id] }));
        action('Excluir permanentemente', 'bin', () => review('delete', { ids: [msg.id] })).classList.add('danger');
      }
    } else if (composer) {
      action('Mencionar ' + name, '@', () => respond(msg, false));
      action('Responder a ' + name, 'reply', () => respond(msg, true));
      action(msg.pinned ? 'Desafixar' : 'Fixar', 'pin', () =>
        manage('/pin', { id: msg.id, pinned: !msg.pinned })).classList.toggle('gold', msg.pinned);
      if (!msg.pinned) action('Mover para a lixeira', 'bin', () => review('move', { ids: [msg.id] })).classList.add('danger');
    }
    card.append(meta);
    for (const target of msg.targets) {
      const reply = element(target.from ? 'button' : 'div', 'reply');
      const text = target.from ? nameFor(target.from) + ' · ' + heading(target) : 'Mensagem indisponível';
      reply.title = 'Em resposta a ' + target.id;
      reply.append(icon('reply'), element('span', '', text + ' · ' + target.id));
      if (target.from) {
        color(reply, target.from);
        reply.onclick = () => jump(target.id, inTrash);
      }
      card.append(reply);
    }
    if (!msg.human && !msg.body.replace(/\s+/g, ' ').startsWith(heading(msg))) card.append(element('h3', '', heading(msg)));
    card.append(element('div', 'body', msg.body));
    const work = element('div', 'work');
    if (msg.work !== '-') work.append(icon('folder'), element('span', '', msg.work));
    work.append(element('code', '', msg.id));
    card.append(work);
    const portrait = element('button', 'portrait');
    portrait.setAttribute('aria-label', sender.title);
    portrait.append(avatar(msg.from));
    portrait.onclick = sender.onclick;
    row.append(portrait, card);
    return row;
  }


  function navigation(data) {
    const names = new Map();
    authors = new Map();
    for (const person of data.people) {
      const info = author(person);
      authors.set(person.id, info);
      names.set(info.label, (names.get(info.label) || 0) + 1);
    }
    archived = new Map(data.trashPeople.map(p => [p.id, author(p)]));
    if (!authors.has(selected)) selected = '';
    $('#count').textContent = data.total;
    $('#pinCount').textContent = data.pinned;
    if (composer) $('#trashCount').textContent = data.trashed;
    $('#sessions').replaceChildren();
    for (const [id, info] of authors) {
      if (names.get(info.label) > 1) info.label += ' · ' + id.slice(-6);
      const item = element('button', 'item');
      item.title = 'Ver ficha de ' + info.label + ' · ' + id;
      item.append(avatar(id), element('span', '', info.label), element('small', '', info.count));
      item.onclick = () => showProfile(id);
      const byAuthor = element('button', 'icon');
      byAuthor.title = 'Filtrar mensagens de ' + info.label;
      byAuthor.setAttribute('aria-label', byAuthor.title);
      byAuthor.setAttribute('aria-pressed', id === selected);
      byAuthor.dataset.id = id;
      byAuthor.append(icon('funnel'));
      byAuthor.onclick = () => filter(selected === id ? '' : id);
      const row = element('div', 'participant');
      row.append(item, byAuthor);
      $('#sessions').append(row);
    }
    $('#days').replaceChildren();
    for (const { day, count, first } of data.days) {
      const item = element('button', 'item');
      item.append(icon('calendar'), element('span', '', dayText(day, shortDay)), element('small', '', count));
      item.onclick = () => jump(first);
      $('#days').append(item);
    }
    if (composer) { updateRecipients(); references(); }
  }

  const hasNewer = () => view.start + view.messages.length < view.total;
  const nearEnd = () => !hasNewer() && scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 48;
  function showLatest() {
    latest.hidden = nearEnd();
    if (latest.hidden) pending = 0;
    latest.classList.toggle('new', pending > 0);
    const label = pending === 1 ? '1 nova mensagem' : pending + ' novas mensagens';
    latest.querySelector('span').textContent = pending ? label : 'Ir para o fim';
  }

  function render() {
    const filtered = Boolean(selected || term || showPinned || inTrash);
    const content = document.createDocumentFragment();
    let day;
    for (const msg of view.messages) {
      msg.day = localDay.format(new Date(msg.utc));
      if (day !== msg.day) {
        day = msg.day;
        const stamp = element('div', 'stamp', dayText(day, fullDay));
        stamp.id = 'day-' + day;
        content.append(stamp);
      }
      content.append(messageCard(msg));
    }
    if (!view.messages.length) {
      const box = element('div', 'empty');
      box.append(icon(filtered ? 'search' : 'chat'),
        element('h2', '', inTrash && !term ? 'Lixeira vazia' : filtered ? 'Nenhum resultado' : 'Nenhuma mensagem ainda'),
        inTrash && !term ? 'As mensagens movidas para a lixeira aparecerão aqui.' :
          filtered ? 'Tente outra busca ou limpe os filtros.' : 'As novas mensagens aparecerão aqui.');
      content.append(box);
    }
    $('#all').setAttribute('aria-pressed', !selected && !inTrash && !showPinned);
    $('#pins').setAttribute('aria-pressed', showPinned);
    $('h1').textContent = inTrash ? 'Lixeira' : showPinned ? 'Fixadas' : 'Conversa';
    if (composer) {
      composer.hidden = inTrash;
      $('#trash').setAttribute('aria-pressed', inTrash);
      $('#manage').hidden = inTrash;
      $('#binTools').hidden = !inTrash;
      if (inTrash) {
        const visible = new Set(view.messages.filter(m => !m.pinned).map(m => m.id));
        for (const id of checked) if (!visible.has(id)) checked.delete(id);
        showSelection();
      }
    }
    for (const item of $('#sessions').querySelectorAll('[data-id]')) item.setAttribute('aria-pressed', item.dataset.id === selected);
    $('#status').hidden = !filtered || (inTrash && !term);
    $('#status span').textContent = (selected ? nameFor(selected) + ' · ' : '') +
      (view.total === 1 ? '1 mensagem' : view.total + ' mensagens');
    $('#pager').hidden = view.total === view.messages.length && !everything;
    $('#loaded').textContent = `${view.messages.length} de ${view.total}`;
    $('#more').hidden = !view.start;
    $('#loadAll').textContent = everything ? 'Voltar à paginação' : 'Carregar todas';
    $('#loadAll').hidden = !everything && view.messages.length === view.total;
    $('#newer').hidden = !hasNewer();
    feed.replaceChildren(content);
  }

  function focusMessage(id) {
    const row = document.getElementById(id);
    if (!row) return;
    row.scrollIntoView({ block: 'start' });
    if (row.matches('article')) {
      row.classList.add('flash');
      setTimeout(() => row.classList.remove('flash'), 1800);
    }
  }

  // A janela normalmente contém até três lotes. A borda oposta é recuperada
  // pelo cursor quando a pessoa inverte o sentido da rolagem.
  async function load(mode = 'tail', target = '') {
    clearTimeout(retryTimer);
    loading?.abort();
    const request = loading = new AbortController();
    const old = view.messages;
    const params = new URLSearchParams({ q: term, from: selected });
    if (inTrash) params.set('trash', '1');
    if (showPinned) params.set('pinned', '1');
    if (mode === 'before') params.set('before', old[0].id);
    if (mode === 'after' || mode === 'append') params.set('after', old.at(-1).id);
    if (mode === 'jump') params.set('at', target);
    if (mode === 'refresh') {
      params.set('limit', old.length);
      if (old.length && !nearEnd() && !everything) params.set('at', old[0].id);
    }
    if (everything) params.set('all', '1');
    try {
      const response = await fetch('/messages?' + params, { signal: request.signal });
      if (response.status === 409 && loading === request) return load();
      if (!response.ok) throw new Error('Falha ao consultar a conversa.');
      const page = await response.json();
      if (loading !== request) return;
      const live = mode === 'append' || mode === 'refresh';
      const follow = live && nearEnd();
      const prevCount = view.total;
      const edge = scroll.getBoundingClientRect().top;
      const anchor = !follow && mode !== 'tail' && [...feed.querySelectorAll('article')]
        .find(el => el.getBoundingClientRect().bottom > edge);
      const top = anchor && anchor.getBoundingClientRect().top;
      const limit = batch * 3;
      if (mode === 'before') {
        page.messages = [...page.messages, ...old].slice(0, limit);
      } else if (mode === 'after' || mode === 'append') {
        if (follow && page.start + page.messages.length < page.total) return load('tail');
        const joined = [...old, ...page.messages];
        const trim = everything || (live && !follow) ? 0 : Math.max(0, joined.length - limit);
        page.start += trim - old.length;
        page.messages = everything ? joined : joined.slice(trim, trim + limit);
      }
      view = page;
      if (live && !follow) pending = Math.max(0, pending + view.total - prevCount);
      if (mode === 'tail' || mode === 'jump') pending = 0;
      render();
      if (mode === 'tail' || follow) scroll.scrollTop = scroll.scrollHeight;
      else if (mode === 'jump') focusMessage(target);
      else if (anchor) {
        const current = document.getElementById(anchor.id);
        if (current) scroll.scrollTop += current.getBoundingClientRect().top - top;
      }
      lastTop = scroll.scrollTop;
      showLatest();
      $('#warning').hidden = !channel.warning;
      $('#warning').textContent = channel.warning;
      if (channel.revision > view.revision) return load('refresh');
    } catch (error) {
      if (error.name !== 'AbortError') {
        $('#warning').textContent = 'Conexão interrompida. Tentando novamente…';
        retryTimer = setTimeout(() => load(mode, target), 2500);
        $('#warning').hidden = false;
      }
    } finally {
      if (loading === request) loading = null;
    }
  }

  function menu(open) {
    $('#app').classList.toggle('open', open);
    $('#menu').setAttribute('aria-expanded', open);
    $('main').inert = open;
    if (open) $('#close').focus();
  }

  function search(open) {
    $('header').classList.toggle('searching', open);
    $('#find use').setAttribute('href', open ? '#x' : '#search');
    $('#find').setAttribute('aria-label', open ? 'Fechar busca' : 'Buscar mensagens');
    if (open) query.focus();
    else query.blur();
  }

  function filter(id = '', mode = '') {
    inTrash = mode === 'trash';
    showPinned = mode === 'pinned';
    selected = id;
    query.value = '';
    menu(false);
    search(false);
    reset();
  }

  function reset() {
    checked.clear();
    clearTimeout(searchTimer);
    term = query.value.trim();
    everything = false;
    load();
  }

  function jump(target, keepTrash = false) {
    menu(false);
    if (document.getElementById(target)) {
      focusMessage(target);
      lastTop = scroll.scrollTop;
      return;
    }
    clearTimeout(searchTimer);
    inTrash = keepTrash;
    showPinned = false;
    selected = term = query.value = '';
    everything = false;
    search(false);
    load('jump', target);
  }

  $('#more').onclick = () => load('before');
  $('#newer').onclick = () => load('after');
  $('#loadAll').onclick = () => {
    if (everything) return reset();
    if (view.total > batch * 3 &&
        !confirm(`Carregar todas as ${view.total} mensagens? Isso pode consumir bastante memória nesta aba.`)) return;
    everything = true;
    load('refresh');
  };
  $('#all').onclick = $('#clear').onclick = () => filter();
  $('#pins').onclick = () => filter('', 'pinned');
  if (composer) $('#trash').onclick = () => filter('', 'trash');
  $('#menu').onclick = () => menu(true);
  $('#close').onclick = $('#shade').onclick = () => menu(false);
  $('#find').onclick = () => {
    if (!$('header').classList.contains('searching')) return search(true);
    search(false);
    query.value = '';
    reset();
  };
  query.oninput = () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(reset, 220);
  };
  latest.onclick = () => {
    if (hasNewer()) return load();
    scroll.scrollTop = scroll.scrollHeight;
  };
  scroll.onscroll = () => {
    const delta = scroll.scrollTop - lastTop;
    lastTop = scroll.scrollTop;
    showLatest();
    if (loading || everything || !view.messages.length) return;
    if (delta < 0 && lastTop < 100 && view.start) load('before');
    if (delta > 0 && scroll.scrollHeight - lastTop - scroll.clientHeight < 100 && hasNewer()) load('after');
  };
  window.onresize = () => {
    if (window.innerWidth > 760) menu(false);
    showLatest();
  };
  document.onkeydown = event => {
    if ($('dialog[open]') || event.target.matches('textarea, #display, #recipientSearch')) return;
    if (event.key === '/' && event.target !== query && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      menu(false);
      search(true);
    }
    if (event.key === 'Escape') {
      if ($('#app').classList.contains('open')) menu(false);
      else if (composer && $('#dest').open) $('#dest').open = false;
      else if (query === document.activeElement || query.value || $('header').classList.contains('searching')) {
        search(false);
        query.value = '';
        reset();
      }
    }
  };


  async function api(route, data) {
    const response = await fetch(route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-AI-Chat': instance },
      body: JSON.stringify(data)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Falha ao alterar a conversa.');
    return result;
  }

  async function manage(route, data) {
    try { await api(route, data); }
    catch (error) { alert(error.message); }
  }

  function showSelection() {
    const count = checked.size;
    $('#selection').textContent = count ? 'Selecionadas · ' + count : 'Toda a lixeira · ' + channel.trashed;
    $('#unselect').hidden = !count;
    $('#recover b').textContent = count ? 'Restaurar seleção' : 'Restaurar tudo';
    $('#purge b').textContent = count ? 'Excluir seleção' : 'Esvaziar lixeira';
    $('#recover').disabled = $('#purge').disabled = !channel.trashed;
  }

  async function review(op, scope) {
    const dialog = $('#decision'), apply = $('#apply');
    try {
      const preview = await api('/preview', { op, ...scope });
      const count = preview.count === 1 ? '1 mensagem' : preview.count + ' mensagens';
      const label = { move: 'Mover para a lixeira', restore: 'Restaurar', delete: 'Excluir permanentemente' }[op];
      const lines = [];
      if (scope.ids) {
        if (scope.ids.length === 1) {
          const msg = view.messages.find(m => m.id === scope.ids[0]);
          if (msg) lines.push(nameFor(msg.from) + ' · ' + heading(msg));
          lines.push('Mensagem ' + scope.ids[0] + '.');
        } else lines.push('Apenas a seleção atual.');
      }
      else {
        lines.push((op === 'move' ? 'Todo o canal' : 'Toda a lixeira') + ', independentemente dos filtros.');
        if (preview.cutoff) lines.push('Anteriores a ' + new Date(preview.cutoff).toLocaleString('pt-BR') + '.');
      }
      lines.push('Fixadas protegidas: ' + preview.protectedCount + '.');
      if (op === 'delete' && preview.count) lines.push('\nEsta ação é permanente e não pode ser desfeita.');
      $('#decisionTitle').textContent = preview.count ? label + ' · ' + count : 'Nenhuma mensagem elegível';
      $('#scope').textContent = lines.join('\n');
      $('#cancelAction').textContent = preview.count ? 'Cancelar' : 'Fechar';
      apply.textContent = op === 'delete' ? 'Excluir de vez' : label;
      apply.classList.toggle('danger', op === 'delete');
      apply.hidden = !preview.count;
      apply.disabled = false;
      apply.onclick = async () => {
        apply.disabled = true;
        dialog.close();
        try {
          const result = await api('/confirm', { token: preview.token });
          if (result.skipped) alert('Processadas: ' + result.changed + '. Preservadas por alteração ou conflito: ' + result.skipped + '.');
          menu(false);
        } catch (error) { alert(error.message); }
      };
      if (!dialog.open) dialog.showModal();
    } catch (error) { alert(error.message); }
  }

  // A busca filtra a lista visível. A seleção em grupo usa todos os autores de IA do canal.
  const aiIds = () => [...authors.values()].filter(person => !person.human).map(person => person.id);

  function syncRecipients() {
    const ids = aiIds();
    const group = $('#allAI');
    const count = ids.filter(id => recipients.has(id)).length;
    group.disabled = !ids.length;
    group.checked = count > 0 && count === ids.length;
    group.indeterminate = count > 0 && count < ids.length;
    const label = 'Todas as IAs (' + ids.length + ')';
    $('#aiLabel').textContent = label;
    $('#noMentions').checked = !recipients.size;
    for (const box of $('#choices').querySelectorAll('input')) box.checked = recipients.has(box.value);

    const names = [...recipients].map(nameFor);
    const summary = !names.length ? 'Sem menções' : names.length === 1 ? names[0]
      : group.checked && count === names.length ? label : names.length + ' destinatários';
    $('#destLabel').textContent = summary;
    $('#destLabel').title = names.join(', ') || summary;
    $('#clearTargets').hidden = !recipients.size && !responding.size;
    const notice = $('#replyNotice');
    notice.hidden = !responding.size || !!recipients.size;
    if (!notice.hidden) {
      const senders = new Set([...responding.values()].map(target => target.from));
      notice.textContent = senders.size === 1 ? 'A resposta ainda avisa o autor.' : 'A resposta ainda avisa os autores.';
    }
  }

  function updateRecipients() {
    const choices = $('#choices');
    const focused = choices.contains(document.activeElement) ? document.activeElement.value : null;
    choices.replaceChildren();
    const normalizeName = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const filter = normalizeName($('#recipientSearch').value.trim());
    for (const id of new Set([...authors.keys(), ...recipients])) {
      if (filter && !normalizeName([nameFor(id), authors.get(id)?.display, id].join(' ')).includes(filter)) continue;
      const label = element('label');
      const box = element('input');
      box.type = 'checkbox';
      box.value = id;
      box.onchange = () => {
        if (box.checked) recipients.add(id);
        else recipients.delete(id);
        syncRecipients();
      };
      label.title = authors.get(id)?.detail || id;
      label.append(box, element('span', '', nameFor(id)), element('code', '', id));
      choices.append(label);
      if (id === focused) box.focus({ preventScroll: true });
    }
    if (!choices.childElementCount) choices.append(element('small', '', 'Participante não encontrado.'));
    syncRecipients();
  }

  function references() {
    const list = $('#reference');
    list.hidden = !responding.size;
    list.replaceChildren();
    for (const [id, target] of responding) {
      const text = nameFor(target.from) + ' · ' + heading(target);
      const line = element('div', 'line');
      const remove = element('button', 'icon');
      remove.type = 'button';
      remove.setAttribute('aria-label', 'Remover referência ' + id);
      remove.append(icon('x'));
      remove.onclick = () => { responding.delete(id); references(); updateRecipients(); };
      line.append(icon('reply'), element('span', '', text + ' · ' + id), remove);
      list.append(line);
    }
  }

  function respond(msg, reply) {
    recipients.add(msg.from);
    if (reply) responding.set(msg.id, { from: msg.from, subject: msg.subject });
    references();
    updateRecipients();
    $('#text').focus();
  }

  function enableWriter() {
    const input = $('#text'), submit = $('#send'), dialog = $('#identity'), name = $('#display');
    const dest = $('#dest'), error = $('#sendError');
    let resume = false, busy = false;
    try {
      display = sessionStorage.getItem('ai-chat.name') || '';
    } catch { /* A identidade ainda pode ficar em memória nesta página. */ }
    $('#cancelAction').onclick = () => $('#decision').close();
    $('#clean').onclick = () => {
      const value = $('#period').value;
      review('move', value === 'all' ? { all: true } : { hours: Number(value) });
    };
    $('#unselect').onclick = () => {
      checked.clear();
      for (const box of feed.querySelectorAll('.binChoice')) box.checked = false;
      showSelection();
    };
    const trashScope = () => checked.size ? { ids: [...checked] } : { all: true };
    $('#recover').onclick = () => review('restore', trashScope());
    $('#purge').onclick = () => review('delete', trashScope());
    const lookup = $('#recipientSearch');
    function clearTargets() {
      recipients.clear();
      responding.clear();
      lookup.value = '';
      dest.open = false;
      references();
      updateRecipients();
    }
    $('#clearTargets').onclick = () => { clearTargets(); input.focus(); };
    $('#noMentions').onchange = () => {
      recipients.clear();
      syncRecipients();
    };
    $('#allAI').onchange = event => {
      for (const id of aiIds()) {
        if (event.target.checked) recipients.add(id);
        else recipients.delete(id);
      }
      syncRecipients();
    };
    lookup.oninput = updateRecipients;
    lookup.onkeydown = event => {
      if (event.isComposing) return;
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault();
        if (event.key === 'Enter' && lookup.value.trim()) $('#choices input')?.click();
        dest.open = false;
        input.focus();
      }
    };
    dest.onkeydown = event => {
      if (event.key === 'Enter' && event.target.matches('input[type=checkbox], input[type=radio]')) {
        event.preventDefault();
        event.target.click();
      }
    };
    dest.ontoggle = () => {
      if (!dest.open) {
        lookup.value = '';
        updateRecipients();
      }
    };
    const showIdentity = () => { $('.identity span').textContent = display || 'Seu nome'; };
    showIdentity();
    function askName(andSend) {
      resume = andSend;
      name.value = display;
      name.setCustomValidity('');
      $('#identity .primary').textContent = andSend ? 'Salvar e enviar' : 'Salvar';
      dialog.showModal();
      name.select();
    }
    $('.identity').onclick = () => askName(false);
    $('#cancel').onclick = () => dialog.close();
    name.oninput = () => name.setCustomValidity('');
    $('#identity form').onsubmit = event => {
      event.preventDefault();
      const value = name.value.trim();
      if (!/^[\p{L}\p{M}\p{N} .’'-]+$/u.test(value) || !/[a-z0-9]/i.test(value.normalize('NFD'))) {
        name.setCustomValidity('Use um nome com ao menos uma letra latina ou número para formar o código.');
        name.reportValidity();
        return;
      }
      display = value;
      try {
        sessionStorage.setItem('ai-chat.name', display);
      } catch { /* Navegador com armazenamento desativado. */ }
      showIdentity();
      dialog.close();
      if (resume) send();
    };
    document.addEventListener('click', event => {
      if (!dest.contains(event.target)) dest.open = false;
    }, true);
    input.oninput = event => {
      const end = input.selectionStart;
      if (event?.data === '@' && /(^|\s)@$/.test(input.value.slice(0, end)) && authors.size) {
        input.setRangeText('', end - 1, end, 'end');
        dest.open = true;
        lookup.focus();
      }
      const follow = nearEnd();
      input.style.height = 'auto';
      input.style.height = input.scrollHeight + 'px';
      if (follow) scroll.scrollTop = scroll.scrollHeight;
      submit.disabled = busy || !input.value.trim();
    };
    input.onkeydown = event => {
      if (event.key === 'Escape') dest.open = false;
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        send();
      }
    };
    composer.onsubmit = event => {
      event.preventDefault();
      send();
    };
    async function send() {
      if (busy || !input.value.trim()) return;
      if (!display) return askName(true);
      busy = submit.disabled = input.readOnly = true;
      dest.open = false;
      error.hidden = true;
      try {
        await api('/messages', { display, text: input.value, mentions: [...recipients], replies: [...responding.keys()] });
        input.value = '';
        clearTargets();
        if (selected || term || showPinned || inTrash) filter();
        else if (hasNewer() || !nearEnd()) load();
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      } finally {
        busy = input.readOnly = false;
        input.oninput();
        input.focus();
      }
    }
  }

  if (composer) enableWriter();
  let channel, source, reconnectTimer;
  function receive(event) {
    channel = JSON.parse(event.data);
    if (channel.instance !== instance) {
      source.close();
      clearTimeout(retryTimer);
      if (!composer || !$('#text').value) return location.reload();
      $('#warning').textContent = 'O servidor reiniciou. Copie seu rascunho e recarregue a página.';
      $('#warning').hidden = false;
      $('#live').textContent = 'Desconectado';
      $('#live').classList.add('wait');
      return;
    }
    $('#channel').textContent = channel.folder;
    $('#live').textContent = 'Ao vivo';
    $('#live').classList.remove('wait');
    navigation(channel);
    if (loading) return;
    const append = !inTrash && !showPinned && !everything && channel.append && view.revision + 1 === channel.revision && view.messages.length;
    if (!view.revision) load();
    else if (view.revision !== channel.revision) load(append ? 'append' : 'refresh');
  }

  function connect() {
    clearTimeout(reconnectTimer);
    source?.close();
    source = new EventSource('/events?tz=' + encodeURIComponent(localDay.resolvedOptions().timeZone));
    source.onmessage = receive;
    source.onerror = () => {
      $('#live').textContent = 'Reconectando';
      $('#live').classList.add('wait');
      // Alguns navegadores fecham o fluxo em vez de reconectá-lo.
      if (source.readyState === EventSource.CLOSED) reconnectTimer = setTimeout(connect, 2500);
    };
  }
  window.addEventListener('online', connect);
  connect();
}


module.exports = { sshDestination, executeOnHost };

if (require.main === module && process.argv[2] === 'monitor-worker') {
  if (process.send) process.once('message', monitorWorker);
  else { console.error('Use monitor start.'); process.exitCode = 1; }
} else if (require.main === module) main().catch(error => {
  console.error(options?.json ? wire({ error: error.message }) : printable('AI.Chat — ' + error.message));
  process.exitCode = 1;
});
