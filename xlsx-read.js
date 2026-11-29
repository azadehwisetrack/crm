// Reads spreadsheets without any library: .xlsx/.xlsm (Excel 2007+), .xls (Excel 97-2003) and .csv.
// readTable(arrayBuffer) -> { sheets: [{ name, rows: [[cell...]] }] }  (cells: string | number | boolean | null)
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const unxml = (s) => s.replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/[0-9]/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
const trimRows = (rows) => { while (rows.length && rows[rows.length - 1].every((c) => c === null || c === '')) rows.pop(); return rows; };

// ---------- .xlsx
async function inflateRaw(u8) {
  const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
function zipEntries(b) {
  let e = b.length - 22;
  while (e >= 0 && u32(b, e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('فایل اکسل معتبر نیست (ساختار ZIP پیدا نشد).');
  const count = u16(b, e + 10); let p = u32(b, e + 16);
  const out = new Map();
  for (let i = 0; i < count; i++) {
    if (u32(b, p) !== 0x02014b50) break;
    const method = u16(b, p + 10), csize = u32(b, p + 20), nlen = u16(b, p + 28), xlen = u16(b, p + 30), clen = u16(b, p + 32), off = u32(b, p + 42);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nlen));
    out.set(name, { method, csize, off });
    p += 46 + nlen + xlen + clen;
  }
  return out;
}
async function zipRead(b, entries, name) {
  const en = entries.get(name);
  if (!en) return null;
  const start = en.off + 30 + u16(b, en.off + 26) + u16(b, en.off + 28);
  const raw = b.subarray(start, start + en.csize);
  return new TextDecoder().decode(en.method === 0 ? raw : await inflateRaw(raw));
}
async function readXlsx(b) {
  const entries = zipEntries(b);
  const wb = await zipRead(b, entries, 'xl/workbook.xml');
  if (!wb) throw new Error('فایل اکسل معتبر نیست (workbook پیدا نشد).');
  const rels = await zipRead(b, entries, 'xl/_rels/workbook.xml.rels') || '';
  const target = {};
  for (const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) { const id = /Id="([^"]*)"/.exec(m[1]), t = /Target="([^"]*)"/.exec(m[1]); if (id && t) target[id[1]] = t[1]; }
  const sst = [];
  const sstXml = await zipRead(b, entries, 'xl/sharedStrings.xml');
  if (sstXml) for (const m of sstXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
    const body = m[1].replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
    sst.push(unxml([...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join('')));
  }
  const sheets = [];
  for (const m of wb.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const name = /name="([^"]*)"/.exec(m[1]), rid = /r:id="([^"]*)"/.exec(m[1]);
    if (!name || !rid || !target[rid[1]]) continue;
    const t = target[rid[1]];
    const xml = await zipRead(b, entries, t.startsWith('/') ? t.slice(1) : 'xl/' + t);
    if (xml == null) continue;
    const rows = [];
    for (const c of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1], inner = c[2] || '';
      const ref = /\br="([A-Z]+)(\d+)"/.exec(attrs); if (!ref) continue;
      const type = (/\bt="([^"]*)"/.exec(attrs) || [])[1];
      const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner);
      let val = null;
      if (type === 'inlineStr') val = unxml([...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(''));
      else if (v) {
        const raw = unxml(v[1]);
        if (type === 's') val = sst[Number(raw)] ?? '';
        else if (type === 'str' || type === 'd') val = raw;
        else if (type === 'b') val = raw === '1';
        else if (type === 'e') val = null;
        else val = raw === '' ? null : Number(raw);
      }
      const r = Number(ref[2]) - 1, col = colIndex(ref[1]);
      (rows[r] ||= [])[col] = val;
    }
    for (let i = 0; i < rows.length; i++) { rows[i] = rows[i] || []; for (let j = 0; j < rows[i].length; j++) if (rows[i][j] === undefined) rows[i][j] = null; }
    sheets.push({ name: unxml(name[1]), rows: trimRows(rows) });
  }
  return { sheets };
}

// ---------- .xls (OLE2 compound file + BIFF8)
function cfbStream(b, wanted) {
  const sig = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  if (!sig.every((x, i) => b[i] === x)) throw new Error('فایل اکسل معتبر نیست.');
  const ss = 1 << u16(b, 30), mss = 1 << u16(b, 32), cutoff = u32(b, 56);
  const sec = (i) => b.subarray(512 + i * ss > b.length ? b.length : 512 + i * ss, 512 + (i + 1) * ss);
  const fatSecs = [];
  for (let i = 0; i < 109; i++) { const s = u32(b, 76 + i * 4); if (s < 0xfffffffa) fatSecs.push(s); }
  let di = u32(b, 68);
  while (di < 0xfffffffa) { const d = sec(di); for (let i = 0; i < ss / 4 - 1; i++) { const s = u32(d, i * 4); if (s < 0xfffffffa) fatSecs.push(s); } di = u32(d, ss - 4); }
  const fat = [];
  for (const s of fatSecs) { const d = sec(s); for (let i = 0; i < ss / 4; i++) fat.push(u32(d, i * 4)); }
  const chain = (start, table) => { const out = []; let s = start; let guard = 0; while (s < 0xfffffffa && guard++ < 1e6) { out.push(s); s = table[s]; } return out; };
  const readChain = (start) => { const parts = chain(start, fat).map(sec); const total = parts.reduce((n, p) => n + p.length, 0); const o = new Uint8Array(total); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; };
  const dir = readChain(u32(b, 48));
  const entries = [];
  for (let i = 0; i + 128 <= dir.length; i += 128) {
    const nlen = u16(dir, i + 64);
    const name = new TextDecoder('utf-16le').decode(dir.subarray(i, i + Math.max(0, nlen - 2)));
    entries.push({ name, type: dir[i + 66], start: u32(dir, i + 116), size: u32(dir, i + 120) });
  }
  const root = entries.find((e) => e.type === 5);
  const entry = entries.find((e) => e.type === 2 && wanted.includes(e.name));
  if (!entry) throw new Error('فایل اکسل معتبر نیست (شیت‌ها پیدا نشد).');
  if (entry.size >= cutoff) return readChain(entry.start).subarray(0, entry.size);
  const mini = readChain(root.start);
  const miniFat = []; for (const s of chain(u32(b, 60), fat)) { const d = sec(s); for (let i = 0; i < ss / 4; i++) miniFat.push(u32(d, i * 4)); }
  const parts = chain(entry.start, miniFat).map((i) => mini.subarray(i * mss, (i + 1) * mss));
  const o = new Uint8Array(parts.length * mss); let k = 0; for (const p of parts) { o.set(p, k); k += mss; }
  return o.subarray(0, entry.size);
}
const f64 = (b, o) => new DataView(b.buffer, b.byteOffset + o, 8).getFloat64(0, true);
function rk(v) {
  let n;
  if (v & 2) n = v >> 2;
  else { const buf = new DataView(new ArrayBuffer(8)); buf.setUint32(4, (v & 0xfffffffc) >>> 0, true); buf.setUint32(0, 0, true); n = buf.getFloat64(0, true); }
  return v & 1 ? n / 100 : n;
}
function readXls(b) {
  const wb = cfbStream(b, ['Workbook', 'Book']);
  const recs = [];
  for (let p = 0; p + 4 <= wb.length;) { const type = u16(wb, p), len = u16(wb, p + 2); recs.push({ type, data: wb.subarray(p + 4, p + 4 + len), pos: p }); p += 4 + len; }
  // shared strings (with CONTINUE records)
  const sst = [];
  const sstIdx = recs.findIndex((r) => r.type === 0x00fc);
  if (sstIdx >= 0) {
    const chunks = [recs[sstIdx].data];
    for (let i = sstIdx + 1; i < recs.length && recs[i].type === 0x003c; i++) chunks.push(recs[i].data);
    let ci = 0, pos = 8;
    const unique = u32(chunks[0], 4);
    const ensure = () => { while (ci < chunks.length && pos >= chunks[ci].length) { ci++; pos = 0; return true; } return false; };
    const byte = () => { if (pos >= chunks[ci].length) { ci++; pos = 0; } return chunks[ci][pos++]; };
    for (let n = 0; n < unique && ci < chunks.length; n++) {
      if (pos >= chunks[ci].length) { ci++; pos = 0; }
      if (ci >= chunks.length) break;
      const cch = byte() | (byte() << 8); const flags = byte();
      let wide = flags & 1; const rich = (flags & 8) ? (byte() | (byte() << 8)) : 0; const ext = (flags & 4) ? (byte() | (byte() << 8) | (byte() << 16) | (byte() << 24)) >>> 0 : 0;
      let s = '';
      for (let k = 0; k < cch; k++) {
        if (pos >= chunks[ci].length) { ci++; pos = 0; wide = chunks[ci][pos++] & 1; }
        if (wide) { const lo = byte(), hi = byte(); s += String.fromCharCode(lo | (hi << 8)); } else s += String.fromCharCode(byte());
      }
      for (let k = 0; k < rich * 4 + ext; k++) byte();
      sst.push(s);
    }
    void ensure;
  }
  const shortStr = (d, o) => { const cch = u16(d, o), fl = d[o + 2]; return fl & 1 ? new TextDecoder('utf-16le').decode(d.subarray(o + 3, o + 3 + cch * 2)) : String.fromCharCode(...d.subarray(o + 3, o + 3 + cch)); };
  const sheetsInfo = [];
  for (const r of recs) if (r.type === 0x0085) {
    const d = r.data, cch = d[6], fl = d[7];
    const name = fl & 1 ? new TextDecoder('utf-16le').decode(d.subarray(8, 8 + cch * 2)) : String.fromCharCode(...d.subarray(8, 8 + cch));
    if (d[5] === 0) sheetsInfo.push({ name, pos: u32(d, 0) });
  }
  const byPos = new Map(recs.map((r, i) => [r.pos, i]));
  const sheets = [];
  for (const sh of sheetsInfo) {
    const rows = []; const set = (r, c, v) => { (rows[r] ||= [])[c] = v; };
    let pendingFormula = null;
    for (let i = byPos.get(sh.pos) + 1; i < recs.length; i++) {
      const { type, data: d } = recs[i];
      if (type === 0x000a) break;
      if (type === 0x00fd) set(u16(d, 0), u16(d, 2), sst[u32(d, 6)] ?? '');
      else if (type === 0x0203) set(u16(d, 0), u16(d, 2), f64(d, 6));
      else if (type === 0x027e) set(u16(d, 0), u16(d, 2), rk(u32(d, 6)));
      else if (type === 0x00bd) { const r = u16(d, 0), c0 = u16(d, 2), n = (d.length - 6) / 6; for (let k = 0; k < n; k++) set(r, c0 + k, rk(u32(d, 4 + k * 6 + 2))); }
      else if (type === 0x0204) set(u16(d, 0), u16(d, 2), shortStr(d, 6));
      else if (type === 0x0205) { if (d[7] === 0) set(u16(d, 0), u16(d, 2), !!d[6]); }
      else if (type === 0x0006) { if (d[12] === 0xff && d[13] === 0xff) pendingFormula = [u16(d, 0), u16(d, 2), d[6]]; else set(u16(d, 0), u16(d, 2), f64(d, 6)); }
      else if (type === 0x0207 && pendingFormula) { set(pendingFormula[0], pendingFormula[1], shortStr(d, 0)); pendingFormula = null; }
    }
    for (let i = 0; i < rows.length; i++) { rows[i] = rows[i] || []; for (let j = 0; j < rows[i].length; j++) if (rows[i][j] === undefined) rows[i][j] = null; }
    sheets.push({ name: sh.name, rows: trimRows(rows) });
  }
  return { sheets };
}

// ---------- .csv (UTF-8, or the Windows-1256 "CSV" that Persian Excel writes)
function decodeText(u8) {
  if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8.subarray(2));
  if (u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) return new TextDecoder().decode(u8.subarray(3));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch { return new TextDecoder('windows-1256').decode(u8); }
}
function readCsv(u8) {
  const text = decodeText(u8);
  const first = text.split(/\r?\n/, 1)[0] || '';
  const delim = [',', ';', '\t'].map((d) => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return { sheets: [{ name: 'CSV', rows: trimRows(rows.map((r) => r.map((c) => (c === '' ? null : c)))) }] };
}

export async function readTable(buffer) {
  const b = new Uint8Array(buffer);
  if (b[0] === 0x50 && b[1] === 0x4b) return readXlsx(b);                                 // PK  = .xlsx / .xlsm
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return readXls(b); // OLE2 = .xls
  return readCsv(b);
}
