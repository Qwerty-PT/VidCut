// Estilos de edição automática: ficheiros Markdown com cabeçalho (nome, descricao).
// Incluídos na app em estilos/ (só leitura) e do utilizador na pasta de dados (estilos/).
// Um estilo do utilizador com o mesmo id substitui o incluído.
const fs = require('node:fs/promises');
const path = require('node:path');

/** id a partir de um nome: "Reel dinâmico" → "reel-dinamico" */
function slugify(name) {
  return String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'estilo';
}

/** Lê o cabeçalho --- nome: … descricao: … --- */
function parseStyle(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  const meta = {};
  if (m) for (const line of m[1].split(/\r?\n/)) {
    const kv = /^(\w+)\s*:\s*(.*)$/.exec(line.trim());
    if (kv) meta[kv[1].toLowerCase()] = kv[2].trim();
  }
  return { nome: meta.nome || '', descricao: meta.descricao || '', corpo: m ? text.slice(m[0].length) : text };
}

function createStyles({ builtinDir, userDir }) {
  const readDir = async (dir, builtin) => {
    const out = [];
    for (const f of await fs.readdir(dir).catch(() => [])) {
      if (!f.endsWith('.md')) continue;
      const text = await fs.readFile(path.join(dir, f), 'utf8').catch(() => null);
      if (text === null) continue;
      const id = f.slice(0, -3);
      const s = parseStyle(text);
      out.push({ id, nome: s.nome || id, descricao: s.descricao, builtin, texto: text });
    }
    return out;
  };

  async function list() {
    const [b, u] = await Promise.all([readDir(builtinDir, true), readDir(userDir, false)]);
    const byId = new Map(b.map((s) => [s.id, s]));
    for (const s of u) byId.set(s.id, { ...s, substitui: byId.has(s.id) });
    return [...byId.values()].sort((a, c) => a.nome.localeCompare(c.nome, 'pt'));
  }

  /** Procura por id ou por nome (sem acentos nem maiúsculas) */
  async function find(q) {
    const all = await list();
    const k = slugify(q);
    return all.find((s) => s.id === k) || all.find((s) => slugify(s.nome) === k)
      || all.find((s) => slugify(s.nome).includes(k) || s.id.includes(k)) || null;
  }

  /** Grava um estilo do utilizador; se o texto não tiver cabeçalho, acrescenta-o */
  async function save(nameOrId, text) {
    let body = String(text || '').trim();
    if (!body) throw new Error('O estilo está vazio.');
    if (body.length > 20000) throw new Error('O estilo é demasiado longo (máximo 20 000 caracteres).');
    let meta = parseStyle(body);
    if (!/^---\r?\n/.test(body)) {
      body = `---\nnome: ${String(nameOrId).trim()}\ndescricao: \n---\n\n${body}`;
      meta = parseStyle(body);
    }
    let id = slugify(meta.nome || nameOrId);
    // mesmo nome que um incluído (cujo ficheiro pode ter outro id): fica com o id dele, para o substituir
    const twin = (await readDir(builtinDir, true)).find((b) => slugify(b.nome) === id);
    if (twin) id = twin.id;
    await fs.mkdir(userDir, { recursive: true });
    await fs.writeFile(path.join(userDir, `${id}.md`), body + '\n', 'utf8');
    return { id, nome: meta.nome || id };
  }

  async function remove(id) {
    const f = path.join(userDir, `${slugify(id)}.md`);
    await fs.rm(f, { force: true });
    return true;
  }

  return { list, find, save, remove };
}

module.exports = { createStyles, parseStyle, slugify };
