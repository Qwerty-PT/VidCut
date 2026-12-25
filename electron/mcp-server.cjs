// Servidor local para a edição automática com o Claude (MCP).
// - Servidor HTTP em 127.0.0.1 (porta aleatória) com token; a ponte stdio (vidcut-mcp.cjs) fala com ele.
// - Grava mcp.json (porta, token, pid) e a ponte na pasta de dados.
// - Liga o Claude Desktop: acrescenta o VidCut ao claude_desktop_config.json (só quando o utilizador pede).
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { TOOLS, INSTRUCTIONS } = require('./mcp-defs.cjs');

const SERVER_NAME = 'vidcut';

/** Onde o Claude Desktop guarda a configuração (não existe versão oficial para Linux) */
function claudeDesktopConfigPath() {
  const home = os.homedir();
  if (process.platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json');
  return path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), 'Claude', 'claude_desktop_config.json');
}

/**
 * @param {{ dataDir: string, version: string, exe: { command: string, args: string[] }, launch: { command: string, args: string[] },
 *           onCall: (name: string, args: object) => Promise<object>, onActivity?: () => void }} o
 */
function createMcpServer(o) {
  const token = crypto.randomBytes(24).toString('hex');
  const bridgePath = path.join(o.dataDir, 'vidcut-mcp.cjs');
  const infoPath = path.join(o.dataDir, 'mcp.json');
  let server = null;
  let port = 0;
  let lastCall = 0;
  let calls = 0;

  const toolDefs = TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));

  function writeBridge() {
    const template = fs.readFileSync(path.join(__dirname, 'mcp-bridge.cjs'), 'utf8');
    const config = { version: o.version, dataDir: o.dataDir, launch: o.launch, tools: toolDefs, instructions: INSTRUCTIONS };
    const text = `// Gerado pelo VidCut ${o.version} — não editar (é reescrito sempre que o VidCut abre).\nconst CONFIG = ${JSON.stringify(config)};\n${template}`;
    let old = null;
    try { old = fs.readFileSync(bridgePath, 'utf8'); } catch { /* novo */ }
    if (old !== text) fs.writeFileSync(bridgePath, text, 'utf8');
  }

  const readBody = (req) => new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size > 5e6) { reject(new Error('demasiado grande')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });

  async function onRequest(req, res) {
    const json = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    const auth = req.headers.authorization || '';
    const given = Buffer.from(auth.replace(/^Bearer\s+/i, ''));
    const want = Buffer.from(token);
    if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return json(401, { error: 'token' });
    // só aceita pedidos sem origem de browser (a ponte não manda Origin)
    if (req.headers.origin) return json(403, { error: 'origem' });
    if (req.method === 'GET' && req.url === '/ping') return json(200, { ok: true, version: o.version });
    if (req.method === 'POST' && req.url === '/call') {
      let body;
      try { body = JSON.parse(await readBody(req)); } catch { return json(400, { error: 'json' }); }
      const name = String(body?.name || '');
      if (!TOOLS.some((t) => t.name === name)) return json(200, { content: [{ type: 'text', text: `Ferramenta desconhecida: ${name}` }], isError: true });
      lastCall = Date.now();
      calls++;
      o.onActivity?.();
      try {
        const out = await o.onCall(name, body.args && typeof body.args === 'object' ? body.args : {});
        return json(200, out);
      } catch (e) {
        return json(200, { content: [{ type: 'text', text: String(e?.message || e) }], isError: true });
      }
    }
    return json(404, { error: 'rota' });
  }

  async function start() {
    await fsp.mkdir(o.dataDir, { recursive: true });
    writeBridge();
    server = http.createServer((req, res) => { onRequest(req, res).catch(() => { try { res.writeHead(500); res.end(); } catch { /* */ } }); });
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    port = server.address().port;
    // só o utilizador lê o token
    await fsp.writeFile(infoPath, JSON.stringify({ port, token, pid: process.pid, version: o.version }), { encoding: 'utf8', mode: 0o600 });
  }

  function stop() {
    try { server?.close(); } catch { /* */ }
    try {
      const cur = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
      if (cur.pid === process.pid) fs.rmSync(infoPath, { force: true });
    } catch { /* */ }
  }

  /** Entrada para a configuração MCP de um cliente (Claude Desktop, Claude Code…) */
  const clientEntry = () => ({ command: o.exe.command, args: [...o.exe.args, bridgePath], env: { ELECTRON_RUN_AS_NODE: '1' } });

  async function desktopStatus() {
    const file = claudeDesktopConfigPath();
    let cfg = null;
    try { cfg = JSON.parse(await fsp.readFile(file, 'utf8')); } catch { /* sem ficheiro */ }
    const entry = cfg?.mcpServers?.[SERVER_NAME];
    const want = clientEntry();
    return {
      file,
      claudeInstalled: fs.existsSync(path.dirname(file)),
      configured: !!entry,
      current: !!entry && entry.command === want.command && JSON.stringify(entry.args) === JSON.stringify(want.args),
    };
  }

  /** Acrescenta (ou atualiza) o VidCut na configuração do Claude Desktop, sem mexer no resto */
  async function addToDesktop() {
    const file = claudeDesktopConfigPath();
    let cfg = {};
    let raw = null;
    try { raw = await fsp.readFile(file, 'utf8'); } catch { /* novo */ }
    if (raw !== null && raw.trim()) {
      try { cfg = JSON.parse(raw); } catch { throw new Error(`O ficheiro de configuração do Claude não é JSON válido: ${file}`); }
      await fsp.writeFile(`${file}.antes-do-vidcut`, raw, 'utf8').catch(() => {});
    }
    cfg.mcpServers = { ...(cfg.mcpServers || {}), [SERVER_NAME]: clientEntry() };
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(file, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
    return { file };
  }

  /** Comando para o Claude Code (claude mcp add) */
  function claudeCodeCommand() {
    const e = clientEntry();
    const q = process.platform === 'win32'
      ? (s) => (/\s/.test(s) ? `"${s}"` : s)
      : (s) => (/[\s"'$`\\]/.test(s) ? `"${s.replace(/(["\\$`])/g, '\\$1')}"` : s);
    return `claude mcp add --scope user ${SERVER_NAME} -e ELECTRON_RUN_AS_NODE=1 -- ${[e.command, ...e.args].map(q).join(' ')}`;
  }

  const status = () => ({ running: !!server, port, calls, lastCall, bridgePath, entry: clientEntry(), command: claudeCodeCommand() });

  return { start, stop, status, desktopStatus, addToDesktop, claudeCodeCommand, clientEntry };
}

module.exports = { createMcpServer, claudeDesktopConfigPath };
