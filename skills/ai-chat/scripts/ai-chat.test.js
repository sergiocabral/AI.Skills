#!/usr/bin/env node
// node ai-chat.test.js · Testes de caixa-preta, sem pacotes ou canal real.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { Readable } = require('node:stream');
const { createInterface } = require('node:readline');
const { Script } = require('node:vm');

const app = path.join(__dirname, 'ai-chat.js');
const lua = 'aa00bb', sol = '00bbcc';
const id = n => n.toString(16).padStart(12, '0');
const file = (n, pin = false) => {
  const stamp = new Date(Date.UTC(2025, 0, 1, 0, n)).toISOString().slice(0, 19);
  return stamp.replace('T', '_').replaceAll(':', '-') + 'Z_' + id(n) + (pin ? '.pinned.txt' : '.txt');
};

// Manuscrito independente do serializador do app, inclusive com quebras do Windows.
function manual(n, { from = lua, mentions = '-', replies = '-', body = 'Texto ' + n } = {}) {
  return ['Protocolo: ai-chat@2.0.0', 'ID: ' + id(n), 'Tipo: conversa', 'De: ' + from,
    'Nome: ' + (from === lua ? 'Lua' : 'Sol'), 'Ferramenta: Codex', 'Provedor: OpenAI',
    'Modelo: desconhecido', 'Menções: ' + mentions, 'Respostas: ' + replies,
    'Trabalho: testes', 'Assunto: Revisão ' + n, '', body, ''].join('\r\n');
}

function sandbox(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-chat-test-'));
  const dir = path.join(home, 'AI.Chat');
  fs.mkdirSync(dir);
  const env = { ...process.env, HOME: home, USERPROFILE: home, XDG_STATE_HOME: path.join(home, 'state'),
    PORT: '0', AI_CHAT_DIR: '', TZ: 'Pacific/Honolulu' };
  const save = (name, text) => fs.writeFileSync(path.join(dir, name), text);
  const read = name => fs.readFileSync(path.join(dir, name), 'utf8');
  const names = () => fs.readdirSync(dir).filter(n => !['go.lock', 'go', 'go.bat'].includes(n)).sort();
  const children = [];
  const abort = new AbortController();
  t.after(async () => {
    abort.abort();
    for (const { child, exited } of children) {
      if (child.exitCode === null && !child.signalCode) child.kill();
      await exited;
    }
    fs.rmSync(home, { recursive: true });
  });

  function start(...args) {
    const child = spawn(process.execPath, [app, ...args, '--json'], {
      cwd: home, env, stdio: ['ignore', 'pipe', 'inherit']
    });
    const exited = once(child, 'exit');
    children.push({ child, exited });
    return child;
  }
  function run(args, input) {
    return spawnSync(process.execPath, [app, ...args, '--json'], {
      cwd: home, env, input, encoding: 'utf8', timeout: 6000
    });
  }
  function cli(...args) {
    const result = run(args);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim().split('\n').length, 1);
    return JSON.parse(result.stdout);
  }

  async function serve(...args) {
    const child = start(...args);
    const [line] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(5000) });
    const { url } = JSON.parse(line);
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
    const get = route => fetch(url + route, { signal: AbortSignal.timeout(5000) });
    const history = async (params = {}) => {
      const response = await get('/messages?' + new URLSearchParams(params));
      assert.equal(response.status, 200);
      return response.json();
    };
    const response = await fetch(url + '/events?tz=America%2FSao_Paulo', {
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(20000)])
    });
    assert.match(response.headers.get('content-type'), /text\/event-stream/);
    const lines = createInterface({ input: Readable.fromWeb(response.body) });
    const events = lines[Symbol.asyncIterator]();
    async function next() {
      while (true) {
        const { value, done } = await events.next();
        assert.ok(!done, 'Fluxo encerrado antes do evento esperado.');
        if (value.startsWith('data: ')) return JSON.parse(value.slice(6));
      }
    }
    const initial = await next();
    const post = (route, data, headers = {}) => fetch(url + route, {
      method: 'POST', signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json', Origin: url, 'X-AI-Chat': initial.instance, ...headers },
      body: JSON.stringify(data)
    });
    async function change(route, data) {
      const res = await post(route, data);
      assert.ok(res.ok, route + ' ' + res.status);
      return res.json();
    }
    return { url, get, history, initial, next, post, change };
  }
  return { home, dir, env, read, save, names, start, run, cli, serve };
}

test('Ajuda, opções inválidas e proteção no modo de leitura', async t => {
  const { run, serve, names } = sandbox(t);
  const usage = run(['--help']).stdout;
  for (const flag of ['--write', '--readonly', '--record', '--all', 'prepare', 'stop', 'inbox']) assert.ok(usage.includes(flag));
  for (const args of [['--writ'], ['--port', '65536'], ['--port', 'abc'], [app], ['init', '--write'], ['--readonly', '--write']]) {
    assert.equal(run(args).status, 1, args.join(' '));
  }
  const { get, post, history } = await serve('--readonly');
  for (const route of ['/messages', '/alias', '/pin', '/preview', '/restore', '/confirm']) {
    assert.equal((await post(route, {})).status, 405);
  }
  assert.deepEqual((await history({ trash: 1 })).messages, []);
  assert.equal((await get('/ai-chat.js')).status, 404);
  assert.deepEqual(names(), []);
  const html = await (await get('/')).text();
  assert.doesNotMatch(html, /<form id="composer"|id="trash"|id="clean"/);
  new Script(html.match(/<script [^>]+>([\s\S]+)<\/script>/)[1]);
});

test('Busca global, paginação, UTC no dia local, sessões recentes e resposta fora da janela', async t => {
  const { save, serve } = sandbox(t);
  save(file(0), manual(0, { from: sol, body: 'Ação e café.' }));
  for (let n = 1; n <= 120; n++) save(file(n), manual(n, { replies: n === 120 ? id(0) : '-' }));
  save('temporario.tmp', 'ignorar');
  save('outro.txt', 'ignorar');
  const { initial, history, get, next } = await serve();
  assert.equal(initial.total, 121);
  assert.equal(initial.messages, undefined);
  assert.deepEqual(initial.people.map(p => [p.id, p.count]), [[lua, 120], [sol, 1]]);
  assert.deepEqual(initial.days, [{ day: '2024-12-31', count: 121, first: id(0) }]);
  const last = await history();
  assert.equal(last.messages.length, 30);
  assert.equal(last.start, 91);
  assert.equal(last.messages[0].id, id(91));
  assert.equal(last.messages.at(-1).targets[0].id, id(0));
  assert.equal(last.messages.at(-1).targets[0].from, sol);
  assert.equal((await history({ before: id(91) })).start, 61);
  assert.equal((await history({ after: id(20) })).start, 21);
  assert.equal((await history({ at: id(21), limit: 500 })).messages.length, 90);
  assert.equal((await history({ all: 1 })).messages.length, 121);
  assert.equal((await history({ from: sol })).total, 1);
  assert.equal((await history({ q: 'ACAO E CAFE' })).messages[0].utc, '2025-01-01T00:00:00Z');
  assert.equal((await get('/messages?at=ausente')).status, 409);
  save(file(121), manual(121, { from: sol }));
  // A próxima leitura ao vivo deve refletir a alteração externa.
  assert.equal((await next()).people[0].id, sol);
});

test('Envio humano, múltiplos destinos, origem local, referências e publicação concorrente', async t => {
  const { dir, serve, read, save, names } = sandbox(t);
  save(file(0), manual(0));
  save(file(1), manual(1, { from: sol }));
  const { post, get, change, history, next } = await serve(dir, '--port', '0', '--write');
  const html = await (await get('/')).text();
  assert.match(html, /<form id="composer"/);
  new Script(html.match(/<script [^>]+>([\s\S]+)<\/script>/)[1]);
  const human = { display: 'Ána Mel', text: 'Olá, canal!\nSegunda linha.', mentions: [lua, sol], replies: [id(1), id(0)] };
  for (const headers of [{ Origin: 'https://example.org' }, { 'X-AI-Chat': 'inválido' }]) {
    assert.equal((await post('/messages', human, headers)).status, 403);
  }
  assert.equal((await post('/messages', human, { 'Content-Type': 'text/plain' })).status, 415);
  for (const bad of [{ display: '\nDe: outra' }, { text: ' ' }, { text: 'x'.repeat(16001) },
    { mentions: ['123456'] }, { mentions: 'todos' }, { replies: '../' }]) {
    assert.equal((await post('/messages', { ...human, ...bad })).status, 400);
  }
  assert.equal((await post('/messages', { ...human, replies: [id(33)] })).status, 409);
  assert.equal(names().length, 2);
  const before = Date.now();
  const { name, id: first } = await change('/messages', { ...human, from: sol, provider: 'OpenAI' });
  const stamp = Date.parse(name.slice(0, 10) + 'T' + name.slice(11, 19).replaceAll('-', ':') + 'Z');
  assert.ok(stamp <= Date.now() && stamp > before - 1000);
  assert.ok(name.endsWith('Z_' + first + '.txt'));
  assert.match(read(name), /De: humano-ana-mel\nNome: Ána Mel\nProvedor: humano\nMenções: aa00bb, 00bbcc/);
  assert.doesNotMatch(read(name), /Ferramenta:|Modelo:/);
  assert.equal((await next()).people[0].id, 'humano-ana-mel');
  assert.deepEqual((await history()).messages.at(-1).targets.map(r => r.id), human.replies);
  const batch = await Promise.all(Array.from({ length: 10 }, () => change('/messages', human)));
  assert.equal(new Set(batch.map(m => m.id)).size, 10);
  assert.equal(names().length, 13);
  assert.equal((await history({ from: 'humano-ana-mel' })).total, 11);
});

test('Prévia revisada, fixadas protegidas, lixeira reversível e confirmação única', async t => {
  const { serve, read, save, names } = sandbox(t);
  save(file(0), manual(0));
  save(file(1, true), manual(1));
  save(file(2), manual(2));
  save('notas.txt', 'pessoal');
  const { change, history, post } = await serve('--write');
  for (const hours of [1, 6, 24, 168, 720]) {
    const check = await change('/preview', { hours });
    assert.equal(check.count, 2);
    assert.equal(check.protectedCount, 1);
  }
  assert.equal((await post('/preview', { hours: 0 })).status, 400);
  const preview = await change('/preview', { hours: 24 });
  await change('/pin', { id: id(0), pinned: true });
  assert.equal(read(file(0, true)), manual(0));
  save(file(3), manual(3));
  assert.deepEqual(await change('/confirm', preview), { changed: 1, skipped: 1 });
  assert.equal((await post('/confirm', preview)).status, 409);
  assert.equal((await history({ pinned: 1 })).total, 2);
  assert.equal((await history({ trash: 1 })).messages[0].id, id(2));
  assert.equal(read('_trash/' + file(2)), manual(2));
  await change('/restore', { id: id(2) });
  assert.equal(read(file(2)), manual(2));
  await change('/pin', { id: id(0), pinned: false });
  assert.equal(read(file(0)), manual(0));
  const removal = await change('/preview', { hours: 6 });
  save(file(3), manual(3, { body: 'Texto alterado depois da prévia' }));
  assert.deepEqual(await change('/confirm', removal), { changed: 2, skipped: 1 });
  save('_trash/' + file(5, true), manual(5));
  save('_trash/nota.txt', 'pessoal');
  const permanent = await change('/preview', { empty: true });
  assert.equal(permanent.protectedCount, 1);
  assert.equal(permanent.count, 2);
  assert.deepEqual(await change('/confirm', permanent), { changed: 2, skipped: 0 });
  assert.equal(read('_trash/nota.txt'), 'pessoal');
  assert.equal(read('_trash/' + file(5, true)), manual(5));
  assert.equal(read(file(1, true)), manual(1));
  assert.deepEqual(names(), [file(1, true), file(3), '_trash', 'notas.txt'].sort());
});

test('Canal manual, duplicatas, protocolo incorreto e links não entram em uma limpeza', async t => {
  const { dir, home, save, serve, cli, read } = sandbox(t);
  save(file(1), manual(1));
  save(file(1, true), manual(1));
  save(file(2), manual(2).replace('ai-chat@2.0.0', 'versao@1.0.0'));
  save(file(3), manual(3).replace('De: aa00bb', 'De: aa00bb\nDe: 123456'));
  save(file(4), manual(5));
  const outside = path.join(home, 'fora.txt');
  fs.writeFileSync(outside, manual(6));
  if (process.platform !== 'win32') fs.symlinkSync(outside, path.join(dir, file(6)));
  assert.equal(cli('doctor').ok, false);
  const { initial, change } = await serve('--write');
  assert.equal(initial.total, 0);
  assert.equal((await change('/preview', { hours: 1 })).count, 0);
  assert.equal(read(file(1, true)), manual(1));
  assert.equal(fs.readFileSync(outside, 'utf8'), manual(6));
});

test('A lixeira não segue um link para outra pasta', { skip: process.platform === 'win32' }, async t => {
  const { dir, home, save, run, read } = sandbox(t);
  save(file(1), manual(1));
  fs.symlinkSync(home, path.join(dir, '_trash'));
  assert.equal(run(['--write']).status, 1);
  assert.equal(read(file(1)), manual(1));
});

test('Identidade de IA, stdin, consulta, menções múltiplas e canais independentes', async t => {
  const { home, dir, cli, run, save, read, env, serve } = sandbox(t);
  const second = path.join(home, 'outro canal');
  const session = cli('init', '--name', 'Brisa', '--provider', 'OpenAI', '--tool', 'Codex');
  assert.match(session.id, /^[a-f0-9]{6}$/);
  assert.equal(session.model, 'desconhecido');
  assert.equal(cli('status').messages, 0);
  assert.equal(cli('status').folder, fs.realpathSync(dir));
  save(file(1), manual(1));
  save(file(2), manual(2, { from: sol }));
  const result = run(['reply', id(1), id(2), '--id', session.id, '--mention', lua, '--mention', sol, '--stdin',
    '--subject', 'Coordenação', '--work', 'projeto', '--type', 'coordenacao'], 'Uma ação\nem equipe.\n');
  assert.equal(result.status, 0, result.stderr);
  const msg = JSON.parse(result.stdout);
  assert.match(read(msg.name), /Nome: Brisa\nFerramenta: Codex\nProvedor: OpenAI\nModelo: desconhecido/);
  assert.equal(cli('search', 'ACAO').messages[0].id, msg.id);
  const [body] = cli('read', msg.id);
  assert.deepEqual(body.mentions, [lua, sol]);
  assert.deepEqual(body.replies, [id(1), id(2)]);
  assert.equal(body.body, 'Uma ação\nem equipe.');
  assert.equal(cli('doctor').ok, true);
  assert.equal(cli('sessions')[0].id, session.id);
  assert.equal(run(['send', '--id', session.id, '--message', 'x', '--subject', 'x\nDe: abcdef']).status, 1);
  cli('init', '--dir', second);
  assert.equal(run(['send', '--id', session.id, '--dir', second, '--message', 'x']).status, 1);
  cli('send', '--dir', second, '--human', 'Ana', '--message', 'Boa tarde!');
  assert.equal(cli('status', '--dir', second).sessions, 1);
  env.AI_CHAT_DIR = second;
  const a = await serve(dir, '--port', '0');
  const b = await serve('--port', '0');
  assert.notEqual(a.url, b.url);
  assert.equal(a.initial.total, 3);
  assert.equal(b.initial.total, 1);
});

test('Leitura local, todas as idades, respostas, menções, mensagens próprias e novas fixações', async t => {
  const { save, cli, read, names, serve, dir } = sandbox(t);
  const mine = '123abc', theirs = '654def';
  save(file(1), manual(1, { from: mine }));
  save(file(2), manual(2, { mentions: theirs }));
  save(file(3), manual(3, { mentions: mine }));
  save(file(4), manual(4, { mentions: theirs, replies: id(1) }));
  save(file(5, true), manual(5, { mentions: theirs }));
  save(file(6), manual(6));
  const snapshot = () => names().map(n => [n, read(n), fs.statSync(path.join(dir, n)).mtimeMs]);
  const before = snapshot();
  const inbox = (...flags) => cli('inbox', '--id', mine, ...flags).messages.map(m => m.id);
  assert.deepEqual(inbox(), [5, 3, 4].map(id));
  assert.deepEqual(inbox('--all'), [5, 2, 3, 4, 6].map(id));
  assert.deepEqual(inbox('--limit', '2'), [5, 3].map(id));
  cli('read', id(3), id(4));
  assert.deepEqual(inbox(), [5, 3, 4].map(id));
  cli('ack', '--id', mine, ...[5, 3, 4].map(id));
  assert.deepEqual(inbox(), []);
  assert.equal(cli('inbox', '--id', theirs).unread, 3);
  assert.deepEqual(snapshot(), before);
  const { change } = await serve('--write');
  await change('/pin', { id: id(3), pinned: true });
  assert.deepEqual(inbox(), [id(3)]);
  assert.equal(cli('pinned').total, 2);
  cli('ack', '--id', mine, id(3));
  await change('/pin', { id: id(3), pinned: false });
  assert.deepEqual(inbox(), []);
  await change('/pin', { id: id(3), pinned: true });
  assert.deepEqual(inbox(), [id(3)]);
});

test('Espera sem web só entrega uma linha ao receber algo relevante ou no fim do prazo', async t => {
  const { start, save, cli } = sandbox(t);
  save(file(7), manual(7, { from: sol }));
  const pending = start('wait', '--id', lua, '--timeout', '5');
  let output = '';
  pending.stdout.on('data', chunk => { output += chunk; });
  const closed = once(pending, 'close');
  save(file(1), manual(1));
  save(file(2), manual(2, { from: sol, mentions: 'deadbe' }));
  await new Promise(resolve => setTimeout(resolve, 350));
  assert.equal(output, '');
  assert.equal(pending.exitCode, null);
  save(file(3), manual(3, { from: sol, mentions: lua }));
  const [code] = await closed;
  assert.equal(code, 0);
  assert.equal(output.trim().split('\n').length, 1);
  assert.equal(JSON.parse(output).messages[0].id, id(3));
  cli('ack', '--id', lua, id(3));
  assert.deepEqual(cli('wait', '--id', lua, '--all', '--timeout', '1').messages.map(m => m.id), [2, 7].map(id));
  assert.deepEqual(cli('wait', '--id', lua, '--timeout', '1'), { unread: 0, messages: [], timeout: true });
});

test('O histórico inclui mensagens confirmadas, preserva a versão anterior e evita sobrescrita na restauração', async t => {
  const { save, read, cli, serve } = sandbox(t);
  const old = '2024-12-15_12-00-00_lua-123456_oi.txt';
  const legacy = 'Protocolo: inter-session-chat@1.2.0\n\nMensagem anterior';
  save(old, legacy);
  save(file(1), manual(1));
  save(file(2), manual(2, { from: sol, replies: id(1) }));
  cli('ack', '--id', lua, id(2));
  assert.equal(cli('inbox', '--id', lua).unread, 0);
  const recent = cli('history', '--limit', '1');
  assert.equal(recent.total, 2);
  assert.deepEqual(recent.messages.map(m => m.id), [id(2)]);
  const { change, post, history } = await serve('--write');
  await change('/pin', { id: id(2), pinned: true });
  const plan = await change('/preview', { hours: 1 });
  assert.equal(plan.count, 1);
  await change('/confirm', plan);
  assert.deepEqual((await history()).messages[0].targets, [{ id: id(1) }]);
  save(file(1), manual(1, { body: 'Outra mensagem' }));
  assert.equal((await post('/restore', { id: id(1) })).status, 409);
  assert.equal(read(file(1)), manual(1, { body: 'Outra mensagem' }));
  assert.equal(read('_trash/' + file(1)), manual(1));
  assert.equal(read(old), legacy);
});

test('Só registro publica sem carregar o histórico na saída nem consumir pendências', t => {
  const { save, cli, read, run } = sandbox(t);
  save(file(1), manual(1, { body: 'Mensagem geral pendente' }));
  const user = cli('init');
  save(file(2), manual(2, { mentions: user.id }));
  const before = cli('inbox', '--id', user.id, '--all');
  const result = cli('send', '--id', user.id, '--record', '--message', 'Concluído');
  assert.deepEqual(Object.keys(result), ['id', 'name']);
  assert.match(read(result.name), /Protocolo: ai-chat@2\.0\.0[\s\S]+Tipo: conversa[\s\S]+Assunto: \[Só registro\] Concluído/);
  assert.deepEqual(cli('inbox', '--id', user.id, '--all'), before);
  assert.equal(cli('inbox', '--id', user.id).unread, 1);
  assert.equal(run(['send', '--human', 'Teste', '--record', '--message', 'x']).status, 1);
});

test('Disputa simultânea, modo persistente, status e parada pelo canal local', async t => {
  const { start, dir, cli, run, read, save, env } = sandbox(t);
  const startWeb = async () => {
    const child = start('serve');
    const [chunk] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(6000) });
    return { child, ...JSON.parse(chunk) };
  };
  const results = await Promise.all([startWeb(), startWeb(), startWeb()]);
  const active = results.find(r => !r.reused);
  assert.equal(results.filter(r => r.reused).length, 2);
  assert.ok(active.writable);
  assert.equal(new Set(results.map(v => v.url)).size, 1);
  assert.equal(cli('status').web.url, active.url);
  const status = () => spawnSync(process.execPath, [app, 'status', '--dir', dir], { env, encoding: 'utf8' }).stdout;
  assert.ok(status().includes(active.url + ' · Escrita habilitada · PID ' + active.pid));
  assert.equal(cli('serve', '--readonly').writable, true);
  assert.equal((await fetch(active.url + '/stop', { method: 'POST' })).status, 405);
  const original = read('go.lock');
  save('go.lock', JSON.stringify({ ...JSON.parse(original), pid: process.pid }));
  assert.equal(run(['stop']).status, 1);
  assert.equal((await fetch(active.url)).status, 200);
  save('go.lock', original);
  const closed = once(active.child, 'exit');
  assert.equal(cli('stop').stopped, true);
  await closed;
  assert.equal(fs.existsSync(path.join(dir, 'go.lock')), false);
  assert.equal(cli('status').web, null);
  assert.equal(cli('stop').stopped, false);
  assert.match(status(), /Web desligada/);
});

test('Porta em uso, retomada após queda e isolamento entre canais', async t => {
  const { home, dir, env, cli, start, run, serve } = sandbox(t);
  const other = path.join(home, 'Segunda pasta');
  fs.mkdirSync(other);
  delete env.PORT;
  const child = start(dir);
  const [chunk] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(5000) });
  const first = JSON.parse(chunk);
  const port = Number(new URL(first.url).port);
  assert.ok(port >= 3000);
  assert.equal(run([other, '--port', String(port)]).status, 1);
  const b = await serve(other, '--readonly');
  assert.ok(Number(new URL(b.url).port) > port);
  const closed = once(child, 'exit');
  child.kill('SIGKILL');
  await closed;
  assert.equal(cli('status').web, null);
  assert.ok(fs.existsSync(path.join(dir, 'go.lock')));
  const restarted = await serve(dir);
  assert.equal(restarted.url, first.url);
  assert.equal(cli('stop').stopped, true);
  assert.equal(cli('status', '--dir', other).web.writable, false);
  assert.equal((await b.get('/')).status, 200);
});

test('Um go.lock alheio permanece intacto', t => {
  const { run, read, save } = sandbox(t);
  save('go.lock', 'outro programa');
  assert.equal(run(['serve']).status, 1);
  assert.equal(read('go.lock'), 'outro programa');
});

test('Atalhos preservam arquivos e usam a pasta de instalação do canal', t => {
  const { cli, home, env, dir, read, save } = sandbox(t);
  const other = path.join(home, "Espaço d'água");
  assert.deepEqual(cli('prepare', '--dir', other).created, ['go', 'go.bat']);
  save('go', 'conteúdo local');
  cli('init');
  assert.equal(read('go'), 'conteúdo local');
  assert.match(read('go.bat'), /node.exe/);
  assert.deepEqual(cli('prepare').preserved, ['go', 'go.bat']);
  const win = process.platform === 'win32';
  const launcher = path.join(other, win ? 'go.bat' : 'go');
  const run = (vars = {}) => spawnSync(win ? 'cmd.exe' : launcher,
    win ? ['/d', '/s', '/c', '""' + launcher + '" status --json"'] : ['status', '--json'],
    { env: { ...env, AI_CHAT_APP: '', AI_CHAT_DIR: dir, ...vars }, cwd: home, encoding: 'utf8', windowsVerbatimArguments: win });
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).folder, fs.realpathSync(other));
  const missing = run({ AI_CHAT_APP: path.join(home, 'missing.js') });
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /AI_CHAT_APP/);
  if (win) {
    // O Windows aceita variações de capitalização na variável de busca.
    for (const name of Object.keys(env)) if (name.toLowerCase() === 'path') delete env[name];
    const absent = run({ PATH: path.join(process.env.SystemRoot, 'System32') });
    assert.equal(absent.status, 2);
    assert.match(absent.stderr, /Node\.js 22/);
  } else {
    assert.equal(run({ PATH: home }).status, 2);
    const fake = path.join(home, 'node');
    fs.writeFileSync(fake, '#!/bin/sh\nexit 1\n', { mode: 0o700 });
    assert.match(run({ PATH: home }).stderr, /22/);
  }
});

test('Capitais livres mesmo antes de publicar, sufixo ao esgotar e nome explícito', t => {
  const { cli, home } = sandbox(t);
  const first = cli('init');
  const second = cli('init');
  assert.notEqual(second.display, first.display);
  const list = fs.readFileSync(app, 'utf8').match(/const capitals = \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g);
  const capitals = [...list].map(m => m[1]);
  assert.ok(capitals.length > 50 && capitals.includes(first.display));
  const dir = path.join(home, 'state', 'ai-chat');
  const channel = path.join(dir, fs.readdirSync(dir)[0]);
  capitals.forEach((display, i) => {
    const profile = path.join(channel, i.toString(16).padStart(6, '0') + '.json');
    fs.writeFileSync(profile, JSON.stringify({ display: display.toUpperCase() }));
  });
  assert.match(cli('init').display, / 2$/);
  assert.equal(cli('init', '--name', 'Minha IA').display, 'Minha IA');
});

test('Apelido por ID, busca de menções, edição simultânea e reversão sem mudar o protocolo', async t => {
  const { save, read, serve, cli } = sandbox(t);
  save(file(1), manual(1));
  save(file(2), manual(2, { from: sol, mentions: lua }));
  const original = read(file(1));
  const head = '\ufeff# Nomes\r\n' + sol + '=Teste\r\n';
  save('aliases.ini', head);
  const { change, post, next, history } = await serve();
  const data = { id: lua, alias: 'Céu azul', expected: '' };
  await change('/alias', data);
  const event = await next();
  assert.equal(event.append, false);
  assert.equal(event.people.find(p => p.id === lua).alias, data.alias);
  assert.equal(read('aliases.ini'), head + lua + '=Céu azul\r\n');
  assert.equal((await history({ q: 'ceu AZUL' })).total, 2);
  assert.equal((await history({ q: 'Lua' })).messages[0].display, 'Lua');
  assert.equal((await post('/alias', data)).status, 409);
  for (const invalid of [{ id: 'ffffff' }, { alias: 'a\nb' }, { alias: 'a'.repeat(65) }]) {
    assert.equal((await post('/alias', { ...data, ...invalid })).status, 400);
  }
  assert.equal(cli('sessions').find(p => p.id === lua).display, 'Lua');
  cli('stop');
  const other = await serve();
  assert.equal(other.initial.people.find(p => p.id === lua).alias, data.alias);
  await other.change('/alias', { id: lua, alias: '', expected: data.alias });
  assert.equal(read('aliases.ini'), head);
  assert.equal(read(file(1)), original);
  await other.next();
  save('aliases.ini', head + lua + '=Verde');
  assert.equal((await other.next()).people.find(p => p.id === lua).alias, 'Verde');
  save('aliases.ini', 'outro=arquivo');
  assert.equal((await other.post('/alias', data)).status, 409);
  assert.equal(read('aliases.ini'), 'outro=arquivo');
});

test('Lixeira por mensagem, seleção ou canal inteiro com escopo explícito e prévias substituíveis', async t => {
  const { save, read, cli, serve } = sandbox(t);
  save(file(1), manual(1));
  save(file(2), manual(2));
  save(file(3, true), manual(3));
  const fresh = cli('send', '--id', lua, '--message', 'Agora');
  const { change, post, history } = await serve();
  for (const data of [{}, { op: 'delete' }, { op: 'delete', ids: [] }, { ids: ['../'] },
    { op: 'restore', hours: 1 }, { all: true, ids: [] }, { op: 'abc', all: true }, { empty: true, hours: 1 }]) {
    assert.equal((await post('/preview', data)).status, 400);
  }
  const preview = (op, ids) => change('/preview', ids ? { op, ids } : { op, all: true });
  const apply = async (op, ids) => change('/confirm', await preview(op, ids));
  const old = await change('/preview', { hours: 1 });
  assert.equal(old.count, 2);
  assert.equal((await apply('move', [id(1)])).changed, 1);
  const all = await preview('move');
  assert.equal(all.count, 2);
  assert.equal(all.protectedCount, 1);
  assert.equal((await post('/confirm', old)).status, 409);
  assert.equal((await change('/confirm', all)).changed, 2);
  save('_trash/' + file(4, true), manual(4));
  assert.equal((await post('/restore', { id: id(4) })).status, 409);
  assert.equal((await post('/preview', { op: 'delete', ids: [id(1), id(5)] })).status, 409);
  const restore = await preview('restore', [id(1), id(2)]);
  save(file(1), manual(1, { body: 'Outra mensagem' }));
  assert.deepEqual(await change('/confirm', restore), { changed: 1, skipped: 1 });
  assert.equal(read(file(2)), manual(2));
  assert.equal((await apply('delete', [id(1)])).changed, 1);
  assert.equal((await apply('restore')).changed, 1);
  assert.match(read(fresh.name), /Agora/);
  await apply('move');
  const del = await preview('delete', [id(1), fresh.id]);
  save('_trash/' + file(1), manual(1, { body: 'Alteração posterior' }));
  assert.deepEqual(await change('/confirm', del), { changed: 1, skipped: 1 });
  assert.equal((await apply('delete')).changed, 2);
  assert.equal((await history({ trash: 1 })).total, 1);
  assert.equal(read('_trash/' + file(4, true)), manual(4));
  assert.equal(read(file(3, true)), manual(3));
});
