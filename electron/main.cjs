// Processo principal do VidCut (Electron).
const { app, BrowserWindow, dialog, ipcMain, shell, Menu, session, systemPreferences } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { createMediaServer } = require('./media-server.cjs');
const { renderProject } = require('./render.cjs');
const { getPeaks, ffmpegPath } = require('./peaks.cjs');
const { createLottieLibrary } = require('./lottie-lib.cjs');
const { transcribeMedia, captionsStatus } = require('./captions.cjs');
const { createUpdater } = require('./updater.cjs');
const { setupScreenRecording } = require('./screen-rec.cjs');
const analysis = require('./audio-analysis.cjs');
analysis.setFfmpeg(ffmpegPath);
const tools = require('./media-tools.cjs');
tools.setFfmpeg(ffmpegPath);
const portable = require('./portable.cjs');
const ai = require('./ai-matting.cjs');
ai.setFfmpeg(ffmpegPath);
const { createStyles } = require('./styles.cjs');
const { createMcpServer } = require('./mcp-server.cjs');

const isDev = process.env.VIDCUT_DEV === '1';
const appRoot = path.join(__dirname, '..');

// Na app empacotada, o Chrome headless do Remotion é descarregado para a pasta de dados
// do utilizador (a pasta da app é só de leitura). Em dev fica em node_modules/.remotion.
// Versão portátil do Windows: os dados ficam ao lado do .exe (dá para levar numa pen)
if (process.env.PORTABLE_EXECUTABLE_DIR) {
  app.setPath('userData', path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'VidCut-dados'));
}

if (app.isPackaged) {
  const fsSync = require('node:fs');
  const dataDir = app.getPath('userData');
  fsSync.mkdirSync(dataDir, { recursive: true });
  // O Remotion guarda o Chrome em <pasta com package.json>/node_modules/.remotion:
  // um package.json aqui garante que fica dentro da pasta de dados da app.
  const pkg = path.join(dataDir, 'package.json');
  if (!fsSync.existsSync(pkg)) fsSync.writeFileSync(pkg, '{ "name": "vidcut-data", "private": true }\n');
  process.chdir(dataDir);
}

const MEDIA_FILTERS = [
  { name: 'Media', extensions: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'png', 'jpg', 'jpeg', 'webp', 'gif'] },
  { name: 'Vídeo', extensions: ['mp4', 'mov', 'm4v', 'webm', 'mkv'] },
  { name: 'Áudio', extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'] },
  { name: 'Imagem', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
];
const PROJECT_FILTERS = [{ name: 'Projeto VidCut', extensions: ['vidcut', 'json'] }];

const mediaServer = createMediaServer();
let mediaBase = '';
let win = null;
let currentExport = null;
const updater = createUpdater({ send: (u) => win?.webContents.send('update:status', u) });

const autosavePath = () => path.join(app.getPath('userData'), 'autosave.vidcut');

function registerProjectMedia(project) {
  mediaServer.register((project?.media || []).map((m) => m.path));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#121316',
    title: 'VidCut',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (isDev) {
    win.loadURL('http://localhost:5173');
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    win.loadFile(path.join(appRoot, 'dist', 'index.html'));
  }
  win.webContents.on('did-start-loading', () => { mcpRendererReady = false; });
  win.on('leave-full-screen', () => win?.webContents.send('win:fullscreen', false));
  // Links externos abrem no browser do sistema
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

function buildMenu() {
  const send = (cmd) => () => win?.webContents.send('menu', cmd);
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{
      label: app.name,
      submenu: [
        { role: 'about', label: 'Acerca do VidCut' },
        { label: 'Procurar atualizações…', click: () => updater.check({ manual: true }) },
        { type: 'separator' },
        { role: 'services', label: 'Serviços' },
        { type: 'separator' },
        { role: 'hide', label: 'Ocultar VidCut' },
        { role: 'hideOthers', label: 'Ocultar outros' },
        { role: 'unhide', label: 'Mostrar tudo' },
        { type: 'separator' },
        { role: 'quit', label: 'Sair do VidCut' },
      ],
    }] : []),
    {
      label: 'Ficheiro',
      submenu: [
        { label: 'Novo projeto', accelerator: 'CmdOrCtrl+N', click: send('new') },
        { label: 'Novo a partir de modelo…', accelerator: 'CmdOrCtrl+Shift+N', click: send('newFromTemplate') },
        { label: 'Abrir projeto…', accelerator: 'CmdOrCtrl+O', click: send('open') },
        { label: 'Guardar', accelerator: 'CmdOrCtrl+S', click: send('save') },
        { label: 'Guardar como…', accelerator: 'CmdOrCtrl+Shift+S', click: send('saveAs') },
        { label: 'Empacotar projeto (para outro computador)…', click: send('pack') },
        { label: 'Definições do projeto…', accelerator: 'CmdOrCtrl+,', click: send('projectSettings') },
        { type: 'separator' },
        { label: 'Importar media…', accelerator: 'CmdOrCtrl+I', click: send('import') },
        { label: 'Exportar vídeo…', accelerator: 'CmdOrCtrl+E', click: send('export') },
        { type: 'separator' },
        { label: 'Importar legendas (.srt)…', click: send('importSrt') },
        { label: 'Exportar legendas (.srt)…', click: send('exportSrt') },
        { type: 'separator' },
        isMac ? { role: 'close', label: 'Fechar' } : { role: 'quit', label: 'Sair' },
      ],
    },
    {
      label: 'Editar',
      submenu: [
        { label: 'Desfazer', accelerator: 'CmdOrCtrl+Z', click: send('undo') },
        { label: 'Refazer', accelerator: 'CmdOrCtrl+Shift+Z', click: send('redo') },
        { type: 'separator' },
        // tratados pela app: clips na timeline, ou texto se estiver a escrever num campo
        { label: 'Cortar', accelerator: 'CmdOrCtrl+X', click: send('cut') },
        { label: 'Copiar', accelerator: 'CmdOrCtrl+C', click: send('copy') },
        { label: 'Colar', accelerator: 'CmdOrCtrl+V', click: send('paste') },
        { label: 'Duplicar', accelerator: 'CmdOrCtrl+D', click: send('duplicate') },
        { label: 'Selecionar tudo', accelerator: 'CmdOrCtrl+A', click: send('selectAll') },
      ],
    },
    {
      label: 'Ver',
      submenu: [
        { role: 'reload', label: 'Recarregar' },
        { role: 'toggleDevTools', label: 'Ferramentas de programador' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Ecrã inteiro' },
        { type: 'separator' },
        { label: 'Usar proxies (pré-visualização leve)', click: send('toggleProxies') },
        { label: 'Apagar os proxies…', click: send('clearProxies') },
      ],
    },
  ];
  template.push({
    label: 'Ajuda',
    submenu: [
      { label: 'Edição automática com o Claude…', click: send('claude') },
      { label: 'Estilos de edição…', click: send('styles') },
      { type: 'separator' },
      { label: 'Procurar atualizações…', click: () => updater.check({ manual: true }) },
      { label: 'Novidades e versões', click: () => shell.openExternal('https://github.com/Qwerty-PT/VidCut/releases') },
      { label: 'VidCut no GitHub', click: () => shell.openExternal('https://github.com/Qwerty-PT/VidCut') },
      { type: 'separator' },
      { label: `Versão ${app.getVersion()}`, enabled: false },
    ],
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------- IPC ----------
ipcMain.handle('app:info', () => ({ mediaBase, platform: process.platform, version: app.getVersion() }));

ipcMain.handle('media:pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Importar media', properties: ['openFile', 'multiSelections'], filters: MEDIA_FILTERS });
  if (r.canceled) return [];
  mediaServer.register(r.filePaths);
  return r.filePaths;
});

ipcMain.handle('media:register', (_e, paths) => { mediaServer.register(paths || []); return true; });

ipcMain.handle('project:open', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Abrir projeto', properties: ['openFile'], filters: PROJECT_FILTERS });
  if (r.canceled || !r.filePaths[0]) return null;
  const file = r.filePaths[0];
  const raw = JSON.parse(await fs.readFile(file, 'utf8'));
  const { project, missing, moved } = await portable.resolveMedia(raw, path.dirname(file));
  registerProjectMedia(project);
  return { path: file, project, missing, moved };
});

ipcMain.handle('project:save', async (_e, { project, filePath, saveAs }) => {
  let target = filePath;
  if (!target || saveAs) {
    const r = await dialog.showSaveDialog(win, {
      title: 'Guardar projeto',
      defaultPath: `${(project.name || 'projeto').replace(/[\\/:*?"<>|]/g, '_')}.vidcut`,
      filters: PROJECT_FILTERS,
    });
    if (r.canceled || !r.filePath) return null;
    target = r.filePath;
  }
  const withRel = await portable.addRelativePaths(project, path.dirname(target));
  await fs.writeFile(target, JSON.stringify(withRel, null, 2), 'utf8');
  return target;
});

ipcMain.handle('autosave:write', async (_e, data) => {
  await fs.writeFile(autosavePath(), JSON.stringify(data), 'utf8');
  return true;
});

ipcMain.handle('autosave:read', async () => {
  try {
    const data = JSON.parse(await fs.readFile(autosavePath(), 'utf8'));
    const base = data.filePath ? path.dirname(data.filePath) : null;
    const r = await portable.resolveMedia(data.project, base);
    data.project = r.project; data.missing = r.missing;
    registerProjectMedia(data.project);
    return data;
  } catch { return null; }
});

ipcMain.handle('export:start', async (_e, { project, spec }) => {
  if (currentExport) return { ok: false, error: 'Já há um export em curso.' };
  const ext = /^[a-z0-9]{2,4}$/.test(spec?.ext || '') ? spec.ext : 'mp4';
  const audioOnly = ext === 'mp3' || ext === 'wav';
  const r = await dialog.showSaveDialog(win, {
    title: audioOnly ? 'Exportar áudio' : 'Exportar vídeo',
    defaultPath: `${(project.name || 'video').replace(/[\\/:*?"<>|]/g, '_')}.${ext}`,
    filters: [{ name: String(spec?.filter || ext.toUpperCase()), extensions: [ext] }],
  });
  if (r.canceled || !r.filePath) return { ok: false, canceled: true };

  registerProjectMedia(project);
  const job = renderProject({
    appRoot, project, mediaBase, outPath: r.filePath, spec,
    onProgress: (p) => win?.webContents.send('export:progress', p),
  });
  currentExport = job;
  try {
    const out = await job.promise;
    return { ok: true, path: out };
  } catch (err) {
    const msg = String(err?.message || err);
    if (/cancel/i.test(msg)) return { ok: false, canceled: true };
    return { ok: false, error: msg };
  } finally {
    currentExport = null;
  }
});

ipcMain.handle('export:cancel', () => { currentExport?.cancel(); return true; });

// ---------- biblioteca de animações Lottie ----------
let lottieLib = null;
const lib = () => (lottieLib ??= createLottieLibrary(path.join(app.getPath('userData'), 'lotties')));
ipcMain.handle('lottie:list', () => lib().list());
ipcMain.handle('lottie:import', async (_e, paths) => {
  let files = Array.isArray(paths) ? paths.filter((p) => typeof p === 'string') : [];
  if (!files.length) {
    const r = await dialog.showOpenDialog(win, {
      title: 'Adicionar animações Lottie', properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Animações Lottie', extensions: ['json', 'lottie'] }],
    });
    if (r.canceled) return { added: [], errors: [] };
    files = r.filePaths;
  }
  return lib().import(files);
});
ipcMain.handle('lottie:remove', (_e, id) => lib().remove(String(id)));
ipcMain.handle('lottie:rename', (_e, id, name) => lib().rename(String(id), String(name)));

// ---------- legendas automáticas (whisper.cpp local) ----------
let currentCaptions = null;
ipcMain.handle('captions:status', () => captionsStatus(app.getPath('userData')));
ipcMain.handle('captions:start', async (_e, o) => {
  if (currentCaptions) return { ok: false, error: 'Já há uma transcrição em curso.' };
  if (!o || typeof o.file !== 'string' || !require('node:fs').existsSync(o.file)) return { ok: false, error: 'Ficheiro não encontrado.' };
  const job = transcribeMedia({
    dataDir: app.getPath('userData'), file: o.file,
    startSec: Math.max(0, Number(o.startSec) || 0), durSec: Math.max(0, Number(o.durSec) || 0),
    model: String(o.model || 'small'), language: o.language ? String(o.language) : null,
  }, (p) => win?.webContents.send('captions:progress', p));
  currentCaptions = job;
  try { return { ok: true, ...(await job.promise) }; }
  catch (err) {
    const msg = String(err?.message || err);
    if (/abort|cancel/i.test(msg)) return { ok: false, canceled: true };
    const hint = /spawn (git|make)|ENOENT/.test(msg)
      ? (process.platform === 'darwin' ? '\n\nFalta o git/make: instala as ferramentas de linha de comandos da Apple (no Terminal: xcode-select --install) e tenta outra vez.' : '\n\nFalta o git ou o make (ferramentas de compilação).')
      : '';
    return { ok: false, error: msg + hint };
  } finally { currentCaptions = null; }
});
ipcMain.handle('captions:cancel', () => { currentCaptions?.cancel(); return true; });
ipcMain.handle('captions:saveSrt', async (_e, text, name) => {
  const r = await dialog.showSaveDialog(win, { title: 'Exportar legendas', defaultPath: `${String(name || 'legendas').replace(/[\\/:*?"<>|]/g, '_')}.srt`, filters: [{ name: 'Legendas SRT', extensions: ['srt'] }] });
  if (r.canceled || !r.filePath) return null;
  await fs.writeFile(r.filePath, '\uFEFF' + String(text), 'utf8');
  return r.filePath;
});
ipcMain.handle('captions:openSrt', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Importar legendas', properties: ['openFile'], filters: [{ name: 'Legendas SRT', extensions: ['srt'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  return { name: path.basename(r.filePaths[0]), text: await fs.readFile(r.filePaths[0], 'utf8') };
});

ipcMain.handle('media:peaks', async (_e, file) => {
  try { return new Uint8Array(await getPeaks(file, path.join(app.getPath('userData'), 'peaks'))); }
  catch { return new Uint8Array(0); }
});

// edição nativa de texto (quando o foco está num campo)
ipcMain.handle('edit:native', (_e, action) => {
  const wc = win?.webContents;
  if (!wc) return false;
  if (['cut', 'copy', 'paste', 'selectAll', 'undo', 'redo'].includes(action)) wc[action]();
  return true;
});

ipcMain.handle('win:fullscreen', (_e, on) => { if (win && win.isFullScreen() !== !!on) win.setFullScreen(!!on); return true; });
ipcMain.handle('shell:showItem', (_e, p) => { shell.showItemInFolder(p); return true; });

// ---------- Congelar imagem: extrai um fotograma para PNG ----------
ipcMain.handle('frame:extract', async (_e, { file, timeSec }) => {
  const { spawn } = require('node:child_process');
  const dir = path.join(app.getPath('userData'), 'fotogramas');
  await fs.mkdir(dir, { recursive: true });
  const base = path.basename(file).replace(/\.[^.]+$/, '').replace(/[^\w\-À-ÿ ]+/g, '_').slice(0, 60);
  const out = path.join(dir, `${base}-${Math.round(timeSec * 1000)}ms-${Date.now().toString(36)}.png`);
  const { bin, env } = ffmpegPath();
  const t = Math.max(0, Number(timeSec) || 0);
  const run = (args) => new Promise((resolve) => {
    const pr = spawn(bin, args, { env });
    let err = '';
    pr.stderr.on('data', (d) => { err += d; });
    pr.on('close', (code) => resolve({ code, err }));
    pr.on('error', (e) => resolve({ code: -1, err: e.message }));
  });
  // -ss antes do -i é rápido; muito perto do fim pode não haver fotograma → recua um pouco
  let r = await run(['-v', 'error', '-ss', t.toFixed(3), '-i', file, '-frames:v', '1', '-y', out]);
  if (r.code !== 0 || !(await fs.stat(out).catch(() => null))) r = await run(['-v', 'error', '-ss', Math.max(0, t - 0.1).toFixed(3), '-i', file, '-frames:v', '1', '-y', out]);
  if (!(await fs.stat(out).catch(() => null))) return { error: (r.err || 'Não foi possível extrair o fotograma.').trim().slice(0, 300) };
  mediaServer.register([out]);
  return { path: out };
});

// ---------- Narração: microfone e gravação ----------
ipcMain.handle('mic:access', async () => {
  if (process.platform !== 'darwin') return true;
  const st = systemPreferences.getMediaAccessStatus('microphone');
  if (st === 'granted') return true;
  if (st === 'denied' || st === 'restricted') return false;
  return systemPreferences.askForMediaAccess('microphone');
});
ipcMain.handle('recording:save', async (_e, { bytes, mime }) => {
  const { spawn } = require('node:child_process');
  const dir = path.join(app.getPath('userData'), 'gravacoes');
  await fs.mkdir(dir, { recursive: true });
  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}.${String(d.getSeconds()).padStart(2, '0')}`;
  const raw = path.join(dir, `Narração ${stamp}.${/mp4/.test(mime || '') ? 'm4a' : 'webm'}`);
  await fs.writeFile(raw, Buffer.from(bytes));
  // WAV: duração exata e lido em todo o lado (o webm do gravador não traz duração)
  const wav = raw.replace(/\.[^.]+$/, '.wav');
  const { bin, env } = ffmpegPath();
  const ok = await new Promise((resolve) => {
    const pr = spawn(bin, ['-v', 'error', '-i', raw, '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', '-y', wav], { env });
    pr.on('close', (code) => resolve(code === 0));
    pr.on('error', () => resolve(false));
  });
  const out = ok ? wav : raw;
  if (ok) await fs.rm(raw, { force: true });
  mediaServer.register([out]);
  return { path: out };
});

// ---------- Fontes próprias ----------
ipcMain.handle('fonts:import', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Importar fonte',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Fontes', extensions: ['ttf', 'otf', 'woff', 'woff2'] }],
  });
  if (r.canceled) return [];
  const out = [];
  for (const f of r.filePaths) {
    const buf = await fs.readFile(f);
    out.push({ name: path.basename(f).replace(/\.[^.]+$/, ''), file: path.basename(f), size: buf.length, data: buf.toString('base64') });
  }
  return out;
});

// ---------- Análise: volume, batidas e cenas ----------
const okFile = (f) => typeof f === 'string' && require('node:fs').existsSync(f);
ipcMain.handle('audio:loudness', async (_e, { file, start, dur }) => {
  if (!okFile(file)) return { error: 'Ficheiro não encontrado.' };
  try { return await analysis.loudness(file, Math.max(0, Number(start) || 0), Math.max(0, Number(dur) || 0)); }
  catch (e) { return { error: String(e.message || e).slice(0, 300) }; }
});
ipcMain.handle('audio:beats', async (_e, file) => {
  if (!okFile(file)) return { error: 'Ficheiro não encontrado.' };
  try { return await analysis.detectBeats(file, path.join(app.getPath('userData'), 'batidas')); }
  catch (e) { return { error: String(e.message || e).slice(0, 300) }; }
});
ipcMain.handle('video:scenes', async (_e, { file, start, dur, fps, sensitivity }) => {
  if (!okFile(file)) return { error: 'Ficheiro não encontrado.' };
  try { return await analysis.detectScenes(file, { start: Math.max(0, Number(start) || 0), dur: Math.max(0, Number(dur) || 0), fps: Math.min(60, Math.max(5, Number(fps) || 30)), sensitivity: Number(sensitivity ?? 0.5) }); }
  catch (e) { return { error: String(e.message || e).slice(0, 300) }; }
});

ipcMain.handle('audio:envelope', async (_e, { file, start, dur }) => {
  if (!okFile(file)) return { error: 'Ficheiro não encontrado.' };
  try { return await analysis.energyEnvelope(file, Math.max(0, Number(start) || 0), Math.max(0, Number(dur) || 0), (p) => win?.webContents.send('media:progress', { task: 'envelope', p })); }
  catch (e) { return { error: String(e.message || e).slice(0, 300) }; }
});
ipcMain.handle('audio:denoise', async (_e, { file, strength }) => {
  if (!okFile(file)) return { error: 'Ficheiro não encontrado.' };
  try {
    const dir = path.join(app.getPath('userData'), 'sem-ruido');
    await fs.mkdir(dir, { recursive: true });
    const st = Math.min(1, Math.max(0, Number(strength ?? 0.5)));
    const base = path.basename(file).replace(/\.[^.]+$/, '').replace(/[^\w\-À-ÿ ]+/g, '_').slice(0, 60);
    const out = path.join(dir, `${base} (sem ruído ${Math.round(st * 100)}).wav`);
    if (!(await fs.stat(out).catch(() => null))) {
      await analysis.denoise(file, out + '.tmp', st, (p) => win?.webContents.send('audio:progress', p));
      await fs.rename(out + '.tmp', out);
    }
    mediaServer.register([out]);
    return { path: out };
  } catch (e) { return { error: String(e.message || e).slice(0, 300) }; }
});

// ---------- Inverter clip ----------
ipcMain.handle('media:reverse', async (_e, o) => {
  if (!okFile(o?.file)) return { error: 'Ficheiro não encontrado.' };
  try {
    const out = await tools.reverseMedia({
      file: o.file, start: Math.max(0, Number(o.start) || 0), dur: Math.max(0.05, Number(o.dur) || 0), fps: Math.min(60, Math.max(1, Number(o.fps) || 30)),
      kind: o.kind === 'audio' ? 'audio' : 'video', hasAudio: !!o.hasAudio, outDir: path.join(app.getPath('userData'), 'invertidos'),
      onProgress: (p) => win?.webContents.send('media:progress', { task: 'reverse', p }),
    });
    mediaServer.register([out]);
    return { path: out };
  } catch (e) { return { error: String(e.message || e).slice(0, 300) }; }
});

// ---------- Proxies (cópias leves para a pré-visualização) ----------
const proxyDir = () => path.join(app.getPath('userData'), 'proxies');
const proxyQueue = [];
let proxyBusy = false, proxyAbort = null;
async function proxyPump() {
  if (proxyBusy) return;
  const job = proxyQueue.shift();
  if (!job) return;
  proxyBusy = true;
  proxyAbort = new AbortController();
  try {
    const out = await tools.makeProxy(job.file, proxyDir(), job.dur, (p) => win?.webContents.send('proxy:progress', { file: job.file, p }), proxyAbort.signal);
    mediaServer.register([out]);
    win?.webContents.send('proxy:progress', { file: job.file, p: 1, proxy: out });
  } catch (e) {
    win?.webContents.send('proxy:progress', { file: job.file, p: 0, error: String(e.message || e).slice(0, 200) });
  } finally { proxyBusy = false; proxyAbort = null; proxyPump(); }
}
ipcMain.handle('proxy:status', async (_e, files) => {
  const out = {};
  for (const f of Array.isArray(files) ? files : []) {
    const p = okFile(f) ? await tools.proxyPath(f, proxyDir()) : null;
    out[f] = p && okFile(p) ? p : null;
    if (out[f]) mediaServer.register([out[f]]);
  }
  return out;
});
ipcMain.handle('proxy:make', (_e, items) => {
  for (const it of Array.isArray(items) ? items : []) {
    if (!okFile(it?.file)) { win?.webContents.send('proxy:progress', { file: it?.file, p: 0, error: 'Ficheiro em falta.' }); continue; }
    if (!proxyQueue.some((q) => q.file === it.file)) proxyQueue.push({ file: it.file, dur: Number(it.dur) || 0 });
  }
  proxyPump();
  return true;
});
ipcMain.handle('proxy:clear', async () => {
  proxyQueue.length = 0; proxyAbort?.abort();
  const dir = proxyDir();
  let bytes = 0;
  for (const f of await fs.readdir(dir).catch(() => [])) { const st = await fs.stat(path.join(dir, f)).catch(() => null); bytes += st?.size || 0; }
  await fs.rm(dir, { recursive: true, force: true });
  return { bytes };
});

// ---------- Projetos portáteis ----------
ipcMain.handle('media:relinkFolder', async (_e, missing) => {
  const r = await dialog.showOpenDialog(win, { title: 'Onde estão os ficheiros em falta?', properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const found = await portable.searchFolder(r.filePaths[0], Array.isArray(missing) ? missing : []);
  mediaServer.register(Object.values(found));
  return found;
});
ipcMain.handle('media:relinkFile', async (_e, name) => {
  const r = await dialog.showOpenDialog(win, { title: `Onde está "${String(name || '')}"?`, properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  mediaServer.register([r.filePaths[0]]);
  return r.filePaths[0];
});
ipcMain.handle('project:pack', async (_e, { project }) => {
  const r = await dialog.showOpenDialog(win, { title: 'Empacotar projeto: escolhe onde criar a pasta', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  try {
    return await portable.packProject(project, r.filePaths[0], (p) => win?.webContents.send('media:progress', { task: 'pack', p }));
  } catch (e) { return { error: String(e.message || e).slice(0, 300) }; }
});

// ---------- Biblioteca de músicas e efeitos sonoros (sons/, incluída na app) ----------
const soundsDir = () => path.join(appRoot, 'sons').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
ipcMain.handle('sounds:list', async () => {
  try {
    const man = JSON.parse(await fs.readFile(path.join(soundsDir(), 'sons.json'), 'utf8'));
    const files = [...man.musicas, ...man.efeitos].map((m) => path.join(soundsDir(), m.file));
    mediaServer.register(files); // para ouvir antes de usar
    const withPath = (m) => ({ ...m, preview: path.join(soundsDir(), m.file) });
    return { musicas: man.musicas.map(withPath), efeitos: man.efeitos.map(withPath) };
  } catch { return { musicas: [], efeitos: [] }; }
});
/** Copia o som para a pasta de dados (o caminho da app muda: AppImage, atualizações) e devolve esse caminho */
ipcMain.handle('sounds:use', async (_e, file) => {
  const name = path.basename(String(file || ''));
  const src = path.join(soundsDir(), name);
  if (!/^[\w\-À-ÿ.]+\.mp3$/.test(name) || !okFile(src)) return { error: 'Som não encontrado.' };
  const dir = path.join(app.getPath('userData'), 'sons');
  await fs.mkdir(dir, { recursive: true });
  const out = path.join(dir, name);
  const [a, b] = await Promise.all([fs.stat(src), fs.stat(out).catch(() => null)]);
  if (!b || b.size !== a.size) await fs.copyFile(src, out);
  mediaServer.register([out]);
  return { path: out };
});

// ---------- IA no computador: remover fundo e seguir a pessoa ----------
let aiAbort = null;
const aiProgress = (task) => (p) => win?.webContents.send('media:progress', { task: p.stage === 'model' ? 'model' : task, p: p.p });
ipcMain.handle('ai:removeBg', async (_e, o) => {
  if (!okFile(o?.file)) return { error: 'Ficheiro em falta.' };
  if (aiAbort) return { error: 'Já há uma tarefa de IA a correr. Espera que acabe.' };
  aiAbort = new AbortController();
  try {
    const out = await ai.removeBackground({
      dataDir: app.getPath('userData'), file: o.file, start: Math.max(0, Number(o.start) || 0), dur: Math.max(0.05, Number(o.dur) || 0),
      fps: Number(o.fps) || 30, srcW: Number(o.width) || 1920, srcH: Number(o.height) || 1080, hasAudio: !!o.hasAudio,
      outDir: path.join(app.getPath('userData'), 'sem-fundo'), onProgress: aiProgress('matting'), signal: aiAbort.signal,
    });
    mediaServer.register([out]);
    return { path: out };
  } catch (e) {
    return { error: aiAbort?.signal.aborted ? 'cancelado' : String(e.message || e).slice(0, 400) };
  } finally { aiAbort = null; }
});
ipcMain.handle('ai:track', async (_e, o) => {
  if (!okFile(o?.file)) return { error: 'Ficheiro em falta.' };
  if (aiAbort) return { error: 'Já há uma tarefa de IA a correr. Espera que acabe.' };
  aiAbort = new AbortController();
  try {
    const samples = await ai.trackSubject({
      dataDir: app.getPath('userData'), file: o.file, start: Math.max(0, Number(o.start) || 0), dur: Math.max(0.05, Number(o.dur) || 0),
      srcW: Number(o.width) || 1920, srcH: Number(o.height) || 1080, onProgress: aiProgress('track'), signal: aiAbort.signal,
    });
    return { samples };
  } catch (e) {
    return { error: aiAbort?.signal.aborted ? 'cancelado' : String(e.message || e).slice(0, 400) };
  } finally { aiAbort = null; }
});
ipcMain.handle('ai:cancel', () => { aiAbort?.abort(); return true; });

/** Informação básica de um ficheiro (duração, tamanho, fps, som) sem o importar — para os vídeos de exemplo */
ipcMain.handle('media:probeFile', async (_e, file) => {
  if (!okFile(file)) return { error: 'Ficheiro não encontrado.' };
  const { spawn } = require('node:child_process');
  const { bin, env } = ffmpegPath();
  const err = await new Promise((resolve) => {
    const pr = spawn(bin, ['-hide_banner', '-i', file], { env });
    let e = '';
    pr.stderr.on('data', (d) => { e += d; });
    pr.on('close', () => resolve(e));
    pr.on('error', (x) => resolve(String(x.message)));
  });
  const d = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(err);
  const v = /Stream #[^\n]*Video:[^\n]*?(\d{2,5})x(\d{2,5})/.exec(err);
  const fps = /(\d+(?:\.\d+)?) fps/.exec(err);
  const rot = /rotate\s*:\s*(-?\d+)|rotation of (-?\d+(?:\.\d+)?)/.exec(err);
  if (!d) return { error: 'Não consegui ler o ficheiro.' };
  let w = v ? Number(v[1]) : 0, h = v ? Number(v[2]) : 0;
  const r = rot ? Math.abs(Math.round(Number(rot[1] ?? rot[2]))) % 180 : 0;
  if (r === 90) [w, h] = [h, w];
  return { duration: Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]), width: w, height: h, fps: fps ? Number(fps[1]) : 30, hasAudio: /Stream #[^\n]*Audio:/.test(err), name: path.basename(file) };
});
ipcMain.handle('dialog:pickVideos', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Vídeos de exemplo', properties: ['openFile', 'multiSelections'], filters: [MEDIA_FILTERS[1]] });
  return r.canceled ? [] : r.filePaths.slice(0, 5);
});

// ---------- Estilos e edição automática com o Claude (MCP) ----------
let styles = null;
let mcp = null;
let mcpRendererReady = false;
const mcpPending = new Map();
let mcpSeq = 0;
ipcMain.on('mcp:ready', () => { mcpRendererReady = true; });
ipcMain.on('mcp:reply', (_e, { id, result }) => {
  const p = mcpPending.get(id);
  if (p) { mcpPending.delete(id); clearTimeout(p.timer); p.resolve(result); }
});
/** Passa a chamada à interface (onde estão o projeto e as operações) e espera a resposta */
async function mcpCall(name, args) {
  for (let i = 0; i < 60 && (!mcpRendererReady || !win); i++) await new Promise((r) => setTimeout(r, 500));
  if (!win || !mcpRendererReady) return { content: [{ type: 'text', text: 'O VidCut ainda está a abrir. Tenta daqui a uns segundos.' }], isError: true };
  if (win.isMinimized()) win.restore();
  const id = ++mcpSeq;
  return new Promise((resolve) => {
    const timer = setTimeout(() => { mcpPending.delete(id); resolve({ content: [{ type: 'text', text: 'O VidCut demorou demasiado a responder.' }], isError: true }); }, 175000);
    mcpPending.set(id, { resolve, timer });
    win.webContents.send('mcp:call', { id, name, args });
  });
}
/** Executável estável (AppImage e Windows portátil mudam de sítio a cada arranque) e como abrir a app */
function exeInfo() {
  if (!app.isPackaged) return { exe: { command: process.execPath, args: [] }, launch: { command: process.execPath, args: [appRoot] } };
  const stable = process.env.APPIMAGE || process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  if (process.platform === 'darwin') {
    const bundle = process.execPath.replace(/\/Contents\/MacOS\/[^/]+$/, '');
    return { exe: { command: stable, args: [] }, launch: { command: 'open', args: ['-a', bundle] } };
  }
  return { exe: { command: stable, args: [] }, launch: { command: stable, args: [] } };
}
ipcMain.handle('styles:list', () => styles.list());
ipcMain.handle('styles:save', async (_e, { name, text }) => {
  try { return await styles.save(name, text); } catch (e) { return { error: String(e.message || e) }; }
});
ipcMain.handle('styles:remove', (_e, id) => styles.remove(String(id)));
ipcMain.handle('mcp:status', async () => {
  const s = mcp ? mcp.status() : { running: false };
  const desktop = mcp ? await mcp.desktopStatus() : null;
  return { ...s, desktop, platform: process.platform, portable: !!(process.env.PORTABLE_EXECUTABLE_FILE || process.env.APPIMAGE) };
});
ipcMain.handle('mcp:addDesktop', async () => {
  try { return await mcp.addToDesktop(); } catch (e) { return { error: String(e.message || e) }; }
});
ipcMain.handle('frames:jpeg', async (_e, { file, times, width }) => {
  try { return await tools.framesJpeg(String(file), (Array.isArray(times) ? times : []).slice(0, 12).map(Number), Number(width) || 480); }
  catch (e) { return { error: String(e.message || e) }; }
});

// ---------- Atualizações ----------
ipcMain.handle('update:check', () => updater.check({ manual: true }));
ipcMain.handle('update:download', () => updater.downloadUpdate());
ipcMain.handle('update:cancel', () => updater.cancel());
ipcMain.handle('update:skip', (_e, v) => updater.skip(String(v)));
ipcMain.handle('update:openPage', () => updater.openPage());
ipcMain.handle('update:install', async () => {
  try { return await updater.install(); } catch (e) { return { error: e.message || String(e) }; }
});

// ---------- Arranque ----------
app.setName('VidCut');
app.whenReady().then(async () => {
  mediaBase = await mediaServer.listen();
  styles = createStyles({ builtinDir: path.join(appRoot, 'estilos'), userDir: path.join(app.getPath('userData'), 'estilos') });
  try {
    mcp = createMcpServer({ dataDir: app.getPath('userData'), version: app.getVersion(), ...exeInfo(), onCall: mcpCall });
    await mcp.start();
  } catch (e) { console.error('MCP:', e); mcp = null; }
  // Permissões pedidas pela interface: microfone e câmara (narração, gravar), captura de ecrã e fontes do sistema. Mais nada.
  const ALLOWED = new Set(['media', 'local-fonts', 'display-capture']);
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(ALLOWED.has(permission)));
  setupScreenRecording({ getWin: () => win, ffmpegPath, registerMedia: (paths) => mediaServer.register(paths) });
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => ALLOWED.has(permission));
  buildMenu();
  createWindow();
  // procura atualizações uns segundos depois de abrir (no máximo uma vez por dia)
  win.webContents.once('did-finish-load', () => setTimeout(() => updater.autoCheck(), 8000));
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('will-quit', () => { mcp?.stop(); });
app.on('window-all-closed', () => {
  mediaServer.close();
  if (process.platform !== 'darwin') app.quit();
});
