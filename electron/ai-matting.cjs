// IA no computador: recorte de pessoas com o modelo Robust Video Matting (RVM, MobileNetV3, ~15 MB, licença GPL-3.0
// do modelo; descarregado na primeira utilização para a pasta de dados) a correr no onnxruntime (CPU).
// - removeBackground: gera uma cópia do excerto com transparência (WebM VP9 com alfa + som original)
// - trackSubject: onde está a pessoa ao longo do excerto (para reenquadrar 16:9 → 9:16)
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MODEL = {
  file: 'rvm_mobilenetv3_fp32.onnx',
  url: 'https://github.com/PeterL1n/RobustVideoMatting/releases/download/v1.0.0/rvm_mobilenetv3_fp32.onnx',
  size: 14975696,
  sha256: null, // verificado pelo tamanho
};

let ffmpegPath = () => ({ bin: 'ffmpeg', env: process.env });
function setFfmpeg(fn) { ffmpegPath = fn; }
const spawnFf = (args) => { const { bin, env } = ffmpegPath(); return spawn(bin, args, { env }); };

const even = (n) => Math.max(2, Math.round(n / 2) * 2);

// PNG RGBA mínimo (compressão rápida): para passar fotogramas com transparência ao ffmpeg
const zlib = require('node:zlib');
const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
function crc32(buf) { let c = -1; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function pngRGBA(rgba, w, h) {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (stride + 1)] = 0; rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---------------------------------------------------------------------------
// Modelo
// ---------------------------------------------------------------------------
let downloading = null;
async function ensureModel(dataDir, onProgress) {
  const dir = path.join(dataDir, 'modelos');
  const file = path.join(dir, MODEL.file);
  const st = await fs.promises.stat(file).catch(() => null);
  if (st && st.size === MODEL.size) return file;
  if (downloading) return downloading;
  downloading = (async () => {
    await fs.promises.mkdir(dir, { recursive: true });
    const tmp = file + '.part';
    const res = await fetch(MODEL.url, { redirect: 'follow' });
    if (!res.ok || !res.body) throw new Error(`Não consegui descarregar o modelo de IA (HTTP ${res.status}). Verifica a ligação à internet.`);
    const total = Number(res.headers.get('content-length')) || MODEL.size;
    const out = fs.createWriteStream(tmp);
    let got = 0;
    try {
      for await (const chunk of res.body) {
        got += chunk.length;
        if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
        onProgress?.(Math.min(0.999, got / total));
      }
    } finally { await new Promise((r) => out.end(r)); }
    const size = (await fs.promises.stat(tmp)).size;
    if (size !== MODEL.size) { await fs.promises.rm(tmp, { force: true }); throw new Error('O modelo de IA veio incompleto. Tenta outra vez.'); }
    await fs.promises.rename(tmp, file);
    return file;
  })().finally(() => { downloading = null; });
  return downloading;
}

let ortMod = null;
let sessionP = null;
function ort() { if (!ortMod) ortMod = require('onnxruntime-node'); return ortMod; }
function session(modelFile) {
  if (!sessionP) {
    sessionP = ort().InferenceSession.create(modelFile, {
      executionProviders: ['cpu'],
      intraOpNumThreads: Math.max(1, Math.min(8, os.cpus().length - 1)),
      graphOptimizationLevel: 'all',
    }).catch((e) => { sessionP = null; throw e; });
  }
  return sessionP;
}

/** Recorte fotograma a fotograma (o RVM é recorrente: lembra-se dos fotogramas anteriores) */
class Matter {
  constructor(sess, w, h, dr) {
    const { Tensor } = ort();
    this.sess = sess; this.w = w; this.h = h; this.Tensor = Tensor;
    this.src = new Float32Array(3 * w * h);
    this.dr = new Tensor('float32', new Float32Array([dr]), [1]);
    this.rec = [0, 1, 2, 3].map(() => new Tensor('float32', new Float32Array(1), [1, 1, 1, 1]));
  }
  /** rgb24 (w*h*3) → alfa 0..1 (w*h) */
  async alpha(rgb) {
    const { w, h, src } = this;
    const n = w * h;
    for (let i = 0, j = 0; i < n; i++, j += 3) { src[i] = rgb[j] / 255; src[n + i] = rgb[j + 1] / 255; src[2 * n + i] = rgb[j + 2] / 255; }
    const out = await this.sess.run({
      src: new this.Tensor('float32', src, [1, 3, h, w]),
      r1i: this.rec[0], r2i: this.rec[1], r3i: this.rec[2], r4i: this.rec[3], downsample_ratio: this.dr,
    });
    this.rec = [out.r1o, out.r2o, out.r3o, out.r4o];
    return out.pha.data;
  }
}

/** Lê fotogramas rgb24 de um excerto, já escalados, um a um (com contrapressão) */
function frameReader({ file, start, dur, fps, w, h, signal }) {
  const p = spawnFf(['-v', 'error', '-ss', start.toFixed(4), '-i', file, '-t', dur.toFixed(4), '-an', '-sn', '-r', String(fps),
    '-vf', `scale=${w}:${h}:flags=bicubic`, '-pix_fmt', 'rgb24', '-f', 'image2pipe', '-c:v', 'rawvideo', '-']); // o ffmpeg do Remotion não tem o muxer rawvideo
  const size = w * h * 3;
  let buf = Buffer.alloc(0);
  const queue = [];
  let ended = false, err = '', waiting = null;
  const wake = () => { if (waiting) { const f = waiting; waiting = null; f(); } };
  p.stdout.on('data', (d) => {
    buf = buf.length ? Buffer.concat([buf, d]) : d;
    while (buf.length >= size) { queue.push(buf.subarray(0, size)); buf = buf.subarray(size); }
    if (queue.length > 6) p.stdout.pause();
    wake();
  });
  p.stderr.on('data', (d) => { err += d; });
  p.on('close', () => { ended = true; wake(); });
  p.on('error', (e) => { err += e.message; ended = true; wake(); });
  signal?.addEventListener('abort', () => { try { p.kill(); } catch { /* */ } });
  return {
    async next() {
      for (;;) {
        if (queue.length) { const f = Buffer.from(queue.shift()); if (queue.length < 3) p.stdout.resume(); return f; }
        if (ended) { if (err.trim() && !signal?.aborted) throw new Error(err.trim().split('\n').slice(-2).join('\n')); return null; }
        await new Promise((r) => { waiting = r; });
      }
    },
    kill() { try { p.kill(); } catch { /* */ } },
  };
}

const fileKey = async (file, extra) => {
  const st = await fs.promises.stat(file);
  return crypto.createHash('sha1').update(`${path.resolve(file)}|${st.size}|${st.mtimeMs}|${extra}`).digest('hex').slice(0, 16);
};
const safeBase = (file) => path.basename(file).replace(/\.[^.]+$/, '').replace(/[^\w\-À-ÿ ]+/g, '_').slice(0, 50);

/** Tamanho de processamento: até 1920 no lado maior (qualidade), proporção da fonte */
function procSize(srcW, srcH, maxSide) {
  const s = Math.min(1, maxSide / Math.max(srcW, srcH));
  return { w: even(srcW * s), h: even(srcH * s) };
}

// ---------------------------------------------------------------------------
// Remover o fundo: cópia do excerto com transparência
// ---------------------------------------------------------------------------
async function removeBackground({ dataDir, file, start, dur, fps, srcW, srcH, hasAudio, outDir, onProgress, signal }) {
  const modelFile = await ensureModel(dataDir, (p) => onProgress?.({ stage: 'model', p }));
  await fs.promises.mkdir(outDir, { recursive: true });
  const { w, h } = procSize(srcW || 1920, srcH || 1080, 1920);
  const key = await fileKey(file, `bg1|${start.toFixed(3)}|${dur.toFixed(3)}|${fps}|${w}`);
  const out = path.join(outDir, `${safeBase(file)} (sem fundo ${key.slice(0, 6)}).webm`);
  if (await fs.promises.stat(out).catch(() => null)) return out;
  const tmp = out + '.tmp.webm';
  const sess = await session(modelFile);
  const dr = Math.min(1, 480 / Math.max(w, h)); // recomendado pelo RVM: 0,25 em 1080p, 0,375 em 720p
  const matter = new Matter(sess, w, h, dr);
  const total = Math.max(1, Math.round(dur * fps));
  const enc = spawnFf([
    // fotogramas em PNG (o ffmpeg do Remotion não lê rawvideo de um pipe)
    '-v', 'error', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(fps), '-i', '-',
    ...(hasAudio ? ['-ss', start.toFixed(4), '-t', dur.toFixed(4), '-i', file, '-map', '0:v', '-map', '1:a?', '-c:a', 'libopus', '-b:a', '160k'] : ['-map', '0:v']),
    '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-crf', '22', '-b:v', '0', '-deadline', 'good', '-cpu-used', '4', '-row-mt', '1',
    '-auto-alt-ref', '0', '-shortest', '-f', 'webm', '-y', tmp,
  ]);
  let encErr = '';
  enc.stderr.on('data', (d) => { encErr += d; });
  const encDone = new Promise((resolve, reject) => { enc.on('close', (c) => (c === 0 ? resolve() : reject(new Error(encErr.trim().slice(-400) || 'Erro ao codificar.')))); enc.on('error', reject); });
  const write = (b) => new Promise((resolve) => { if (enc.stdin.write(b)) resolve(); else enc.stdin.once('drain', resolve); });
  const reader = frameReader({ file, start, dur, fps, w, h, signal });
  const rgba = Buffer.alloc(w * h * 4);
  let done = 0;
  try {
    for (;;) {
      if (signal?.aborted) throw new Error('cancelado');
      const rgb = await reader.next();
      if (!rgb) break;
      const a = await matter.alpha(rgb);
      for (let i = 0, j = 0, k = 0; i < a.length; i++, j += 3, k += 4) {
        rgba[k] = rgb[j]; rgba[k + 1] = rgb[j + 1]; rgba[k + 2] = rgb[j + 2];
        const v = a[i];
        rgba[k + 3] = v < 0.03 ? 0 : v > 0.97 ? 255 : Math.round(v * 255);
      }
      await write(pngRGBA(rgba, w, h));
      done++;
      onProgress?.({ stage: 'matting', p: Math.min(0.99, done / total), done, total });
    }
    if (!done) throw new Error('Não consegui ler o vídeo.');
    enc.stdin.end();
    await encDone;
  } catch (e) {
    reader.kill(); try { enc.kill(); } catch { /* */ }
    await fs.promises.rm(tmp, { force: true }).catch(() => {});
    throw e;
  }
  await fs.promises.rename(tmp, out);
  return out;
}

// ---------------------------------------------------------------------------
// Seguir a pessoa: posição (centro e topo) ao longo do excerto, em amostras
// ---------------------------------------------------------------------------
async function trackSubject({ dataDir, file, start, dur, srcW, srcH, sampleFps = 6, onProgress, signal }) {
  const modelFile = await ensureModel(dataDir, (p) => onProgress?.({ stage: 'model', p }));
  const sess = await session(modelFile);
  const { w, h } = procSize(srcW || 1920, srcH || 1080, 512);
  const matter = new Matter(sess, w, h, Math.min(1, 320 / Math.max(w, h)));
  const total = Math.max(1, Math.round(dur * sampleFps));
  const reader = frameReader({ file, start, dur, fps: sampleFps, w, h, signal });
  const samples = [];
  try {
    for (let i = 0; ; i++) {
      if (signal?.aborted) throw new Error('cancelado');
      const rgb = await reader.next();
      if (!rgb) break;
      const a = await matter.alpha(rgb);
      // centro de massa da pessoa, com mais peso na parte de cima (cara e ombros) para o enquadramento
      let sum = 0, sx = 0, sy = 0, top = h;
      const colSum = new Float32Array(w);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const v = a[y * w + x];
          if (v < 0.5) continue;
          colSum[x] += 1;
          if (y < top) top = y;
        }
      }
      // peso extra nas linhas até 35% abaixo do topo da pessoa
      const headEnd = top + 0.35 * (h - top);
      for (let y = top; y < h; y++) {
        const wy = y < headEnd ? 2 : 1;
        for (let x = 0; x < w; x++) {
          const v = a[y * w + x];
          if (v < 0.5) continue;
          sum += wy; sx += wy * x; sy += wy * y;
        }
      }
      const cover = sum ? [...colSum].reduce((s, c) => s + c, 0) / (w * h) : 0;
      samples.push(cover > 0.004
        ? { t: i / sampleFps, cx: (sx / sum + 0.5) / w, cy: (sy / sum + 0.5) / h, top: top / h, cover }
        : { t: i / sampleFps, cx: null, cy: null, top: null, cover: 0 });
      onProgress?.({ stage: 'track', p: Math.min(0.99, (i + 1) / total) });
    }
  } finally { reader.kill(); }
  return samples;
}

module.exports = { setFfmpeg, ensureModel, removeBackground, trackSubject, MODEL };
