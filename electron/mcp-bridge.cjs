// Ponte MCP (stdio) entre o Claude (Claude Desktop, Claude Code…) e o VidCut aberto.
// O VidCut grava este ficheiro na pasta de dados com a constante CONFIG no topo (ferramentas,
// pasta de dados, como abrir a app) e o Claude corre-o com o próprio executável do VidCut em modo
// Node (ELECTRON_RUN_AS_NODE=1). Sem dependências: fala JSON-RPC por linhas no stdin/stdout e
// reencaminha cada ferramenta para o servidor local do VidCut (127.0.0.1, com token).
/* global CONFIG */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');

const log = (...a) => process.stderr.write(`[vidcut-mcp] ${a.join(' ')}\n`);
const send = (obj) => process.stdout.write(JSON.stringify(obj) + '\n');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function readInfo() {
  try { return JSON.parse(fs.readFileSync(path.join(CONFIG.dataDir, 'mcp.json'), 'utf8')); } catch { return null; }
}

function request(info, method, route, body, timeoutMs) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({
      host: '127.0.0.1', port: info.port, path: route, method,
      headers: { authorization: `Bearer ${info.token}`, 'content-type': 'application/json', ...(data ? { 'content-length': data.length } : {}) },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const txt = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode !== 200) return reject(Object.assign(new Error(txt || `HTTP ${res.statusCode}`), { http: res.statusCode }));
        try { resolve(JSON.parse(txt)); } catch (e) { reject(e); }
      });
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function alive() {
  const info = readInfo();
  if (!info) return null;
  try { const r = await request(info, 'GET', '/ping', undefined, 1500); return r && r.ok ? info : null; } catch { return null; }
}

let launching = null;
async function ensureApp() {
  const info = await alive();
  if (info) return info;
  if (!launching) {
    launching = (async () => {
      const l = CONFIG.launch;
      log('o VidCut não está aberto: a abrir…');
      const env = { ...process.env };
      delete env.ELECTRON_RUN_AS_NODE;
      try {
        const child = spawn(l.command, l.args || [], { detached: true, stdio: 'ignore', env });
        child.on('error', (e) => log('não consegui abrir o VidCut:', e.message));
        child.unref();
      } catch (e) { log('não consegui abrir o VidCut:', e.message); }
      for (let i = 0; i < 90; i++) {
        await sleep(500);
        const ok = await alive();
        if (ok) return ok;
      }
      return null;
    })().finally(() => { launching = null; });
  }
  return launching;
}

async function callTool(name, args) {
  if (!CONFIG.tools.some((t) => t.name === name)) return { content: [{ type: 'text', text: `Ferramenta desconhecida: ${name}` }], isError: true };
  const info = await ensureApp();
  if (!info) return { content: [{ type: 'text', text: 'Não consegui ligar ao VidCut. Abre o VidCut no computador e tenta outra vez.' }], isError: true };
  try {
    return await request(info, 'POST', '/call', { name, args: args || {} }, 180000);
  } catch (e) {
    if (e.http === 401) return { content: [{ type: 'text', text: 'O VidCut recusou a ligação (token). Fecha e volta a abrir o VidCut.' }], isError: true };
    return { content: [{ type: 'text', text: `Erro a falar com o VidCut: ${e.message}` }], isError: true };
  }
}

async function handle(msg) {
  const { id, method, params } = msg || {};
  const reply = (result) => { if (id !== undefined && id !== null) send({ jsonrpc: '2.0', id, result }); };
  const fail = (code, message) => { if (id !== undefined && id !== null) send({ jsonrpc: '2.0', id, error: { code, message } }); };
  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: (params && params.protocolVersion) || '2025-06-18',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'vidcut', title: 'VidCut', version: CONFIG.version },
        instructions: CONFIG.instructions,
      });
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: CONFIG.tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case 'tools/call':
      return reply(await callTool(params && params.name, params && params.arguments));
    case 'resources/list': return reply({ resources: [] });
    case 'prompts/list': return reply({ prompts: [] });
    default:
      if (typeof method === 'string' && method.startsWith('notifications/')) return undefined;
      return fail(-32601, `Método não suportado: ${method}`);
  }
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  let nl;
  while ((nl = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, nl).trim();
    buf = buf.slice(nl + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido' } }); continue; }
    for (const m of Array.isArray(msg) ? msg : [msg]) {
      handle(m).catch((e) => { log('erro:', e && e.stack || e); if (m && m.id != null) send({ jsonrpc: '2.0', id: m.id, error: { code: -32603, message: String(e && e.message || e) } }); });
    }
  }
});
process.stdin.on('end', () => process.exit(0));
