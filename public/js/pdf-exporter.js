// @ts-check
// BloomDay pure-JS standards-compliant %PDF-1.4 A4 exporter (zero external deps, Node-safe).
import { isNativeApp, saveFileNative, shareFileNative } from './native-bridge.js';

const A4_PT_W = 595.28, A4_PT_H = 841.89, CANVAS_W = 1240, CANVAS_H = 1754;
const enc = new TextEncoder();
const FONT = `'Noto Sans Arabic','Cairo','Segoe UI',Tahoma,Arial,sans-serif`;
const THEMES = {
  rose: { bg: '#FFFDFD', card: '#FFFFFF', border: '#E4CBD3', accent: '#7B3F52', soft: '#F7E5EA', ink: '#3A232D', muted: '#6F505B', dot: '#D99AA8' },
  sage: { bg: '#FBFDFB', card: '#FFFFFF', border: '#C9D9C7', accent: '#3F6346', soft: '#E8F2E7', ink: '#253528', muted: '#516754', dot: '#8BB08E' },
  lavender: { bg: '#FCFAFE', card: '#FFFFFF', border: '#D9CBE6', accent: '#5A3F7A', soft: '#EFE7F6', ink: '#2F233B', muted: '#635174', dot: '#B296CF' },
  'ink-saver': { bg: '#FFFFFF', card: '#FFFFFF', border: '#C8C8C8', accent: '#2E2E2E', soft: '#F2F2F2', ink: '#1E1E1E', muted: '#5A5A5A', dot: '#777777' }
};

/** @param {Uint8Array[]} parts */
function concatBytes(parts) {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.byteLength, 0));
  let pos = 0;
  for (const p of parts) { out.set(p, pos); pos += p.byteLength; }
  return out;
}

/**
 * Wraps raw JPEG bytes into a single-page A4 %PDF-1.4 binary with exact xref byte offsets.
 * @param {Uint8Array|ArrayBuffer} jpegInput
 * @param {number} [widthPx=1240]
 * @param {number} [heightPx=1754]
 */
export function buildPdfFromJpegBytes(jpegInput, widthPx = CANVAS_W, heightPx = CANVAS_H) {
  const jpegBytes = jpegInput instanceof Uint8Array ? jpegInput : jpegInput instanceof ArrayBuffer ? new Uint8Array(jpegInput) : null;
  if (!jpegBytes || jpegBytes.byteLength < 4 || jpegBytes[0] !== 0xFF || jpegBytes[1] !== 0xD8) {
    throw new Error('Invalid JPEG bytes (missing SOI marker FF D8)');
  }
  const w = Math.max(1, Math.round(Number(widthPx) || CANVAS_W));
  const h = Math.max(1, Math.round(Number(heightPx) || CANVAS_H));
  const scale = Math.min(A4_PT_W / w, A4_PT_H / h);
  const contentBytes = enc.encode(`q\n${(w * scale).toFixed(2)} 0 0 ${(h * scale).toFixed(2)} ${((A4_PT_W - w * scale) / 2).toFixed(2)} ${((A4_PT_H - h * scale) / 2).toFixed(2)} cm\n/Im0 Do\nQ\n`);
  /** @type {Uint8Array[]} */ const chunks = [];
  let cursor = 0;
  const push = (b) => { chunks.push(b); cursor += b.byteLength; };
  const pushStr = (s) => push(enc.encode(s));
  push(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x34, 0x0A, 0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));
  const offsets = [0];
  offsets.push(cursor); pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  offsets.push(cursor); pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  offsets.push(cursor); pushStr(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_PT_W} ${A4_PT_H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`);
  offsets.push(cursor); pushStr(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.byteLength} >>\nstream\n`);
  push(jpegBytes); pushStr('\nendstream\nendobj\n');
  offsets.push(cursor); pushStr(`5 0 obj\n<< /Length ${contentBytes.byteLength} >>\nstream\n`);
  push(contentBytes); pushStr('endstream\nendobj\n');
  const xrefStart = cursor;
  pushStr(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (let i = 1; i < offsets.length; i++) pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);
  return concatBytes(chunks);
}

/** @param {Uint8Array} bytes */
function uint8ToBase64(bytes) {
  const parts = [];
  for (let i = 0; i < bytes.byteLength; i += 0x8000) parts.push(String.fromCharCode(...bytes.subarray(i, Math.min(i + 0x8000, bytes.byteLength))));
  return btoa(parts.join(''));
}

/** @param {CanvasRenderingContext2D} ctx */
function box(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}

const itemText = (it) => (it && typeof it === 'object') ? String(it.text || it.t || it.title || it.label || '').trim() : String(it ?? '').trim();

/** @param {CanvasRenderingContext2D} ctx */
function wrapText(ctx, text, x, y, maxW, lineH, maxLines = 3) {
  let line = '', row = 0;
  for (const word of String(text || '').split(/\s+/).filter(Boolean)) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y + row * lineH, maxW);
      if (++row >= maxLines) return y + row * lineH;
      line = word;
    } else line = test;
  }
  if (line) { ctx.fillText(line, x, y + row * lineH, maxW); row++; }
  return y + Math.max(1, row) * lineH;
}

/**
 * Renders planner template data onto a 1240×1754 (150 DPI A4) canvas with Arabic RTL shaping.
 * @param {Record<string, any>} [templateData={}]
 * @param {string} [lang='ar']
 */
export function renderPlannerToCanvas(templateData = {}, lang = 'ar') {
  const isAr = lang !== 'en';
  const pal = THEMES[templateData.theme] || THEMES.rose;
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W; canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.direction = isAr ? 'rtl' : 'ltr';
  ctx.textBaseline = 'top';
  const align = isAr ? 'right' : 'left', oppAlign = isAr ? 'left' : 'right';
  const pad = 52, innerW = CANVAS_W - pad * 2, startX = isAr ? CANVAS_W - pad : pad, endX = isAr ? pad : CANVAS_W - pad, dir = isAr ? -1 : 1;
  ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  box(ctx, 26, 26, CANVAS_W - 52, CANVAS_H - 52, 22, pal.bg, pal.border);

  // Header
  ctx.textAlign = align; ctx.fillStyle = pal.accent; ctx.font = `700 22px ${FONT}`;
  ctx.fillText('BloomDay ♡', startX, pad);
  ctx.font = `800 38px ${FONT}`;
  ctx.fillText(String(templateData.title || (isAr ? 'مخطط يومي · BloomDay' : 'Daily Planner · BloomDay')), startX, pad + 32, innerW - 260);
  ctx.fillStyle = pal.muted; ctx.font = `500 20px ${FONT}`;
  ctx.fillText(String(templateData.subtitle || templateData.monthLabel || ''), startX, pad + 84, innerW - 260);
  ctx.textAlign = oppAlign; ctx.fillStyle = pal.accent; ctx.font = `700 21px ${FONT}`;
  ctx.fillText(String(templateData.dateText || templateData.dateKey || ''), endX, pad + 18, 250);
  const moodLine = [templateData.mood ? `${isAr ? 'المزاج' : 'Mood'}: ${templateData.mood}` : '', templateData.energy != null ? `${isAr ? 'الطاقة' : 'Energy'}: ${templateData.energy}/5` : ''].filter(Boolean).join(' · ');
  if (moodLine) { ctx.fillStyle = pal.muted; ctx.font = `600 18px ${FONT}`; ctx.fillText(moodLine, endX, pad + 52, 250); }
  ctx.strokeStyle = pal.dot; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(pad, pad + 128); ctx.lineTo(CANVAS_W - pad, pad + 128); ctx.stroke();

  const gap = 26, colW = (innerW - gap) / 2, colAX = isAr ? CANVAS_W - pad - colW : pad, colBX = isAr ? pad : pad + colW + gap;
  const gridTop = pad + 150, chartH = ((Array.isArray(templateData.values) && templateData.values.length) || templateData.showChart) ? 250 : 0;
  const footerY = CANVAS_H - 82, gridBottom = footerY - (chartH ? chartH + 20 : 14);
  const cardTitle = (t, x, y, w) => { ctx.textAlign = align; ctx.fillStyle = pal.accent; ctx.font = `700 22px ${FONT}`; ctx.fillText(t, isAr ? x + w - 22 : x + 22, y + 18, w - 44); };
  const rule = (x1, x2, y, dash = false) => { ctx.strokeStyle = dash ? pal.border : pal.soft; ctx.lineWidth = dash ? 1.5 : 2; ctx.setLineDash(dash ? [6, 6] : []); ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke(); ctx.setLineDash([]); };

  // Col A: Goals + Time blocks
  box(ctx, colAX, gridTop, colW, 286, 16, pal.card, pal.border);
  cardTitle(isAr ? 'أولويات وأهداف اليوم' : 'Today’s Priorities & Goals', colAX, gridTop, colW);
  const goals = (templateData.priorities || templateData.goals || []).slice(0, 5);
  for (let i = 0; i < 5; i++) {
    const ry = gridTop + 64 + i * 42, it = goals[i], done = Boolean(it && typeof it === 'object' && it.done), bx = isAr ? colAX + colW - 44 : colAX + 22;
    box(ctx, bx, ry + 4, 22, 22, 5, done ? pal.accent : '#FFF', pal.accent);
    ctx.textAlign = align; ctx.fillStyle = done ? pal.muted : pal.ink; ctx.font = `500 19px ${FONT}`;
    const lbl = itemText(it); if (lbl) ctx.fillText(lbl, isAr ? bx - 12 : bx + 32, ry + 3, colW - 84);
    rule(colAX + 20, colAX + colW - 20, ry + 34);
  }
  const schedY = gridTop + 308, schedH = Math.max(300, gridBottom - schedY);
  box(ctx, colAX, schedY, colW, schedH, 16, pal.card, pal.border);
  cardTitle(isAr ? 'الجدول الزمني' : 'Time-Blocking Schedule', colAX, schedY, colW);
  const blocks = (templateData.blocks || []).slice(0, 10), rows = Math.max(8, blocks.length), step = Math.min(62, (schedH - 76) / rows);
  for (let i = 0; i < rows; i++) {
    const ry = schedY + 60 + i * step, b = blocks[i], tx = isAr ? colAX + colW - 22 : colAX + 22;
    const tLbl = (b && typeof b === 'object' ? (b.end ? `${b.time || ''}–${b.end}` : b.time) : '') || `${String(8 + i * 2).padStart(2, '0')}:00`;
    ctx.textAlign = align; ctx.fillStyle = pal.accent; ctx.font = `700 17px ${FONT}`; ctx.fillText(String(tLbl), tx, ry + 6, 102);
    ctx.fillStyle = pal.ink; ctx.font = `500 18px ${FONT}`;
    const lbl = itemText(b); if (lbl) ctx.fillText(lbl, tx + dir * 112, ry + 5, colW - 154);
    rule(colAX + 20, colAX + colW - 20, ry + step - 8);
  }

  // Col B: Habits + Water + Notes
  box(ctx, colBX, gridTop, colW, 304, 16, pal.card, pal.border);
  cardTitle(isAr ? 'عادات اليوم' : 'Daily Habits', colBX, gridTop, colW);
  const habits = (templateData.habits || []).slice(0, 6);
  for (let i = 0; i < 6; i++) {
    const ry = gridTop + 62 + i * 38, h = habits[i], done = Boolean(h && typeof h === 'object' && h.done), cx = isAr ? colBX + colW - 33 : colBX + 33;
    ctx.beginPath(); ctx.arc(cx, ry + 13, 10, 0, Math.PI * 2);
    if (done) { ctx.fillStyle = pal.accent; ctx.fill(); }
    ctx.strokeStyle = pal.accent; ctx.lineWidth = 2; ctx.stroke();
    ctx.textAlign = align; ctx.fillStyle = pal.ink; ctx.font = `500 19px ${FONT}`;
    const lbl = itemText(h); if (lbl) ctx.fillText(lbl, isAr ? cx - 20 : cx + 20, ry + 2, colW - 80);
  }
  const waterY = gridTop + 326;
  box(ctx, colBX, waterY, colW, 108, 16, pal.card, pal.border);
  cardTitle(isAr ? 'الماء · 8 أكواب' : 'Water · 8 Cups', colBX, waterY, colW);
  for (let i = 0; i < 8; i++) {
    const dx = colBX + 44 + i * ((colW - 88) / 7), dy = waterY + 72;
    ctx.beginPath(); ctx.moveTo(dx, dy - 15); ctx.quadraticCurveTo(dx + 14, dy + 2, dx, dy + 13); ctx.quadraticCurveTo(dx - 14, dy + 2, dx, dy - 15);
    ctx.strokeStyle = pal.accent; ctx.lineWidth = 2.2; ctx.stroke();
  }
  const notesY = waterY + 130, notesH = Math.max(200, gridBottom - notesY);
  box(ctx, colBX, notesY, colW, notesH, 16, pal.card, pal.border);
  cardTitle(isAr ? 'ملاحظات وأفكار اليوم' : 'Notes & Brain Dump', colBX, notesY, colW);
  const noteTxt = String(templateData.notes || templateData.notesHint || '').trim();
  if (noteTxt) { ctx.textAlign = align; ctx.fillStyle = pal.muted; ctx.font = `500 18px ${FONT}`; wrapText(ctx, noteTxt, isAr ? colBX + colW - 22 : colBX + 22, notesY + 58, colW - 44, 30, 3); }
  for (let ly = notesY + (noteTxt ? 152 : 70); ly < notesY + notesH - 22; ly += 42) rule(colBX + 22, colBX + colW - 22, ly, true);

  // Optional 0%–100% progress curve chart
  if (chartH) {
    const cy = gridBottom + 14, gx = pad + 60, gy = cy + 56, gw = innerW - 90, gh = chartH - 102;
    box(ctx, pad, cy, innerW, chartH - 10, 16, pal.card, pal.border);
    cardTitle(isAr ? 'منحنى نسبة الإنجاز (0% ← 100%)' : 'Completion Curve (0% → 100%)', pad, cy, innerW);
    const vals = Array.isArray(templateData.values) ? templateData.values : [], days = Math.max(2, Number(templateData.days) || vals.length || 7);
    ctx.textAlign = 'right'; ctx.font = `500 15px ${FONT}`;
    for (const v of [0, 25, 50, 75, 100]) {
      const y = gy + gh - (v / 100) * gh;
      ctx.strokeStyle = v === 0 || v === 100 ? pal.accent : pal.soft; ctx.lineWidth = v === 0 ? 2 : 1;
      ctx.beginPath(); ctx.moveTo(gx, y); ctx.lineTo(gx + gw, y); ctx.stroke();
      ctx.fillStyle = pal.muted; ctx.fillText(`${v}%`, gx - 10, y - 8);
    }
    const pts = vals.slice(0, days).map((v, i) => Number.isFinite(Number(v)) ? [gx + i * (gw / Math.max(1, days - 1)), gy + gh - (Math.max(0, Math.min(100, Number(v))) / 100) * gh] : null).filter(Boolean);
    if (pts.length >= 2) {
      ctx.strokeStyle = pal.accent; ctx.lineWidth = 3.2; ctx.beginPath();
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.stroke();
      pts.forEach(([px, py]) => { ctx.beginPath(); ctx.arc(px, py, 4.5, 0, Math.PI * 2); ctx.fillStyle = pal.dot; ctx.fill(); ctx.strokeStyle = pal.accent; ctx.lineWidth = 2; ctx.stroke(); });
    }
  }

  // Footer
  ctx.textAlign = align; ctx.fillStyle = pal.muted; ctx.font = `500 18px ${FONT}`;
  ctx.fillText(String(templateData.quote || (isAr ? 'خطوة واحدة لطيفة في كل مرة ♡' : 'One gentle step at a time ♡')), startX, footerY + 8, innerW - 220);
  ctx.textAlign = oppAlign; ctx.fillStyle = pal.accent; ctx.font = `700 18px ${FONT}`;
  ctx.fillText('BloomDay · A4 · 1/1', endX, footerY + 8);
  return canvas;
}

/** @param {HTMLCanvasElement} canvas */
async function canvasToJpegBytes(canvas, quality = 0.88) {
  if (typeof canvas.toBlob === 'function') {
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob) return new Uint8Array(await blob.arrayBuffer());
  }
  const url = canvas.toDataURL('image/jpeg', quality);
  const bin = atob(url.slice(url.indexOf(',') + 1));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** @param {Blob} blob @param {string} filename */
function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename, style: 'display:none' });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Exports active planner template as real %PDF-1.4 A4 for download, Web/native share, or print.
 * @param {{ templateData?: Record<string, any>, mode?: 'download'|'share'|'print', lang?: string, filename?: string, toast?: (msg:string)=>void, onPrint?: ()=>boolean }} [opts]
 */
export async function exportPlannerPdf({ templateData = {}, mode = 'download', lang = 'ar', filename, toast, onPrint } = {}) {
  const isAr = lang !== 'en', native = isNativeApp();
  const stamp = /^\d{4}-\d{2}-\d{2}$/.test(String(templateData.dateKey || '')) ? templateData.dateKey : new Date().toISOString().slice(0, 10);
  const safeName = filename || `BloomDay-Planner-${stamp}.pdf`;
  const title = String(templateData.title || (isAr ? 'مخطط BloomDay' : 'BloomDay Planner'));
  if (mode === 'print' && !native && (typeof onPrint === 'function' || typeof window?.print === 'function')) {
    return { ok: typeof onPrint === 'function' ? Boolean(onPrint()) : (window.print(), true), mode, method: onPrint ? 'custom-print' : 'window.print' };
  }
  const canvas = renderPlannerToCanvas(templateData, lang);
  const pdfBytes = buildPdfFromJpegBytes(await canvasToJpegBytes(canvas, 0.88), canvas.width, canvas.height);
  const base64 = native ? uint8ToBase64(pdfBytes) : '';
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  if (native && (mode === 'share' || mode === 'print')) {
    const res = await shareFileNative({ filename: safeName, base64, mimeType: 'application/pdf', title });
    if (res.ok) return { ...res, mode, method: 'native-share', filename: safeName };
  }
  if (native && mode === 'download') {
    const res = await saveFileNative({ filename: safeName, base64, mimeType: 'application/pdf' });
    if (res.ok) { toast?.(isAr ? 'تم حفظ ملف PDF في المستندات ♡' : 'PDF saved to Documents ♡'); return { ...res, mode, method: 'native-save', filename: safeName }; }
  }
  if (!native && mode === 'share' && typeof navigator?.share === 'function' && typeof File === 'function') {
    const file = new File([blob], safeName, { type: 'application/pdf' });
    if (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title }); return { ok: true, mode, method: 'web-share', filename: safeName }; }
      catch (err) { if (err?.name === 'AbortError') return { ok: true, mode, cancelled: true, filename: safeName }; }
    }
    triggerDownload(blob, safeName);
    toast?.(isAr ? 'المشاركة غير مدعومة هنا — تم تحميل PDF بدلًا من ذلك' : 'Share unavailable here — downloaded PDF instead');
    return { ok: true, mode, method: 'download-fallback', filename: safeName };
  }
  triggerDownload(blob, safeName);
  return { ok: true, mode: 'download', method: 'browser-download', filename: safeName };
}
