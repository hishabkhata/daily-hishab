// Daily Hishab — a small writer of Excel files (.xlsx). No library: an .xlsx is a zip of a few XML files.
// Works with no connection. Used by export.js; nothing here knows about the book or the page.
//
// workbook(sheets) → Promise<Uint8Array>
//   sheets: [{ name, rows, freeze, filter, widths }]
//     rows   : an array of rows; a row is an array of cells
//     cell   : null / '' (empty) · a string · a number · or { v, s } where s is a style:
//                'h' column header · 'b' bold · 't' title · 'u' muted note · 'm' money (#,##0.00) · 'M' money, bold ·
//                'n' whole number · 'd' date (v = 'YYYY-MM-DD') · 'p' percent text
//     freeze : rows kept in view at the top (1 = the header row)
//     filter : true = filter buttons on the header row (row `freeze`)
//     widths : column widths in characters; worked out from the cells when left out
const enc = new TextEncoder();
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
async function deflate(u8) {
  if (typeof CompressionStream === 'undefined') return null;
  try { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch (e) { return null; }
}
// files: [{ name, data: Uint8Array }] → one zip. Each file is deflated where the browser can, stored as it is otherwise.
export async function zip(files, now = new Date()) {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), date = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [], central = []; let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), raw = f.data, crc = crc32(raw); let body = await deflate(raw), method = 8;
    if (!body || body.length >= raw.length) { body = raw; method = 0; }
    const common = (v, at) => { v.setUint16(at, 20, true); v.setUint16(at + 2, 0x0800, true); v.setUint16(at + 4, method, true); v.setUint16(at + 6, time, true); v.setUint16(at + 8, date, true); v.setUint32(at + 10, crc, true); v.setUint32(at + 14, body.length, true); v.setUint32(at + 18, raw.length, true); v.setUint16(at + 22, name.length, true); };
    const lh = new DataView(new ArrayBuffer(30)); lh.setUint32(0, 0x04034b50, true); common(lh, 4);
    const ch = new DataView(new ArrayBuffer(46)); ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); common(ch, 6); ch.setUint32(42, off, true);
    parts.push(new Uint8Array(lh.buffer), name, body); central.push(new Uint8Array(ch.buffer), name); off += 30 + name.length + body.length;
  }
  const csize = central.reduce((a, x) => a + x.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, off, true);
  const all = parts.concat(central, [new Uint8Array(end.buffer)]), out = new Uint8Array(all.reduce((a, x) => a + x.length, 0)); let p = 0;
  all.forEach(x => { out.set(x, p); p += x.length; });
  return out;
}

const esc = s => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const colName = i => { let s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
// 'YYYY-MM-DD' → the day number Excel uses (1 = 1 Jan 1900); null when it is not a date
export const serial = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || '')); if (!m || +m[1] < 1900) return null; return Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000); };
// a tab's name: at most 31 characters, none of  [ ] : * ? / \  , not empty, no two the same
export function tabNames(names) {
  const used = {}; return names.map((n, i) => { let s = String(n || '').replace(/[[\]:*?/\\]/g, ' ').replace(/^'+|'+$/g, '').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Sheet' + (i + 1), base = s, k = 2;
    while (used[s.toLowerCase()]) { const tail = ' (' + k++ + ')'; s = base.slice(0, 31 - tail.length) + tail; } used[s.toLowerCase()] = 1; return s; });
}
const STYLE = { h: 1, m: 2, M: 3, d: 4, t: 5, u: 6, b: 7, n: 8, p: 9 };
const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/></numFmts>' +
  '<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF6B7280"/><name val="Calibri"/></font></fonts>' +
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE6F4EE"/><bgColor indexed="64"/></patternFill></fill></fills>' +
  '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF9CA3AF"/></bottom><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="10">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +                                                         // 0 plain
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +             // 1 h  header
  '<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +                                   // 2 m  money
  '<xf numFmtId="4" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>' +                     // 3 M  money, bold
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"><alignment horizontal="left"/></xf>' + // 4 d  date
  '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +                                           // 5 t  title
  '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +                                           // 6 u  muted
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +                                           // 7 b  bold
  '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +                                   // 8 n  whole number
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"><alignment horizontal="right"/></xf>' +                      // 9 p  text at the right (a percent)
  '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

function sheetXml(sh) {
  const rows = sh.rows || [], w = (sh.widths || []).slice(), auto = !sh.widths; let ncol = 0, body = '';
  rows.forEach((row, r) => {
    let cells = '';
    (row || []).forEach((cell, c) => {
      const o = cell !== null && typeof cell === 'object' ? cell : { v: cell }, v = o.v, s = STYLE[o.s] || 0, ref = colName(c) + (r + 1), st = s ? ' s="' + s + '"' : '';
      if (v === null || v === undefined || v === '') return;
      ncol = Math.max(ncol, c + 1);
      let len;
      if (o.s === 'd' && serial(v) !== null) { cells += '<c r="' + ref + '"' + st + '><v>' + serial(v) + '</v></c>'; len = 10; }
      else if (typeof v === 'number' && isFinite(v)) { cells += '<c r="' + ref + '"' + st + '><v>' + v + '</v></c>'; len = (o.s === 'm' || o.s === 'M' ? Math.abs(v).toFixed(2).length * 1.3 + 1 : String(v).length) + (o.s === 'M' ? 1 : 0); }
      else { const t = String(v); cells += '<c r="' + ref + '"' + (o.s === 'd' ? '' : st) + ' t="inlineStr"><is><t xml:space="preserve">' + esc(t) + '</t></is></c>'; len = o.s === 't' || o.s === 'u' ? 0 : t.length * (o.s === 'h' || o.s === 'b' ? 1.15 : 1); }
      if (auto) w[c] = Math.max(w[c] || 0, len);
    });
    if (cells) body += '<row r="' + (r + 1) + '">' + cells + '</row>';
  });
  let cols = ''; for (let c = 0; c < ncol; c++) cols += '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + Math.max(8, Math.min(60, Math.ceil((w[c] || 8) + 2))) + '" customWidth="1"/>';
  const fz = Math.max(0, sh.freeze | 0);
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0">' + (fz ? '<pane ySplit="' + fz + '" topLeftCell="A' + (fz + 1) + '" activePane="bottomLeft" state="frozen"/>' : '') + '</sheetView></sheetViews>' +
    '<sheetFormatPr defaultRowHeight="15"/>' + (cols ? '<cols>' + cols + '</cols>' : '') + '<sheetData>' + body + '</sheetData>' +
    (sh.filter && fz && ncol && rows.length > fz ? '<autoFilter ref="A' + fz + ':' + colName(ncol - 1) + rows.length + '"/>' : '') + '</worksheet>';
}
export async function workbook(sheets, now = new Date()) {
  const names = tabNames(sheets.map(s => s.name)), X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const files = [
    ['[Content_Types].xml', X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      names.map((n, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>'],
    ['_rels/.rels', X + '<Relationships xmlns="' + P + '"><Relationship Id="rId1" Type="' + R + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', X + '<workbook xmlns="' + M + '" xmlns:r="' + R + '"><bookViews><workbookView/></bookViews><sheets>' + names.map((n, i) => '<sheet name="' + esc(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', X + '<Relationships xmlns="' + P + '">' + names.map((n, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + R + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') +
      '<Relationship Id="rId' + (names.length + 1) + '" Type="' + R + '/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', STYLES]
  ].concat(sheets.map((s, i) => ['xl/worksheets/sheet' + (i + 1) + '.xml', sheetXml(s)]));
  return zip(files.map(f => ({ name: f[0], data: enc.encode(f[1]) })), now);
}
