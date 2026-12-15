import { chmodSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const files = readdirSync(inDir);
let name = files[0];
for (let i = 0; i < files.length; i++) {
  if (files[i].endsWith('.in')) { name = files[i]; break; }
}
const rows = JSON.parse(readFileSync(inDir + '/' + name, 'utf8'));

const NEEDS_QUOTE = /[,"\n\r]/;
function quote(s) {
  return NEEDS_QUOTE.test(s)
    ? '"' + (s.indexOf('"') === -1 ? s : s.replace(/"/g, '""')) + '"'
    : s;
}
function cell(v) {
  const t = typeof v;
  if (t === 'string') return quote(v);
  if (t === 'number' || t === 'boolean') return '' + v;
  if (v === null) return '';
  const s = JSON.stringify(v); // array; its text holds no literal LF/CR
  if (s.indexOf('"') !== -1) return '"' + s.replace(/"/g, '""') + '"';
  return s.indexOf(',') === -1 ? s : '"' + s + '"';
}

// Column names are interned in a tree keyed by each path segment, so a
// repeated shape never rebuilds or rehashes its dotted path strings; the
// flat colIndex map (null prototype, so __proto__/constructor are plain
// keys) only resolves a node the first time it is a leaf, which also makes
// a dotted key and the same nested path share one column.
const colIndex = Object.create(null);
const colNames = [];
const rowsIdx = new Array(rows.length);
const rowsVal = new Array(rows.length);
const root = { kids: Object.create(null), ci: -1, path: '' };

function walk(obj, node, idx, val) {
  const kids = node.kids;
  for (const k in obj) {
    let child = kids[k];
    if (child === undefined) {
      child = {
        kids: Object.create(null),
        ci: -1,
        path: node.path === '' ? k : node.path + '.' + k,
      };
      kids[k] = child;
    }
    const v = obj[k];
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
      walk(v, child, idx, val);
    } else {
      let ci = child.ci;
      if (ci === -1) {
        ci = colIndex[child.path];
        if (ci === undefined) {
          ci = colNames.length;
          colIndex[child.path] = ci;
          colNames.push(child.path);
        }
        child.ci = ci;
      }
      idx.push(ci);
      val.push(cell(v));
    }
  }
}

for (let r = 0; r < rows.length; r++) {
  const idx = [];
  const val = [];
  walk(rows[r], root, idx, val);
  rowsIdx[r] = idx;
  rowsVal[r] = val;
}

const sorted = colNames.slice().sort();
const rank = new Array(colNames.length);
for (let i = 0; i < sorted.length; i++) rank[colIndex[sorted[i]]] = i;
for (let r = 0; r < rows.length; r++) {
  const idx = rowsIdx[r];
  for (let j = 0; j < idx.length; j++) idx[j] = rank[idx[j]];
}

const C = sorted.length;
const header = new Array(C);
for (let i = 0; i < C; i++) header[i] = quote(sorted[i]);
const parts = [header.join(','), '\n'];
const dense = new Array(C).fill('');
for (let r = 0; r < rows.length; r++) {
  const idx = rowsIdx[r];
  const val = rowsVal[r];
  if (idx.length === 0) {
    parts.push(','.repeat(Math.max(0, C - 1)), '\n');
  } else if (C > idx.length * 6) {
    // Sparse row in a wide table: sort its few cells by column and emit
    // comma runs instead of joining a mostly-empty dense row.
    for (let a = 1; a < idx.length; a++) {
      const iv = idx[a];
      const vv = val[a];
      let b = a - 1;
      while (b >= 0 && idx[b] > iv) {
        idx[b + 1] = idx[b];
        val[b + 1] = val[b];
        b--;
      }
      idx[b + 1] = iv;
      val[b + 1] = vv;
    }
    let line = '';
    let pos = 0;
    for (let t = 0; t < idx.length; t++) {
      line += ','.repeat(idx[t] - pos) + val[t];
      pos = idx[t];
    }
    parts.push(line + ','.repeat(C - 1 - pos), '\n');
  } else {
    for (let j = 0; j < idx.length; j++) dense[idx[j]] = val[j];
    parts.push(dense.join(','), '\n');
    for (let j = 0; j < idx.length; j++) dense[idx[j]] = '';
  }
}

const outPath = outDir + '/' + name.slice(0, -3) + '.out';
writeFileSync(outPath, parts.join(''));
chmodSync(outPath, 0o644);
