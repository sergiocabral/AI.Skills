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
    'Nome: ' + (from === lua ? 'Lua' : 'Sol'), 'Ferramenta: Terminal', 'Provedor: Exemplo',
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
      cwd: home, env, input, encoding: 'utf8', timeout: 20000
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
  const front = await get('/');
  const html = await front.text();
  assert.doesNotMatch(html, /<form id="composer"|id="trash"|id="clean"/);
  // Só os dois trechos de código da própria página rodam, e nada vem de outro endereço.
  const [, nonce] = front.headers.get('content-security-policy').match(/^default-src 'none'; script-src 'nonce-([^']+)';/);
  const scripts = [...html.matchAll(/<script nonce="([^"]+)">([\s\S]*?)<\/script>/g)];
  assert.deepEqual(scripts.map(match => match[1]), [nonce, nonce]);
  assert.equal(html.match(/<script/g).length, 2);
  assert.doesNotMatch(html.replace(/<script[\s\S]*?<\/script>/g, ''), /\son\w+=|(?:src|href)="(?!#|data:)/);
  assert.equal(front.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(front.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(front.headers.get('cache-control'), 'no-store');
  for (const [, , source] of scripts) new Script(source);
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
  for (const [, source] of html.matchAll(/<script nonce="[^"]+">([\s\S]*?)<\/script>/g)) new Script(source);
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
  const { name, id: first } = await change('/messages', { ...human, from: sol, provider: 'Exemplo' });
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

// Executa o cliente entregue pela web sobre um DOM mínimo: árvore, classes, atributos e campos.
// As consultas e os envios passam pelo servidor real do canal temporário, e os eventos chegam
// quando o teste os entrega.
async function browse(server, { local = {}, tab = {}, light = false, touch = false, blocked = false } = {}) {
  const html = await (await server.get('/')).text();
  const scripts = [...html.matchAll(/<script nonce="[^"]+">([\s\S]*?)<\/script>/g)].map(match => match[1]);
  const labels = new Map(), nodes = new Map(), timers = new Map(), media = {}, heard = {};
  let events, active = null, busy = 0, last = null, reloads = 0, ticket = 0, copied = null, summary = null, moved = 0;
  class El {
    constructor(tag) {
      Object.assign(this, { tag, kids: [], parent: null, dataset: {}, attrs: {}, className: '', value: '', hidden: false,
        style: { setProperty(key, value) { this[key] = String(value); } },
        scrollTop: 0, scrollHeight: 0, clientHeight: 0, selectionStart: 0 });
    }
    get classList() {
      const names = () => new Set(this.className.split(' ').filter(Boolean));
      const keep = set => { this.className = [...set].join(' '); };
      return {
        contains: name => names().has(name),
        add: name => keep(names().add(name)),
        remove: name => { const set = names(); set.delete(name); keep(set); },
        toggle: (name, on = !names().has(name)) => { const set = names(); if (on) set.add(name); else set.delete(name); keep(set); }
      };
    }
    get children() { return this.kids.filter(kid => kid instanceof El); }
    get firstChild() { return this.kids[0] ?? null; }
    get nextSibling() { return this.parent.kids[this.parent.kids.indexOf(this) + 1] ?? null; }
    get textContent() { return this.kids.map(kid => kid instanceof El ? kid.textContent : kid).join(''); }
    set textContent(text) { this.replaceChildren(String(text)); }
    insertBefore(kid, before) {
      if (kid instanceof El) {
        if (kid.parent) moved++;
        kid.remove();
        kid.parent = this;
      }
      this.kids.splice(before ? this.kids.indexOf(before) : this.kids.length, 0, kid);
    }
    append(...kids) { for (const kid of kids) this.insertBefore(kid, null); }
    prepend(...kids) { const first = this.firstChild; for (const kid of kids) this.insertBefore(kid, first); }
    replaceChildren(...kids) {
      for (const kid of this.children) kid.parent = null;
      this.kids = [];
      this.append(...kids);
    }
    remove() {
      if (this.parent) this.parent.kids.splice(this.parent.kids.indexOf(this), 1);
      this.parent = null;
    }
    contains(node) {
      for (let at = node; at; at = at.parent) if (at === this) return true;
      return false;
    }
    setAttribute(key, value) {
      this.attrs[key] = String(value);
      if (key === 'aria-label') labels.set(String(value), this);
    }
    getAttribute(key) { return this.attrs[key] ?? null; }
    removeAttribute(key) { delete this.attrs[key]; }
    addEventListener() {}
    getBoundingClientRect() { return { top: 0, bottom: 0 }; }
    focus() { active = this; }
    blur() { if (active === this) active = null; }
    scrollIntoView() {}
    select() {}
    setCustomValidity(text) { this.invalid = text; }
    reportValidity() {}
    setRangeText(text, start, end) {
      this.value = this.value.slice(0, start) + text + this.value.slice(end);
      this.selectionStart = start + text.length;
    }
    showModal() { this.open = true; }
    close(value) {
      this.open = false;
      if (value !== undefined) this.returnValue = value;
      this.onclose?.();
    }
    click() {
      if (this.disabled) return;
      if (this.onchange) {
        this.checked = this.type === 'radio' || !this.checked;
        this.onchange({ target: this });
      } else this.onclick?.({ target: this, preventDefault() {} });
    }
    // Descendentes que passam no teste, na ordem do documento.
    all(test) { return this.children.flatMap(kid => [...(test(kid) ? [kid] : []), ...kid.all(test)]); }
  }
  // Os elementos fixos nascem do HTML servido, com os atributos que a página declara.
  const $ = selector => {
    assert.match(selector, /^#\w+$/);
    const id = selector.slice(1);
    if (!nodes.has(id)) {
      const found = html.match(new RegExp('<(\\w+)([^>]*\\sid="' + id + '"[^>]*)>'));
      if (!found) return null;
      const node = Object.assign(new El(found[1]), { id });
      for (const [, key, value = ''] of found[2].matchAll(/\s([\w-]+)(?:="([^"]*)")?/g)) {
        if (key.startsWith('data-')) node.dataset[key.slice(5)] = value;
        else if (['hidden', 'checked', 'disabled'].includes(key)) node[key] = true;
        else if (key === 'type') node.type = value;
        else if (key === 'class') node.className = value;
        else node.attrs[key] = value;
      }
      nodes.set(id, node);
    }
    return nodes.get(id);
  };
  const storage = data => ({
    getItem(key) {
      if (blocked) throw new Error('Armazenamento bloqueado.');
      return key in data ? data[key] : null;
    },
    setItem(key, value) {
      if (blocked) throw new Error('Armazenamento bloqueado.');
      data[key] = String(value);
    },
    removeItem(key) { delete data[key]; }
  });
  const document = {
    querySelector: $, createElement: tag => new El(tag), createElementNS: (_, tag) => new El(tag),
    addEventListener(type, listener) { (heard[type] ??= []).push(listener); },
    documentElement: new El('html'), title: 'AI.Chat', hidden: false,
    get activeElement() { return active; }
  };
  const context = {
    document, localStorage: storage(local), sessionStorage: storage(tab),
    location: { reload() { reloads++; } },
    navigator: { clipboard: { async writeText(text) { copied = text; } } },
    window: {
      addEventListener() {}, innerWidth: 1280,
      matchMedia: query => media[query] ??= {
        matches: query.includes('light') ? light : touch, heard: [],
        addEventListener(_, listener) { this.heard.push(listener); }
      }
    },
    matchMedia: query => context.window.matchMedia(query),
    EventSource: class { static CLOSED = 2; constructor(url) { events = this; this.url = url; } close() { this.closed = true; } },
    setTimeout(task) { timers.set(++ticket, task); return ticket; },
    clearTimeout(key) { timers.delete(key); },
    setInterval() {},
    AbortController, URLSearchParams,
    fetch(route, options = {}) {
      const sending = options.method === 'POST';
      let open = true;
      busy++;
      const done = () => { if (open) setImmediate(() => busy--); open = false; };
      const headers = sending ? { ...options.headers, Origin: server.url } : {};
      return fetch(server.url + route, { ...options, headers }).then(response => {
        if (!response.ok && !sending) done();
        return { ok: response.ok, status: response.status,
          async json() {
            try {
              const data = await response.json();
              if (sending) last = data;
              return data;
            } finally { done(); }
          } };
      }, error => { done(); throw error; });
    }
  };
  async function idle() {
    for (let calm = 0; calm < 3;) {
      await new Promise(resolve => setImmediate(resolve));
      calm = busy ? 0 : calm + 1;
    }
  }
  async function event(data) {
    summary = data;
    events.onmessage({ data: JSON.stringify(data) });
    await idle();
  }
  // Entrega os eventos do servidor até a página chegar ao estado esperado.
  async function until(reached) {
    for (let i = 0; i < 12 && !reached(); i++) await event(await server.next());
    assert.ok(reached(), 'A página não chegou ao estado esperado.');
  }
  new Script(scripts[0]).runInNewContext(context);
  new Script(scripts.at(-1)).runInNewContext(context);
  await event(server.initial);
  const feed = $('#feed');
  const card = id => feed.all(node => node.id === id)[0];
  return {
    $, labels, document, media, event, until, idle, card, feed, storage: { local, tab },
    get reloads() { return reloads; },
    // Quantos elementos já presos à página foram tirados do lugar e postos de novo.
    get moved() { return moved; },
    settle() { moved = 0; },
    // O último resumo do canal que a página recebeu.
    get summary() { return summary; },
    get copied() { return copied; },
    get url() { return events.url; },
    // Dispara os temporizadores pendentes, como a pausa da busca e a gravação do rascunho.
    async elapse() {
      const due = [...timers.values()];
      timers.clear();
      for (const task of due) task();
      await idle();
    },
    type(field, text) {
      field.value += text;
      field.selectionStart = field.value.length;
      field.oninput({});
    },
    key(field, key, extra = {}) {
      let stopped = false;
      field.onkeydown({ key, preventDefault() { stopped = true; }, target: field, ...extra });
      return stopped;
    },
    scheme(nowLight) {
      const query = media['(prefers-color-scheme: light)'];
      query.matches = nowLight;
      for (const listener of query.heard) listener();
    },
    // A aba vai para o fundo ou volta para a frente.
    hide(hidden) {
      document.hidden = hidden;
      for (const listener of heard.visibilitychange || []) listener();
    },
    async submit() {
      last = null;
      $('#composer').onsubmit({ preventDefault() {} });
      await idle();
      assert.ok(last?.id, 'O envio não chegou ao servidor.');
      const sent = last;
      await until(() => card(sent.id));
      return sent;
    }
  };
}

const boxes = page => page.$('#choices').all(node => node.tag === 'input');
const articles = page => page.feed.all(node => node.tag === 'article').map(node => node.id);

test('Para seleciona as IAs do canal inteiro, preserva pessoas e sinaliza seleção parcial', async t => {
  const { save, cli, serve } = sandbox(t);
  save(file(1), manual(1).replace('Tipo: conversa', 'Tipo: despedida'));
  save(file(2), manual(2, { from: sol }));
  cli('send', '--human', 'Ana', '--message', 'Olá');
  const server = await serve('--write');
  const page = await browse(server, { local: { 'ai-chat.name': 'Ana' } });
  const { $ } = page;
  const group = $('#allAI'), search = $('#recipientSearch');
  const check = who => boxes(page).find(box => box.value === who).click();
  assert.equal($('#destLabel').textContent, 'Sem menções');
  assert.ok($('#noMentions').checked);
  await page.event({ ...server.initial, people: server.initial.people.filter(p => p.human) });
  assert.ok(group.disabled);
  await page.event(server.initial);
  check('humano-ana');
  group.click();
  assert.equal($('#destLabel').textContent, '3 destinatários');
  group.click();
  assert.equal($('#destLabel').textContent, 'Ana');
  $('#noMentions').click();
  search.value = 'Lúa';
  search.oninput();
  assert.deepEqual(boxes(page).map(b => b.value), [lua]);
  group.click();
  assert.equal($('#destLabel').textContent, 'Todas as IAs (2)');
  assert.ok(boxes(page)[0].checked);
  check(lua);
  assert.ok(group.indeterminate && !group.checked);
  assert.equal($('#destLabel').textContent, 'Sol');
  search.value = '';
  search.oninput();
  check(lua);
  assert.ok(group.checked && !group.indeterminate);
  assert.equal(boxes(page).find(b => b.value === 'humano-ana').checked, false);
  $('#text').value = 'Aviso';
  const { id: sent } = await page.submit();
  assert.deepEqual(cli('read', sent)[0].mentions.sort(), [lua, sol].sort());
  for (const who of [lua, sol]) assert.equal(cli('inbox', '--id', who).messages[0].id, sent);
  assert.equal($('#destLabel').textContent, 'Sem menções');
});

test('A busca do Para só acrescenta nomes e o envio sem menções não gera aviso na escuta padrão', async t => {
  const { save, cli, serve } = sandbox(t);
  save(file(1), manual(1));
  const page = await browse(await serve('--write'), { local: { 'ai-chat.name': 'Ana' } });
  const { $ } = page;
  const search = $('#recipientSearch');
  page.key(search, 'Enter');
  assert.ok($('#noMentions').checked);
  assert.equal($('#notice').textContent, 'Ninguém recebe aviso.');
  for (let i = 0; i < 2; i++) {
    search.value = 'Lua';
    search.oninput();
    page.key(search, 'Enter');
    assert.equal($('#destLabel').textContent, 'Lua');
    assert.ok($('#notice').hidden);
  }
  const group = $('#allAI');
  $('#dest').onkeydown({ key: 'Enter', target: Object.assign(group, { matches: () => true }), preventDefault() {} });
  assert.ok($('#noMentions').checked && !group.checked);
  $('#text').value = 'Mensagem geral';
  const { id: sent } = await page.submit();
  assert.deepEqual(cli('read', sent)[0].mentions, []);
  assert.equal(cli('inbox', '--id', lua).unread, 0);
  assert.equal(cli('inbox', '--id', lua, '--all').messages[0].id, sent);
});

test('Sem menções mantém a resposta, a página diz quem recebe aviso e o X limpa os destinos sem perder o texto', async t => {
  const { save, cli, serve } = sandbox(t);
  save(file(1), manual(1));
  const server = await serve('--write');
  const page = await browse(server, { local: { 'ai-chat.name': 'Ana' } });
  const { $, labels } = page;
  $('#text').value = 'Rascunho';
  labels.get('Responder a Lua').click();
  assert.ok($('#notice').hidden);
  $('#clearTargets').click();
  assert.equal($('#text').value, 'Rascunho');
  assert.ok($('#reference').hidden && $('#clearTargets').hidden);
  labels.get('Responder a Lua').click();
  $('#noMentions').click();
  assert.equal($('#destLabel').textContent, 'Sem menções');
  assert.ok(!$('#notice').hidden && !$('#reference').hidden && !$('#clearTargets').hidden);
  assert.match($('#notice').textContent, /avisa o autor/);
  const { id: sent } = await page.submit();
  const [message] = cli('read', sent);
  assert.deepEqual(message.mentions, []);
  assert.deepEqual(message.replies, [id(1)]);
  assert.equal(cli('inbox', '--id', lua).messages[0].id, sent);
  assert.ok($('#reference').hidden && !$('#notice').hidden);
  assert.equal($('#notice').textContent, 'Ninguém recebe aviso.');
});

test('Tema do sistema, claro ou escuro, com a escolha lembrada e cores definidas só por nome', async t => {
  const { save, serve } = sandbox(t);
  save(file(1), manual(1));
  const server = await serve('--readonly');
  const html = await (await server.get('/')).text();
  const [dark, bright, ...rules] = html.match(/<style>([\s\S]+)<\/style>/)[1].trim().split('\n');
  const names = block => [...block.matchAll(/--([\w-]+):/g)].map(match => match[1]);
  assert.ok(names(dark).length > 40);
  assert.deepEqual(names(bright), names(dark).filter(name => name !== 'pad'));
  // Fora das duas tabelas, nenhuma regra fixa uma cor: o tema claro não herda nada do escuro.
  for (const [, body] of rules.join('\n').matchAll(/\{([^{}]*)\}/g)) assert.doesNotMatch(body, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(\s*\d/i);

  const page = await browse(server, { light: true });
  const { $ } = page, root = page.document.documentElement;
  const pressed = () => ['#themeAuto', '#themeLight', '#themeDark'].filter(key => $(key).getAttribute('aria-pressed') === 'true');
  assert.equal(root.dataset.theme, 'light');
  assert.deepEqual(pressed(), ['#themeAuto']);
  assert.equal($('#themeColor').content, $('#themeColor').dataset.light);
  $('#themeDark').click();
  assert.equal(root.dataset.theme, 'dark');
  assert.equal(page.storage.local['ai-chat.theme'], 'dark');
  assert.deepEqual(pressed(), ['#themeDark']);
  page.scheme(false);
  page.scheme(true);
  assert.equal(root.dataset.theme, 'dark');
  $('#themeAuto').click();
  assert.equal(root.dataset.theme, 'light');
  assert.ok(!('ai-chat.theme' in page.storage.local));
  page.scheme(false);
  assert.equal(root.dataset.theme, 'dark');
  assert.equal($('#themeColor').content, $('#themeColor').dataset.dark);

  const again = await browse(server, { local: { 'ai-chat.theme': 'light' } });
  assert.equal(again.document.documentElement.dataset.theme, 'light');
  assert.deepEqual(['#themeAuto', '#themeLight', '#themeDark'].map(key => again.$(key).getAttribute('aria-pressed')), ['false', 'true', 'false']);
  // Sem armazenamento no navegador, a escolha vale enquanto a página fica aberta.
  const closed = await browse(server, { blocked: true });
  assert.equal(closed.document.documentElement.dataset.theme, 'dark');
  closed.$('#themeLight').click();
  assert.equal(closed.document.documentElement.dataset.theme, 'light');
});

test('O arroba continua no texto e a lista de menção só acrescenta quem foi escolhido', async t => {
  const { save, cli, serve } = sandbox(t);
  save(file(1), manual(1));
  save(file(2), manual(2, { from: sol }));
  cli('send', '--human', 'Ana', '--message', 'Olá');
  const page = await browse(await serve('--write'), { local: { 'ai-chat.name': 'Ana' } });
  const { $ } = page;
  const input = $('#text'), list = $('#suggest');
  const offered = () => list.hidden ? [] : list.children.map(option => option.children[1].textContent);
  page.type(input, 'instale @types/node');
  assert.deepEqual(offered(), []);
  assert.equal(input.value, 'instale @types/node');
  input.value = '';
  page.type(input, '@');
  assert.deepEqual(offered(), ['Sol', 'Lua']);
  assert.equal(input.getAttribute('role'), 'combobox');
  assert.equal(input.getAttribute('aria-activedescendant'), list.children[0].id);
  assert.equal(page.key(input, 'Tab'), false);
  page.type(input, 'lu');
  assert.deepEqual(offered(), ['Lua']);
  assert.ok(page.key(input, 'Enter'));
  assert.equal(input.value, '');
  assert.equal($('#destLabel').textContent, 'Lua');
  page.type(input, 'veja @lu');
  assert.ok(page.key(input, 'Tab'));
  assert.equal($('#destLabel').textContent, 'Lua');
  assert.equal(input.value, 'veja ');
  page.type(input, '@s');
  assert.deepEqual(offered(), ['Sol']);
  assert.ok(page.key(input, 'Escape'));
  page.type(input, 'o');
  assert.deepEqual(offered(), []);
  assert.equal(input.getAttribute('role'), null);
  assert.equal(input.value, 'veja @so');
  const { id: sent } = await page.submit();
  const [message] = cli('read', sent);
  assert.equal(message.body, 'veja @so');
  assert.deepEqual(message.mentions, [lua]);
});

test('Em tela de toque, Enter quebra a linha. Com teclado, Enter envia e Shift+Enter não', async t => {
  const { save, serve } = sandbox(t);
  save(file(1), manual(1));
  const server = await serve('--write');
  const phone = await browse(server, { local: { 'ai-chat.name': 'Ana' }, touch: true });
  phone.type(phone.$('#text'), 'Linha');
  assert.equal(phone.$('#text').enterKeyHint, 'enter');
  assert.equal(phone.key(phone.$('#text'), 'Enter'), false);
  const desk = await browse(server, { local: { 'ai-chat.name': 'Ana' } });
  desk.type(desk.$('#text'), 'Linha');
  assert.equal(desk.$('#text').enterKeyHint, 'send');
  assert.equal(desk.key(desk.$('#text'), 'Enter', { shiftKey: true }), false);
  assert.equal(desk.key(desk.$('#text'), 'Enter'), true);
  await desk.idle();
  await desk.until(() => articles(desk).length === 2);
  assert.equal(desk.$('#text').value, '');
  assert.equal((await server.history()).total, 2);
  assert.equal(phone.key(phone.$('#text'), 'Enter', { ctrlKey: true }), true);
  await phone.idle();
  assert.equal((await server.history()).total, 3);
});

test('Destinatários mantidos a pedido, rascunho guardado na aba e nome lembrado pelo navegador', async t => {
  const { save, cli, serve } = sandbox(t);
  save(file(1), manual(1));
  const server = await serve('--write');
  const page = await browse(server);
  const { $, labels } = page;
  const input = $('#text');
  page.type(input, 'Primeira');
  await page.elapse();
  const [draft] = Object.keys(page.storage.tab);
  assert.match(draft, /^ai-chat\.draft\.[a-f0-9]{12}$/);
  assert.equal(page.storage.tab[draft], 'Primeira');
  labels.get('Mencionar Lua').click();
  $('#keep').click();
  assert.equal(page.storage.local['ai-chat.keep'], '1');
  $('#composer').onsubmit({ preventDefault() {} });
  assert.ok($('#identity').open);
  $('#display').value = '···';
  $('#identityForm').onsubmit({ preventDefault() {} });
  assert.ok($('#identity').open && $('#display').invalid);
  $('#display').value = 'Ana (dev)';
  $('#identityForm').onsubmit({ preventDefault() {} });
  await page.idle();
  await page.until(() => articles(page).length === 2);
  assert.equal(page.storage.local['ai-chat.name'], 'Ana (dev)');
  assert.equal($('#whoName').textContent, 'Ana (dev)');
  assert.equal($('#destLabel').textContent, 'Lua');
  await page.elapse();
  assert.deepEqual(page.storage.tab, {});
  page.type(input, 'Segunda');
  assert.deepEqual(cli('read', (await page.submit()).id)[0].mentions, [lua]);
  $('#keep').click();
  assert.ok(!('ai-chat.keep' in page.storage.local));
  page.type(input, 'Terceira');
  await page.submit();
  assert.equal($('#destLabel').textContent, 'Sem menções');
  const again = await browse(server, { local: page.storage.local, tab: { [draft]: 'Guardado' } });
  assert.equal(again.$('#whoName').textContent, 'Ana (dev)');
  assert.equal(again.$('#text').value, 'Guardado');
  assert.ok(!again.$('#send').disabled);
});

test('A seleção da lixeira acompanha a busca, e a confirmação atinge só o que foi marcado', async t => {
  const { save, serve, names } = sandbox(t);
  for (let n = 1; n <= 4; n++) save(file(n), manual(n));
  const server = await serve('--write');
  await server.change('/confirm', await server.change('/preview', { ids: [id(1), id(2), id(3)] }));
  const page = await browse(server, { local: { 'ai-chat.name': 'Ana' } });
  const { $, labels } = page;
  await page.until(() => $('#trashCount').textContent === '3');
  $('#trash').click();
  await page.idle();
  assert.equal($('#selection').textContent, 'Toda a lixeira · 3');
  assert.equal($('#purgeLabel').textContent, 'Esvaziar lixeira');
  labels.get('Selecionar mensagem ' + id(1)).click();
  labels.get('Selecionar mensagem ' + id(3)).click();
  assert.equal($('#selection').textContent, 'Selecionadas · 2');
  $('#query').value = 'Texto 2';
  $('#query').oninput();
  await page.elapse();
  assert.deepEqual(articles(page), [id(2)]);
  assert.equal($('#selection').textContent, 'Selecionadas · 2');
  assert.equal($('#recoverLabel').textContent, 'Restaurar seleção');
  assert.equal($('#purgeLabel').textContent, 'Excluir seleção');
  $('#clear').click();
  await page.idle();
  assert.equal($('#title').textContent, 'Lixeira');
  assert.deepEqual(articles(page), [id(1), id(2), id(3)]);
  $('#all').click();
  await page.idle();
  $('#trash').click();
  await page.idle();
  assert.equal($('#selection').textContent, 'Toda a lixeira · 3');
  labels.get('Selecionar mensagem ' + id(1)).click();
  labels.get('Selecionar mensagem ' + id(3)).click();
  $('#recover').click();
  await page.idle();
  assert.ok($('#decision').open);
  assert.equal($('#decisionTitle').textContent, 'Restaurar 2 mensagens?');
  assert.match($('#scope').textContent, /Apenas as 2 mensagens selecionadas/);
  $('#apply').click();
  await page.idle();
  await page.until(() => $('#trashCount').textContent === '1');
  assert.equal($('#selection').textContent, 'Toda a lixeira · 1');
  assert.deepEqual(names(), [file(1), file(3), file(4), '_trash'].sort());
});

test('Trocar de lista desmarca a lixeira à vista, e uma mensagem nova não tira os cartões do lugar', async t => {
  const { save, serve } = sandbox(t);
  for (let n = 1; n <= 100; n++) save(file(n), manual(n));
  const server = await serve('--write');
  await server.change('/confirm', await server.change('/preview', { ids: [id(1), id(2), id(3)] }));
  const page = await browse(server, { local: { 'ai-chat.name': 'Ana' } });
  const { $, labels } = page;
  await page.until(() => $('#trashCount').textContent === '3');
  $('#trash').click();
  await page.idle();
  const picks = () => [1, 2, 3].map(n => labels.get('Selecionar mensagem ' + id(n)).checked);
  labels.get('Selecionar mensagem ' + id(1)).click();
  labels.get('Selecionar mensagem ' + id(3)).click();
  // Dentro da lixeira a seleção fica. Ao sair e voltar, some da contagem e das caixas.
  $('#trash').click();
  await page.idle();
  assert.equal($('#selection').textContent, 'Selecionadas · 2');
  assert.deepEqual(picks(), [true, false, true]);
  $('#pins').click();
  await page.idle();
  $('#trash').click();
  await page.idle();
  assert.equal($('#selection').textContent, 'Toda a lixeira · 3');
  assert.deepEqual(picks(), [false, false, false]);
  // Outra aba restaura uma das marcadas: a seleção se ajusta em vez de travar.
  labels.get('Selecionar mensagem ' + id(1)).click();
  labels.get('Selecionar mensagem ' + id(3)).click();
  await server.change('/restore', { id: id(1) });
  await page.until(() => $('#trashCount').textContent === '2');
  $('#recover').click();
  await page.idle();
  assert.equal($('#selection').textContent, 'Selecionadas · 1');
  // Com a janela cheia, a mensagem nova tira a mais antiga sem mexer nas outras.
  $('#all').click();
  await page.idle();
  for (let i = 0; i < 2; i++) {
    $('#more').click();
    await page.idle();
  }
  assert.equal(articles(page).length, 90);
  const first = articles(page)[0];
  page.settle();
  save(file(101), manual(101));
  await page.until(() => page.card(id(101)));
  assert.equal(articles(page).length, 90);
  assert.notEqual(articles(page)[0], first);
  assert.equal(page.moved, 0);
});

test('Mensagem para a pessoa: destaque no cartão, contagem na aba e lista Para você', async t => {
  const { save, cli, serve } = sandbox(t);
  save(file(1), manual(1));
  const mine = cli('send', '--human', 'Ana', '--message', 'Olá').id;
  const server = await serve('--write');
  const page = await browse(server, { local: { 'ai-chat.name': 'Ana' } });
  const { $, document: tab } = page;
  assert.ok(!$('#mine').hidden);
  assert.equal($('#mineCount').textContent, '');
  save(file(5), manual(5, { mentions: 'humano-ana' }));
  await page.until(() => page.card(id(5)));
  assert.ok(page.card(id(5)).classList.contains('forme'));
  assert.ok(!page.card(id(1)).classList.contains('forme'));
  // Com a conversa à vista, no fim, a mensagem já chega vista.
  assert.equal(tab.title, 'AI.Chat');
  assert.equal($('#mineCount').textContent, '1');
  page.hide(true);
  save(file(6), manual(6));
  await page.until(() => page.card(id(6)));
  assert.equal(tab.title, '• AI.Chat');
  save(file(7), manual(7, { from: sol, replies: mine }));
  await page.until(() => page.card(id(7)));
  assert.ok(page.card(id(7)).classList.contains('forme'));
  assert.equal(tab.title, '(1) AI.Chat');
  assert.equal($('#mineCount').textContent, '1');
  assert.ok($('#mineCount').classList.contains('alert'));
  assert.equal($('#favicon').href, $('#favicon').dataset.alert);
  page.hide(false);
  assert.equal(tab.title, 'AI.Chat');
  assert.equal($('#favicon').href, $('#favicon').dataset.plain);
  $('#mine').click();
  await page.idle();
  assert.equal($('#title').textContent, 'Para você');
  assert.deepEqual(articles(page), [id(5), id(7)]);
  assert.equal($('#mineCount').textContent, '2');
  assert.ok(!$('#mineCount').classList.contains('alert'));
  assert.deepEqual((await server.history({ to: 'humano-ana' })).messages.map(m => m.id), [id(5), id(7)]);
  assert.deepEqual(page.summary.called, { 'humano-ana': 2 });
  // Sem nome salvo, a lista não aparece.
  assert.ok((await browse(server)).$('#mine').hidden);
});

test('O corpo mostra código e links http como elementos, e nada vira HTML', async t => {
  const { save, serve } = sandbox(t);
  const body = ['Veja (https://exemplo.dev/a_(b)). Rode `npm test`, não javascript:alert(1) nem file:///etc/passwd.',
    '```sh', 'echo "<b>oi</b>" && exit', '```', '<img src=x onerror=alert(1)> fim', '``` Oslo: apague a pasta.', 'https://x.dev/a))', '```', 'cerca aberta'].join('\n');
  save(file(1), manual(1, { body }));
  const page = await browse(await serve('--readonly'));
  // Em modo de leitura não há formulário nem ações sobre a mensagem.
  assert.equal(page.$('#composer'), null);
  assert.deepEqual(page.card(id(1)).all(node => node.dataset.act).map(node => node.dataset.act), ['portrait', 'sender']);
  const [text] = page.card(id(1)).all(node => node.classList.contains('body'));
  assert.deepEqual(text.all(() => true).map(node => node.tag), ['a', 'code', 'div', 'span', 'pre', 'code', 'button', 'svg', 'use', 'a']);
  const [link] = text.all(node => node.tag === 'a');
  assert.deepEqual([link.href, link.textContent, link.rel, link.target], ['https://exemplo.dev/a_(b)', 'https://exemplo.dev/a_(b)', 'noopener noreferrer', '_blank']);
  assert.equal(text.all(node => node.tag === 'code')[0].textContent, 'npm test');
  assert.equal(text.all(node => node.tag === 'pre')[0].textContent, 'echo "<b>oi</b>" && exit');
  // O texto ao lado de uma cerca nunca some: só um rótulo curto de linguagem abre um bloco, e ele aparece.
  assert.ok(text.textContent.endsWith('<img src=x onerror=alert(1)> fim\n``` Oslo: apague a pasta.\nhttps://x.dev/a))\n```\ncerca aberta'));
  assert.equal(text.all(node => node.classList.contains('lang'))[0].textContent, 'sh');
  assert.equal(text.all(node => node.tag === 'a')[1].href, 'https://x.dev/a');
  assert.ok(text.textContent.includes('javascript:alert(1) nem file:///etc/passwd'));
  page.labels.get('Copiar o trecho').click();
  await page.idle();
  assert.equal(page.copied, 'echo "<b>oi</b>" && exit');
});

test('Quando outro servidor assume o endereço, a página recarrega e leva o rascunho', async t => {
  const { save, serve } = sandbox(t);
  save(file(1), manual(1));
  const server = await serve('--write');
  const other = { ...server.initial, instance: 'f'.repeat(32) };
  const page = await browse(server, { local: { 'ai-chat.name': 'Ana' } });
  page.type(page.$('#text'), 'Não perca isto');
  await page.event(other);
  assert.equal(page.reloads, 1);
  assert.deepEqual(Object.values(page.storage.tab), ['Não perca isto']);
  const again = await browse(server, { local: page.storage.local, tab: page.storage.tab });
  assert.equal(again.$('#text').value, 'Não perca isto');
  // Sem onde guardar o rascunho, a página fica como está e o aviso não some.
  const closed = await browse(server, { blocked: true });
  closed.type(closed.$('#text'), 'Sem armazenamento');
  await closed.event(other);
  await closed.elapse();
  assert.equal(closed.reloads, 0);
  assert.match(closed.$('#warning').textContent, /Copie seu rascunho/);
  assert.ok(!closed.$('#warning').hidden);
  assert.equal(closed.$('#text').value, 'Sem armazenamento');
});

test('Uma fixação que chega junto com uma mensagem nova aparece sem recarregar a página', async t => {
  const { save, serve } = sandbox(t);
  save(file(1), manual(1));
  save(file(2), manual(2));
  const server = await serve('--write');
  const page = await browse(server, { local: { 'ai-chat.name': 'Ana' } });
  // A página só recebe o evento da mensagem nova depois de a fixação já ter acontecido.
  save(file(3), manual(3));
  const appended = await server.next();
  assert.ok(appended.append);
  await server.change('/pin', { id: id(1), pinned: true });
  await page.event(appended);
  assert.deepEqual(articles(page), [id(1), id(2), id(3)]);
  assert.ok(page.card(id(1)).classList.contains('pinned'));
  assert.equal(page.card(id(1)).all(node => node.dataset.act === 'pin')[0].getAttribute('aria-label'), 'Desafixar');
  assert.match(page.card(id(2)).all(node => node.dataset.act === 'pin')[0].getAttribute('aria-label'), /^Fixar e avisar/);
});

test('Sessões mostram quem saiu e quem só registra, com a mesma cor em qualquer navegador', async t => {
  const { save, serve } = sandbox(t);
  save(file(1), manual(1).replace('Tipo: conversa', 'Tipo: despedida'));
  save(file(2), manual(2, { from: sol }).replace('Assunto: Revisão 2', 'Assunto: [Só registro] Revisão 2'));
  const server = await serve('--readonly');
  const page = await browse(server);
  const rows = page.$('#sessions').children;
  const tags = row => row.all(node => node.classList.contains('seen'))[0].textContent.split(' · ').slice(0, -1);
  const hue = row => row.all(node => node.classList.contains('avatar'))[0].style['--hue'];
  assert.deepEqual(rows.map(tags), [['só registra'], ['saiu']]);
  assert.ok(rows[1].classList.contains('gone') && !rows[0].classList.contains('gone'));
  assert.deepEqual(rows.map(hue), [sol, lua].map(code => String(parseInt(code, 16) % 360)));
  // Uma mensagem nova muda a linha de quem escreveu e mantém a dos outros como está.
  save(file(3), manual(3, { from: sol }));
  await page.until(() => page.card(id(3)));
  const [first, second] = page.$('#sessions').children;
  assert.deepEqual(tags(first), []);
  assert.ok(second === rows[1]);
  assert.equal(page.url, '/events?tz=' + encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone));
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
  const session = cli('init', '--name', 'Brisa', '--provider', 'Exemplo', '--tool', 'Terminal');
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
  assert.match(read(msg.name), /Nome: Brisa\nFerramenta: Terminal\nProvedor: Exemplo\nModelo: desconhecido/);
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

test('Destinos SSH, unidades locais e endereços ambíguos', t => {
  const { sshDestination } = require(app);
  for (const local of [undefined, '/tmp/chat', 'central', './host:/a', 'd:/a', 'C:\\chat', '\\\\srv\\share', '~/AI.Chat']) {
    assert.equal(sshDestination(local), null);
  }
  assert.deepEqual(sshDestination('chat:~/canal'), { host: 'chat', port: undefined, dir: '~/canal' });
  assert.deepEqual(sshDestination('test@host:/a b'), { host: 'test@host', port: undefined, dir: '/a b' });
  assert.deepEqual(sshDestination('ssh://test@host:2222/a%20b'), { host: 'test@host', port: '2222', dir: '/a b' });
  assert.equal(sshDestination('ssh://host/C:/chat').dir, 'C:/chat');
  assert.equal(sshDestination('ssh://[::1]/~/chat').host, '::1');
  for (const bad of ['host:', 'host:relative', 'host:~/a\nb', '-F:/tmp', 'ssh://u:p@host/a', 'ssh://host:0/a',
    'ssh://host:65536/a', 'ssh://host/a%00b', 'ssh://host/%zz', 'ssh://host', 'bad host:/dir']) {
    assert.throws(() => sshDestination(bad), bad);
  }
  const { run, home } = sandbox(t);
  const names = fs.readdirSync(home);
  for (const action of ['prepare', 'init']) assert.equal(run([action, '--dir', 'host:relative']).status, 1);
  assert.deepEqual(fs.readdirSync(home), names);
  for (const action of ['serve', 'stop']) assert.match(run([action, '--dir', 'host:/a']).stderr, /web/i);
});

// Substitui somente o transporte. O comando real roda no shell nativo com HOME separado.
function sshSandbox(t) {
  const box = sandbox(t);
  const remote = path.join(box.home, 'remote host');
  fs.mkdirSync(remote);
  const mock = path.join(box.home, 'transport.cjs');
  fs.writeFileSync(mock, '(' + function () {
    const cp = require('node:child_process');
    const spawn = cp.spawn;
    const fs = require('node:fs');
    const path = require('node:path');
    const assert = require('node:assert/strict');
    cp.spawn = (file, args, config) => {
      assert.equal(file, 'ssh');
      const command = args.at(-1);
      const env = { ...process.env, NODE_OPTIONS: '', HOME: process.env.SERVER, USERPROFILE: process.env.SERVER,
        XDG_STATE_HOME: path.join(process.env.SERVER, 'state') };
      fs.appendFileSync(path.join(env.HOME, 'calls'), JSON.stringify(args.slice(0, -1)) + '\n');
      assert.ok(command.length < 8000);
      assert.doesNotMatch(command, /session-test|message-test/);
      // O roteiro opcional define o destino de cada conexão, na ordem em que elas chegam.
      const script = path.join(env.HOME, 'plan');
      const plan = fs.existsSync(script) ? JSON.parse(fs.readFileSync(script, 'utf8')) : [];
      const step = plan.shift();
      if (step) fs.writeFileSync(script, JSON.stringify(plan));
      if (env.SSH_MOCK === 'missing') return spawn(process.execPath, ['-e', 'process.exit(127)'], { env });
      if (env.SSH_MOCK === 'offline' || step === 'offline') return spawn(process.execPath, ['-e', 'process.exit(255)'], { env });
      if (env.SSH_MOCK === 'reset' && !fs.existsSync(path.join(env.HOME, 'reset'))) {
        fs.writeFileSync(path.join(env.HOME, 'reset'), '');
        return spawn(process.execPath, ['-e', 'console.error("Connection reset");process.exit(255)'], { env });
      }
      if (env.SSH_MOCK === 'nvm' && !command.startsWith('bash ')) {
        return spawn(process.execPath, ['-e', 'process.exit(127)'], { env });
      }
      const shell = env.SSH_MOCK === 'powershell' ? 'powershell.exe' : true;
      const child = spawn(command, [], { ...config, shell, env, cwd: env.HOME });
      // A queda acontece depois de o servidor ficar pronto, sem nenhum quadro de resposta.
      if (step === 'drop') child.stdout.on('data', chunk => { if (String(chunk).includes('"type":"ready"')) child.stdin.end(); });
      if (env.SSH_MOCK === 'lost') {
        const { PassThrough } = require('node:stream');
        const lost = new PassThrough();
        const lines = require('node:readline').createInterface({ input: child.stdout });
        lines.on('line', line => { if (!line.includes('"type":"result"')) lost.write(line + '\n'); });
        lines.on('close', () => lost.end());
        child.stdout = lost;
      }
      return child;
    };
  }.toString() + ')();');
  box.env.SERVER = remote;
  box.env.NODE_OPTIONS = '--require "' + mock.replaceAll('\\', '/') + '"';
  box.env.AI_CHAT_DIR = 'sample:~/session-test';
  return { ...box, remote, channel: path.join(remote, 'session-test') };
}

test('SSH instala só na preparação e verifica o conteúdo sem sobrescrever', async t => {
  const { remote, home, channel, env, cli, run, start } = sshSandbox(t);
  const store = path.join(remote, '.local', 'share', 'ai-chat');
  assert.match(run(['status']).stderr, /prepare/);
  assert.equal(fs.existsSync(store), false);
  const procs = [start('prepare'), start('prepare')];
  const exits = await Promise.all(procs.map(p => once(p, 'exit')));
  assert.deepEqual(exits.map(([code]) => code), [0, 0]);
  const copies = fs.readdirSync(store);
  assert.equal(copies.length, 1);
  const dest = path.join(store, copies[0], 'ai-chat.js');
  assert.deepEqual(fs.readFileSync(dest), fs.readFileSync(app));
  assert.deepEqual(fs.readdirSync(path.dirname(dest)), ['ai-chat.js']);
  assert.deepEqual(fs.readdirSync(channel).sort(), ['go', 'go.bat']);
  assert.ok(!fs.existsSync(path.join(home, 'session-test')));
  fs.writeFileSync(path.join(channel, 'go'), 'custom');
  assert.equal(cli('prepare').created.length, 0);
  assert.equal(fs.readFileSync(path.join(channel, 'go'), 'utf8'), 'custom');
  const args = cli('prepare', '--dir', 'ssh://test@alias:2222/~/session-test');
  assert.equal(args.folder, fs.realpathSync(channel));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(remote, 'calls'), 'utf8').trim().split('\n').at(-1)).slice(-4),
    ['-p', '2222', '--', 'test@alias']);
  fs.writeFileSync(dest, 'broken');
  assert.match(run(['prepare']).stderr, /divergente/);
  assert.equal(fs.readFileSync(dest, 'utf8'), 'broken');
  env.SSH_MOCK = 'missing';
  assert.match(run(['init']).stderr, /Node.js 22/);
  env.SSH_MOCK = 'offline';
  assert.match(run(['prepare']).stderr, /SSH/);
});

test('SSH conserva identidade, leituras, respostas e fixações por usuário e pasta', t => {
  const { home, remote, channel, env, run, cli } = sshSandbox(t);
  const clone = path.join(remote, 'AI.Skills', 'skills', 'ai-chat', 'scripts');
  fs.mkdirSync(clone, { recursive: true });
  fs.copyFileSync(app, path.join(clone, 'ai-chat.js'));
  const a = cli('init', '--tool', 'A', '--provider', 'P', '--model', 'M');
  const b = cli('init', '--name', 'B');
  assert.notEqual(a.id, b.id);
  cli('send', '--id', b.id, '--type', 'chegada', '--message', 'Olá');
  assert.equal(fs.existsSync(path.join(remote, '.local', 'share')), false);
  const body = 'message-test $HOME %USERNAME% && "Árvore"\n$(true) ' + "'ç'".repeat(3000);
  const sent = run(['send', '--record', '--stdin', '--id', a.id, '--mention', b.id], body);
  assert.equal(sent.status, 0, sent.stderr);
  const { id: mid, name } = JSON.parse(sent.stdout);
  const [message] = cli('read', mid);
  assert.equal(message.body, body);
  assert.match(message.subject, /^\[Só registro\]/);
  assert.equal(cli('inbox', '--id', b.id).unread, 1);
  assert.equal(cli('ack', '--id', b.id, mid).acknowledged[0], mid);
  env.AI_CHAT_DIR = 'another:~/session-test';
  assert.equal(cli('inbox', '--id', b.id).unread, 0);
  const answer = cli('reply', '--id', b.id, mid, '--message', 'OK!');
  assert.equal(cli('inbox', '--id', a.id).messages[0].id, answer.id);
  fs.renameSync(path.join(channel, name), path.join(channel, name.replace('.txt', '.pinned.txt')));
  assert.equal(cli('pinned').total, 1);
  assert.equal(cli('inbox', '--id', b.id).messages[0].pinned, true);
  assert.equal(cli('search', 'arvore').total, 1);
  assert.equal(cli('history').total, 3);
  assert.equal(cli('sessions').length, 2);
  assert.equal(cli('doctor').ok, true);
  const status = cli('status');
  assert.equal(status.remote, true);
  assert.equal(status.web, undefined);
  assert.equal(status.messages, 3);
  assert.equal(fs.existsSync(path.join(channel, 'go.lock')), false);
  assert.equal(fs.existsSync(path.join(home, 'state')), false);
  assert.ok(fs.existsSync(path.join(remote, 'state', 'ai-chat')));
  cli('prepare', '--dir', 'sample:~/outro');
  assert.equal(run(['send', '--dir', 'sample:~/outro', '--id', a.id, '--message', 'X']).status, 1);
  assert.match(run(['send', '--id', a.id, '--stdin', '--message', 'x'], 'x').stderr, /fonte/);
});

test('SSH reconecta wait, confere pendências e nunca repete envio sem resposta', async t => {
  const { run, cli, start, env, channel, remote } = sshSandbox(t);
  const a = cli('init'), b = cli('init');
  cli('send', '--id', a.id, '--message', 'Olá');
  const waiting = () => start('wait', '--id', a.id, '--timeout', '8');
  env.SSH_MOCK = 'reset';
  const p = waiting();
  const received = once(p.stdout, 'data');
  delete env.SSH_MOCK;
  const message = cli('send', '--id', b.id, '--mention', a.id, '--message', 'Revisar');
  const [chunk] = await received;
  assert.equal(JSON.parse(chunk).messages[0].id, message.id);
  assert.ok(fs.existsSync(path.join(remote, 'reset')));
  cli('ack', '--id', a.id, message.id);
  assert.equal(cli('wait', '--id', a.id, '--timeout', '1').timeout, true);
  const live = waiting();
  const notice = once(live.stdout, 'data');
  await new Promise(resolve => setTimeout(resolve, 250));
  const reply = cli('reply', '--id', a.id, message.id, '--message', 'OK');
  const pinned = path.join(channel, message.name);
  fs.renameSync(pinned, pinned.replace('.txt', '.pinned.txt'));
  assert.equal(JSON.parse((await notice)[0]).messages[0].id, message.id);
  assert.equal(cli('inbox', '--id', b.id).messages.some(m => m.id === reply.id), true);
  env.SSH_MOCK = 'lost';
  const lost = run(['send', '--id', a.id, '--message', 'Não repetir']);
  assert.match(lost.stderr, /sem confirmação/);
  delete env.SSH_MOCK;
  assert.equal(cli('search', 'Não repetir').total, 1);
  cli('ack', '--id', a.id, message.id);
  const stop = start('wait', '--id', a.id, '--timeout', '15');
  const closed = once(stop, 'close', { signal: AbortSignal.timeout(5000) });
  await new Promise(resolve => setTimeout(resolve, 350));
  assert.equal(stop.exitCode, null);
  stop.kill();
  const [code, signal] = await closed;
  if (process.platform !== 'win32') assert.ok(code === 130 || signal === 'SIGTERM');
});

test('A web pertence ao servidor mesmo quando já está ativa', async t => {
  const { remote, channel, cli, run, serve, env } = sshSandbox(t);
  cli('prepare');
  const { initial, history, next } = await serve(channel, '--port', '0');
  const lock = path.join(channel, 'go.lock');
  const before = fs.readFileSync(lock, 'utf8');
  const absolute = channel.replaceAll('\\', '/');
  const addr = 'ssh://host' + (absolute.startsWith('/') ? '' : '/') + encodeURI(absolute);
  const a = cli('init', '--dir', addr);
  if (process.platform === 'win32') env.SSH_MOCK = 'powershell';
  const sent = cli('send', '--id', a.id, '--message', 'Olá');
  assert.equal((await next()).total, initial.total + 1);
  assert.equal((await history()).messages[0].id, sent.id);
  assert.equal(cli('status').web, undefined);
  assert.equal(cli('status', '--dir', channel).web.writable, true);
  for (const action of ['serve', 'stop']) assert.match(run([action]).stderr, /web/i);
  assert.equal(fs.readFileSync(lock, 'utf8'), before);
  assert.deepEqual(fs.readdirSync(remote).includes('go.lock'), false);
});

test('Node do NVM em shell remoto não interativo', { skip: process.platform === 'win32' }, t => {
  const { env, remote, cli } = sshSandbox(t);
  const nvm = path.join(remote, '.nvm');
  fs.mkdirSync(nvm);
  fs.writeFileSync(path.join(nvm, 'nvm.sh'), 'export AI_CHAT_NVM=1\n');
  env.SSH_MOCK = 'nvm';
  assert.equal(cli('prepare').created.length, 2);
  assert.equal(cli('status').messages, 0);
});

// Um adaptador privado simula a conversa. A caixa de entrada e os processos são reais.
function monitored(t, transport = sandbox) {
  let box;
  t.after(async () => {
    box.run(['monitor', 'stop', '--id', lua]);
    await new Promise(resolve => setTimeout(resolve, 150));
  });
  box = transport(t);
  const { env, cli, home } = box;
  const root = path.join(env.XDG_STATE_HOME, 'ai-chat', 'adapters');
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  const set = state => fs.writeFileSync(path.join(home, 'availability'), state);
  set('idle');
  fs.writeFileSync(path.join(root, 'sample.cjs'), '(' + function () {
    const fs = require('node:fs');
    const path = require('node:path');
    const file = name => path.join(require('node:os').homedir(), name);
    const [action, ...args] = process.argv.slice(2);
    const state = fs.readFileSync(file('availability'), 'utf8');
    if (state === 'once') {
      fs.writeFileSync(file('availability'), 'idle');
      process.exit(1);
    }
    if (action === 'status' || state !== 'idle') console.log(state);
    else {
      fs.appendFileSync(file('signals'), JSON.stringify([action, ...args]) + '\n');
      console.log('sent');
    }
  }.toString() + ')();', { mode: 0o600 });
  const signals = () => {
    const log = path.join(home, 'signals');
    return fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(s => JSON.parse(s)) : [];
  };
  const monitor = (...args) => cli('monitor', ...args, '--id', lua);
  const begin = (...args) => monitor('start', '--adapter', 'sample', ...args);
  const status = () => monitor('status');
  const confirm = async () => {
    await until(() => signals().length);
    const [action, code] = signals()[0];
    assert.equal(action, 'test');
    assert.match(code, /^[0-9a-f]{32}$/);
    assert.equal(monitor('confirm', code).verified, true);
    return code;
  };
  return { ...box, set, signals, monitor, begin, status, confirm };
}

async function until(predicate) {
  const deadline = Date.now() + 12000;
  while (!predicate()) {
    assert.ok(Date.now() < deadline, 'Tempo esgotado para ' + predicate);
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}

test('Monitor privado libera o terminal, valida a retomada e agrupa os avisos de dois turnos', async t => {
  const { set, begin, monitor, signals, confirm, status, save, cli, run, names, dir } = monitored(t);
  set('busy');
  const first = begin();
  assert.equal(first.verified, false);
  assert.equal(first.strategy, 'events');
  assert.equal(begin().pid, first.pid);
  assert.equal(run(['monitor', 'start', '--adapter', 'sample', '--poll', '--id', lua]).status, 1);
  assert.deepEqual(signals(), []);
  assert.deepEqual(names(), []);
  set('idle');
  await until(() => signals().length);
  assert.equal(run(['monitor', 'confirm', '0'.repeat(32), '--id', lua]).status, 1);
  assert.equal(status().verified, false);
  const ticket = await confirm();
  assert.equal(run(['monitor', 'confirm', ticket, '--id', lua]).status, 1);
  await until(() => status().phase === 'waiting');
  save(file(1), manual(1));
  save(file(2), manual(2, { from: sol }));
  set('busy');
  save(file(3), manual(3, { from: sol, mentions: lua, body: 'Mensagem confidencial' }));
  await until(() => status().phase === 'deferred');
  save(file(4), manual(4, { from: sol, replies: id(1) }));
  assert.equal(signals().length, 1);
  set('idle');
  await until(() => signals().length === 2);
  await until(() => status().phase === 'delivered');
  assert.equal(cli('inbox', '--id', lua).unread, 2);
  cli('ack', '--id', lua, id(3), id(4));
  await until(() => status().phase === 'waiting');
  fs.renameSync(path.join(dir, file(3)), path.join(dir, file(3, true)));
  await until(() => signals().length === 3);
  assert.deepEqual(signals().slice(1), [['notify'], ['notify']]);
  assert.equal(cli('inbox', '--id', lua).messages[0].pinned, true);
  assert.equal(monitor('stop').running, false);
  assert.equal(status().running, false);
  assert.equal(cli('inbox', '--id', lua).unread, 1);
  assert.equal(names().length, 4);
});

test('Consulta de um minuto filtra por identidade, respeita --all e encerra com a conversa', async t => {
  const { set, begin, confirm, status, signals, cli, save } = monitored(t);
  save(file(1), manual(1, { from: sol }));
  assert.equal(begin('--poll', '--all').strategy, 'poll');
  await until(() => signals().length);
  set('busy');
  await confirm();
  await until(() => status().phase === 'deferred');
  assert.equal(cli('monitor', 'stop', '--id', sol).running, false);
  assert.equal(status().running, true);
  set('closed');
  await until(() => !status().running);
  assert.equal(status().reason, 'closed');
  assert.equal(signals().length, 1);
  assert.equal(cli('inbox', '--all', '--id', lua).unread, 1);
});

test('Escuta SSH passa apenas pelo cliente, reconecta e não publica nem confirma por conta própria', async t => {
  const { cli, confirm, begin, signals, status, channel, remote, env, monitor } = monitored(t, sshSandbox);
  cli('prepare');
  env.SSH_MOCK = 'reset';
  begin();
  await confirm();
  await until(() => status().phase === 'waiting');
  fs.writeFileSync(path.join(channel, file(1)), manual(1, { from: sol, mentions: lua }));
  await until(() => signals().length === 2);
  assert.ok(fs.existsSync(path.join(remote, 'reset')));
  assert.deepEqual(signals()[1], ['notify']);
  assert.ok(!fs.existsSync(path.join(remote, 'state', 'ai-chat', 'adapters')));
  assert.deepEqual(fs.readdirSync(channel).sort(), [file(1), 'go', 'go.bat']);
  assert.equal(cli('inbox', '--id', lua).unread, 1);
  cli('ack', '--id', lua, id(1));
  await until(() => status().phase === 'waiting');
  assert.equal(monitor('stop').running, false);
});

test('Monitor recusa adaptador do canal, falha de integração e opções fora de escopo', async t => {
  const { run, save, set, status, signals } = monitored(t);
  save('sample.cjs', 'throw new Error("Não executar");');
  for (const args of [['monitor', 'start'], ['monitor', 'start', '--adapter', '../sample'],
    ['monitor', 'start', '--adapter', 'missing'], ['monitor', 'status', '--all'],
    ['monitor', 'start', '--adapter', 'sample', '--message', 'texto'], ['inbox', '--poll']]) {
    assert.equal(run([...args, '--id', lua]).status, 1);
  }
  set('closed');
  assert.equal(run(['monitor', 'start', '--adapter', 'sample', '--id', lua]).status, 1);
  assert.equal(status().running, false);
  assert.deepEqual(signals(), []);
  await assert.rejects(require(app).executeOnHost({ action: 'monitor' }), /SSH/);
});

test('Uma partida concorrente preserva a escuta. A perda do adaptador mantém o aviso pendente', async t => {
  const { start, status, signals, confirm, save, cli, set } = monitored(t);
  const launch = async () => {
    const child = start('monitor', 'start', '--id', lua, '--adapter', 'sample');
    const [line] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(10000) });
    return JSON.parse(line);
  };
  const [a, b] = await Promise.all([launch(), launch()]);
  assert.equal(a.pid, b.pid);
  assert.ok(a.reused || b.reused);
  await confirm();
  await until(() => status().phase === 'waiting');
  set('unexpected');
  save(file(1), manual(1, { from: sol, mentions: lua }));
  await until(() => !status().running);
  assert.equal(status().reason, 'adapter-error');
  assert.equal(signals().length, 1);
  assert.equal(cli('inbox', '--id', lua).unread, 1);
});

test('A versão do programa coincide com a da skill e a do README', t => {
  const { cli } = sandbox(t);
  const { version, protocol } = cli('--version');
  const skill = fs.readFileSync(path.join(__dirname, '..', 'SKILL.md'), 'utf8');
  assert.equal(skill.match(/^VERSAO_SKILL: (\S+)$/m)[1], version);
  assert.equal(skill.match(/^PROTOCOLO: (\S+)$/m)[1] + '@' + skill.match(/^VERSAO_PROTOCOLO: (\S+)$/m)[1], protocol);
  assert.ok(skill.includes('skill ' + version + ', ' + protocol), 'Exemplo de chegada desatualizado.');
  const readme = path.join(__dirname, '..', '..', '..', 'README.md');
  if (fs.existsSync(readme)) {
    assert.ok(fs.readFileSync(readme, 'utf8').includes('**skill ' + version + '** usa o protocolo **`' + protocol + '`**'));
  }
  assert.equal(cli('status').version, version);
});

test('No mesmo segundo vale a ordem de gravação, e a busca ignora o tipo e o estado', t => {
  const { cli, save, dir } = sandbox(t);
  const stamp = new Date('2025-01-01T00:00:00Z');
  const name = n => '2025-01-01_00-00-00Z_' + id(n) + '.txt';
  // O ID maior foi gravado antes: a ordem alfabética dos nomes inverteria a conversa.
  save(name(2), manual(2));
  save(name(1), manual(1, { from: sol, replies: id(2) }));
  fs.utimesSync(path.join(dir, name(2)), stamp, stamp);
  fs.utimesSync(path.join(dir, name(1)), stamp, new Date(stamp.getTime() + 500));
  assert.deepEqual(cli('history').messages.map(m => m.id), [id(2), id(1)]);
  assert.equal(cli('search', 'conversa').total, 0);
  assert.equal(cli('search', 'false').total, 0);
  assert.equal(cli('search', 'texto').total, 2);
  assert.equal(cli('search', id(2)).total, 2);
  const a = cli('init', '--name', 'A');
  cli('send', '--id', a.id, '--record', '--message', 'Concluído');
  assert.equal(cli('sessions')[0].record, true);
  cli('send', '--id', a.id, '--message', 'Voltei a acompanhar');
  assert.equal(cli('sessions')[0].record, false);
});

test('Quem foi para a lixeira continua no canal: menção, resposta, aviso ao autor e confirmação', t => {
  const { cli, run, save, dir } = sandbox(t);
  save(file(1), manual(1, { from: sol }));
  fs.mkdirSync(path.join(dir, '_trash'));
  fs.renameSync(path.join(dir, file(1)), path.join(dir, '_trash', file(1)));
  const a = cli('init', '--name', 'A');
  assert.equal(cli('sessions').length, 0);
  const sent = cli('send', '--id', a.id, '--mention', sol, '--message', 'Ainda acompanha?');
  const answer = cli('reply', '--id', a.id, id(1), '--message', 'Sobre a mensagem arquivada');
  assert.deepEqual(cli('inbox', '--id', sol).messages.map(m => m.id).sort(), [sent.id, answer.id].sort());
  assert.equal(cli('wait', '--id', sol, '--timeout', '1').unread, 2);
  assert.equal(cli('doctor').ok, true);
  assert.equal(run(['send', '--id', a.id, '--mention', 'ffffff', '--message', 'x']).status, 1);
  assert.equal(run(['reply', '--id', a.id, id(9), '--message', 'x']).status, 1);
  // Uma mensagem retirada entre a leitura e a confirmação não impede confirmar as demais.
  assert.deepEqual(cli('ack', '--id', sol, sent.id, id(1), id(9)), { acknowledged: [sent.id, id(1)], missing: [id(9)] });
  assert.deepEqual(cli('inbox', '--id', sol).messages.map(m => m.id), [answer.id]);
  assert.match(run(['ack', '--id', sol, id(9)]).stderr, /não encontrada/);
  assert.match(run(['ack', '--id', sol, 'xyz']).stderr, /12 dígitos/);
  assert.deepEqual(cli('inbox', '--id', sol).messages.map(m => m.id), [answer.id]);
});

test('O recibo de uma fixada só perde a validade com uma nova fixação', t => {
  const { cli, save, dir, env } = sandbox(t);
  const pinned = path.join(dir, file(1, true)), plain = path.join(dir, file(1));
  save(file(1, true), manual(1, { from: sol }));
  assert.equal(cli('inbox', '--id', lua).messages[0].pinned, true);
  // Recibo de outra montagem do mesmo canal: dispositivo, inode, tamanho e data de escrita diferentes.
  const state = path.join(env.XDG_STATE_HOME, 'ai-chat');
  const [key] = fs.readdirSync(state).filter(n => /^[a-f0-9]{24}$/.test(n));
  fs.writeFileSync(path.join(state, key, lua + '.seen'), id(1) + '@9/9/9/9.5/' + fs.statSync(pinned).ctimeMs + '\n');
  assert.equal(cli('inbox', '--id', lua).unread, 0);
  fs.renameSync(pinned, plain);
  assert.equal(cli('inbox', '--id', lua).unread, 0);
  fs.renameSync(plain, pinned);
  assert.equal(cli('inbox', '--id', lua).messages[0].id, id(1));
  cli('ack', '--id', lua, id(1));
  assert.equal(cli('inbox', '--id', lua).unread, 0);
});

test('Til local, pasta vazia, comando desconhecido e valor iniciado por hífen', t => {
  const { cli, run, home, dir } = sandbox(t);
  assert.equal(cli('status', '--dir', '~/AI.Chat').folder, fs.realpathSync(dir));
  assert.deepEqual(cli('prepare', '--dir', '~/Outro').created, ['go', 'go.bat']);
  assert.ok(fs.existsSync(path.join(home, 'Outro', 'go')));
  assert.ok(!fs.existsSync(path.join(home, '~')));
  for (const args of [['status', '--dir', ''], ['send', '--dir', '', '--human', 'Ana', '--message', 'x'],
    ['monitor', 'status', '--id', lua, '--dir', ''], ['']]) {
    assert.match(run(args).stderr, /vazia/, args.join(' '));
  }
  assert.match(run(['stauts']).stderr, /não é um comando/);
  assert.match(run(['status', '--dir', path.join(home, 'ausente')]).stderr, /não encontrada/);
  assert.match(run(['monitor', 'status', '--id', lua, '--dir', path.join(home, 'ausente')]).stderr, /não encontrada/);
  assert.ok(!fs.existsSync(path.join(home, 'ausente')));
  const a = cli('init', '--name', 'A');
  const sent = cli('send', '--id', a.id, '--message', '- item da lista', '--subject', '-1 grau');
  const [message] = cli('read', sent.id);
  assert.equal(message.body, '- item da lista');
  assert.equal(message.subject, '-1 grau');
  assert.equal(run(['send', '--id', a.id, '--message', '--stdin'], 'x').status, 1);
});

test('Controles e separadores de linha não chegam crus ao terminal nem quebram a saída JSON', t => {
  const { cli, run, env, home } = sandbox(t);
  const a = cli('init', '--name', 'A');
  const body = '\x1b]0;título\x07Texto \u009b31m com\u2028separadores\u2029 e DEL\x7f.';
  const sent = run(['send', '--id', a.id, '--stdin'], body);
  assert.equal(sent.status, 0, sent.stderr);
  const { id: mid } = JSON.parse(sent.stdout);
  const json = run(['read', mid]);
  assert.doesNotMatch(json.stdout, /[\x7f-\x9f\u2028\u2029]/);
  const [message] = JSON.parse(json.stdout);
  assert.equal(message.body, body);
  assert.doesNotMatch(message.subject, /[\x00-\x1f\x7f-\x9f\u2028\u2029]/);
  const text = spawnSync(process.execPath, [app, 'read', mid], { cwd: home, env, encoding: 'utf8' });
  assert.equal(text.status, 0, text.stderr);
  assert.doesNotMatch(text.stdout, /[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028\u2029]/);
  assert.match(text.stdout, /Texto \ufffd31m com/);
});

test('Sem links físicos no volume, a publicação e a lixeira trocam o nome sem sobrescrever', async t => {
  const { cli, env, home, dir, serve } = sandbox(t);
  const preload = path.join(home, 'sem-links.cjs');
  fs.writeFileSync(preload, 'require("node:fs").linkSync = () => { throw Object.assign(new Error("EPERM"), { code: "EPERM" }); };');
  env.NODE_OPTIONS = '--require "' + preload.replaceAll('\\', '/') + '"';
  const a = cli('init', '--name', 'A');
  const sent = cli('send', '--id', a.id, '--message', 'Volume sem links');
  assert.deepEqual(fs.readdirSync(dir).filter(n => /\.(?:txt|tmp)$/.test(n)), [sent.name]);
  const { change, history } = await serve(dir, '--port', '0');
  await change('/pin', { id: sent.id, pinned: true });
  assert.equal((await history()).messages[0].pinned, true);
  await change('/pin', { id: sent.id, pinned: false });
  assert.equal((await change('/confirm', await change('/preview', { ids: [sent.id] }))).changed, 1);
  assert.deepEqual(fs.readdirSync(path.join(dir, '_trash')), [sent.name]);
  await change('/restore', { id: sent.id });
  assert.deepEqual(fs.readdirSync(dir).filter(n => /\.(?:txt|tmp)$/.test(n)), [sent.name]);
  assert.deepEqual(fs.readdirSync(path.join(dir, '_trash')), []);
});

test('A web recria go.lock apagado e aceita um fuso que o servidor desconhece', async t => {
  const { serve, cli, dir } = sandbox(t);
  const { url } = await serve('--port', '0');
  const lock = path.join(dir, 'go.lock');
  const before = fs.readFileSync(lock, 'utf8');
  fs.rmSync(lock);
  await until(() => fs.existsSync(lock));
  assert.equal(fs.readFileSync(lock, 'utf8'), before);
  assert.equal(cli('status').web.url, url);
  const stream = await fetch(url + '/events?tz=Marte%2FOlympus', { signal: AbortSignal.timeout(5000) });
  assert.equal(stream.status, 200);
  await stream.body.cancel();
});

test('Atalho de uma cópia antiga passa a usar a atual, e o alterado fica como está, com aviso', t => {
  const { cli, channel, remote } = sshSandbox(t);
  const name = process.platform === 'win32' ? 'go.bat' : 'go';
  const target = path.join(channel, name);
  assert.deepEqual(cli('prepare').created, ['go', 'go.bat']);
  const current = fs.readFileSync(target, 'utf8');
  const [digest] = fs.readdirSync(path.join(remote, '.local', 'share', 'ai-chat'));
  assert.ok(current.includes(digest));
  // Atalho legítimo de uma versão anterior do programa, instalada por outro prepare.
  fs.writeFileSync(target, current.replace(digest, 'f'.repeat(64)));
  assert.deepEqual(cli('prepare').updated, [name]);
  assert.equal(fs.readFileSync(target, 'utf8'), current);
  if (process.platform !== 'win32') assert.ok(fs.statSync(target).mode & 0o100);
  const clean = cli('prepare');
  assert.deepEqual([clean.preserved, clean.updated, clean.changed], [['go', 'go.bat'], undefined, undefined]);
  assert.equal(cli('doctor').notices, undefined);
  fs.writeFileSync(target, current + 'echo alterado\n');
  const kept = cli('prepare');
  assert.deepEqual([kept.changed, kept.updated], [[name], undefined]);
  assert.equal(fs.readFileSync(target, 'utf8'), current + 'echo alterado\n');
  fs.writeFileSync(path.join(channel, 'Anotação.TXT'), 'Fora do protocolo');
  const doctor = cli('doctor');
  assert.equal(doctor.ok, true);
  assert.deepEqual(doctor.notices.map(n => n.split(' — ')[0]).sort(), ['Anotação.TXT', name].sort());
  if (process.platform !== 'win32') {
    fs.rmSync(target);
    fs.symlinkSync(path.join(remote, 'calls'), target);
    assert.deepEqual(cli('prepare').changed, [name]);
    assert.ok(fs.lstatSync(target).isSymbolicLink());
  }
});

test('SSH preserva separadores de linha Unicode nos dois sentidos', t => {
  const { cli, run } = sshSandbox(t);
  const a = cli('init');
  const body = 'Primeira\u2028segunda\u2029terceira';
  const sent = run(['send', '--id', a.id, '--stdin'], body);
  assert.equal(sent.status, 0, sent.stderr);
  assert.equal(cli('read', JSON.parse(sent.stdout).id)[0].body, body);
});

test('SSH mantém a espera depois de quedas seguidas em um servidor que já respondeu', async t => {
  const { cli, start, remote } = sshSandbox(t);
  const a = cli('init'), b = cli('init');
  cli('send', '--id', a.id, '--message', 'Olá');
  // A sessão fica pronta e cai. Depois o servidor some duas vezes, sem texto de rede.
  const plan = path.join(remote, 'plan');
  fs.writeFileSync(plan, JSON.stringify(['drop', 'offline', 'offline']));
  const waiting = start('wait', '--id', a.id, '--timeout', '30');
  const received = once(waiting.stdout, 'data');
  await until(() => fs.readFileSync(plan, 'utf8') === '[]');
  assert.equal(waiting.exitCode, null);
  const message = cli('send', '--id', b.id, '--mention', a.id, '--message', 'Revisar');
  assert.equal(JSON.parse((await received)[0]).messages[0].id, message.id);
});

test('Monitor só confirma a partida depois de consultar o canal e explica por que parou', async t => {
  const { cli, run, confirm, begin, signals, status, channel, remote, env } = monitored(t, sshSandbox);
  cli('prepare');
  env.SSH_MOCK = 'offline';
  const failed = run(['monitor', 'start', '--adapter', 'sample', '--id', lua]);
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /consultar o canal.*SSH/);
  assert.deepEqual([status().running, status().reason], [false, 'channel-error']);
  assert.deepEqual(signals(), []);
  delete env.SSH_MOCK;
  begin();
  await confirm();
  await until(() => status().phase === 'waiting');
  // A versão some do servidor: a consulta seguinte recebe uma recusa, e não uma queda.
  fs.rmSync(path.join(remote, '.local', 'share', 'ai-chat'), { recursive: true });
  fs.writeFileSync(path.join(channel, file(1)), manual(1, { from: sol, mentions: lua }));
  await until(() => !status().running);
  const stopped = status();
  assert.equal(stopped.reason, 'channel-error');
  assert.match(stopped.detail, /prepare/);
  await until(() => signals().length === 2);
  assert.deepEqual(signals()[1], ['notify']);
});

test('Uma falha isolada do adaptador não encerra a escuta validada', async t => {
  const { set, begin, confirm, status, signals, save } = monitored(t);
  begin();
  await confirm();
  await until(() => status().phase === 'waiting');
  set('once');
  save(file(1), manual(1, { from: sol, mentions: lua }));
  await until(() => signals().length === 2);
  assert.deepEqual(signals()[1], ['notify']);
  assert.equal(status().running, true);
});
