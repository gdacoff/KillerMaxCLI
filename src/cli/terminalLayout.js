import { stripVTControlCharacters } from 'node:util';
import { colorEnabled, RESET } from './ui.js';

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
export const graphemes = text => Array.from(segmenter.segment(String(text)), x => x.segment);
export function cellWidth(cluster) {
  if (!cluster) return 0;
  // Legacy Windows console hosts can render combining marks and joiners as
  // separate cells. Keep this reserve only on Windows; modern hosts may leave a little slack.
  const extra = process.platform==='win32' ? Array.from(cluster).filter(c=>/[\p{Mark}\p{Cf}]/u.test(c)).length : 0;
  if (/^[\p{Mark}\p{Cf}]+$/u.test(cluster)) return extra;
  if (/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(cluster)) {
    // Windows ConPTY/legacy consoles can paint ZWJ emoji as separate glyphs.
    // Budget conservatively to keep the footer intact regardless of the font.
    const symbols=Array.from(cluster).filter(c=>/\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}/u.test(c)).length;
    return Math.max(2,symbols*2)+extra;
  }
  const n = cluster.codePointAt(0);
  return n >= 0x1100 && (n <= 0x115f || n === 0x2329 || n === 0x232a ||
    (n >= 0x2e80 && n <= 0xa4cf) || (n >= 0xac00 && n <= 0xd7a3) ||
    (n >= 0xf900 && n <= 0xfaff) || (n >= 0xfe10 && n <= 0xfe6f) ||
    (n >= 0xff00 && n <= 0xff60) || (n >= 0xffe0 && n <= 0xffe6) ||
    (n >= 0x20000 && n <= 0x3fffd)) ? 2+extra : 1+extra;
}

// External text must never reposition the terminal or ring its bell.
// Preserve only harmless SGR styling, and only if colors are enabled.
export function cleanText(text, color = false) {
  const clean = s => stripVTControlCharacters(s).replace(/\r\n?/g, '\n')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, '');
  return color ? String(text).split(/(\x1b\[[0-9;:]*m)/).map((part,i) => i % 2 ? part : clean(part)).join('') : clean(String(text));
}
export function displayWidth(text) {
  return graphemes(cleanText(text)).reduce((n,g) => n + (g === '\t' ? 4 : g === '\n' ? 0 : cellWidth(g)), 0);
}
export function clipLine(text, cols, { color = colorEnabled(), ellipsis = true } = {}) {
  const value = cleanText(text, color).replace(/\n/g, ' ').replace(/\t/g,'    ');
  const cap = Math.max(0, Math.floor(cols));
  const clipped = displayWidth(value) > cap;
  const limit = Math.max(0, cap - (clipped && ellipsis ? 1 : 0));
  let used = 0, out = '', done = false;
  for (const [i, part] of value.split(/(\x1b\[[0-9;:]*m)/).entries()) {
    if (i % 2) { if (!done) out += part; continue; }
    for (const g of graphemes(part)) {
      if (used + cellWidth(g) > limit) { done = true; break; }
      out += g; used += cellWidth(g);
    }
    if (done) break;
  }
  if (clipped && ellipsis && cap) out += '…';
  return color && out.includes('\x1b') ? out + RESET : out;
}

export function inputViewport(prompt, line, cursor, cols) {
  const text = cleanText(line).replace(/\n/g,' ').replace(/\t/g,' ');
  const before = cleanText(String(line).slice(0,cursor)).replace(/\n/g,' ').replace(/\t/g,' ');
  const prefix = clipLine(prompt, Math.max(0,cols-2));
  const available = Math.max(1,cols - displayWidth(prefix));
  const clusters = graphemes(text);
  let index = 0, consumed = 0;
  while (index < clusters.length && consumed + clusters[index].length <= before.length) consumed += clusters[index++].length;
  let start = 0;
  let endWidth=clusters.slice(0,index).reduce((n,g)=>n+cellWidth(g),0);
  while (start < index && endWidth > available - 1 - (start > 0 ? 1 : 0)) endWidth-=cellWidth(clusters[start++]);
  const lead = start > 0 && available > 1 ? '\u2039' : '';
  const shown = clipLine(lead + clusters.slice(start).join(''),available,{color:false,ellipsis:false});
  return { text:prefix + shown, cursorCol: Math.min(cols+1,displayWidth(prefix+lead)+endWidth+1) };
}

// Wrap a log stream explicitly at the safe width. Track columns across
// chunks, including wide glyphs; never depend on readline's implicit wrapping.
export function layoutLog(text, cols, startColumn = 0, color = colorEnabled()) {
  const width = Math.max(1,cols);
  let column = Math.max(0, Math.min(startColumn,width)), rows = 0, out = '';
  for (const [i,part] of cleanText(text,color).split(/(\x1b\[[0-9;:]*m)/).entries()) {
    if (i % 2) { out += part; continue; }
    for (const g of graphemes(part)) {
      if (g === '\n') { out += '\r\n'; rows++; column = 0; continue; }
      if (g === '\t') {
        const spaces = 4-column%4;
        for (let j=0;j<spaces;j++) {
          if (column >= width) { out+='\r\n'; rows++; column=0; }
          out+=' '; column++;
        }
        continue;
      }
      const cells = cellWidth(g);
      if (cells > width) continue;
      if (column + cells > width) { out += '\r\n'; rows++; column=0; }
      out+=g; column+=cells;
    }
  }
  return { text:out, rows, column };
}

export function dockWriter(rows,cols,stream=process.stdout) {
  return text => {
    const match = /^\x1b\[(\d+);1H\x1b\[2K([\s\S]*)$/.exec(text);
    if (match) {
      const row = Number(match[1]);
      if (row < 1 || row > rows) return;
      stream.write('\x1b['+row+';1H\x1b[2K'+clipLine(match[2],cols,{color:colorEnabled(stream)}));
    } else stream.write(text);
  };
}

