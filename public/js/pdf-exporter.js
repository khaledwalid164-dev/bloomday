// @ts-check
// BloomDay pure-JS standards-compliant %PDF-1.4 A4 exporter (zero external deps, Node-safe).
import { isNativeApp, saveFileNative, shareFileNative } from './native-bridge.js';

const A4_PT_W = 595.28, A4_PT_H = 841.89, CANVAS_W = 1240, CANVAS_H = 1754;
const PAD = 52, INNER_W = CANVAS_W - PAD * 2, FOOTER_Y = CANVAS_H - 82;
const enc = new TextEncoder();
const FONT = `'Noto Sans Arabic','Cairo','Segoe UI',Tahoma,Arial,sans-serif`;

const THEMES = {
  rose: { bg: '#FFFDFD', card: '#FFFFFF', border: '#E4CBD3', accent: '#7B3F52', soft: '#F7E5EA', ink: '#3A232D', muted: '#6F505B', dot: '#D99AA8' },
  sage: { bg: '#FBFDFB', card: '#FFFFFF', border: '#C9D9C7', accent: '#3F6346', soft: '#E8F2E7', ink: '#253528', muted: '#516754', dot: '#8BB08E' },
  lavender: { bg: '#FCFAFE', card: '#FFFFFF', border: '#D9CBE6', accent: '#5A3F7A', soft: '#EFE7F6', ink: '#2F233B', muted: '#635174', dot: '#B296CF' },
  'ink-saver': { bg: '#FFFFFF', card: '#FFFFFF', border: '#C8C8C8', accent: '#2E2E2E', soft: '#F2F2F2', ink: '#1E1E1E', muted: '#5A5A5A', dot: '#777777' }
};

/** Canonical template alias map covering PRINT_TEMPLATES_V10 IDs, hyphen aliases & classic layouts. */
const TEMPLATE_ALIASES = Object.freeze({
  grid7: 'weekly-grid-7', 'weekly-grid-7': 'weekly-grid-7',
  grid30: 'monthly-grid-30', 'monthly-grid-30': 'monthly-grid-30',
  study_grid: 'study-exam', 'study-exam': 'study-exam',
  calm_daily: 'calm-daily', 'calm-daily': 'calm-daily',
  fitness_grid: 'fitness-curve', 'fitness-curve': 'fitness-curve',
  weekly_budget: 'weekly-budget', 'weekly-budget': 'weekly-budget',
  daily: 'daily', study: 'study', wellness: 'wellness', minimal: 'minimal'
});

const TEMPLATE_META = Object.freeze({
  'weekly-grid-7': { kind: 'grid', days: 7, ar: 'جدول أسبوعي + منحنى إنجاز (7 أيام)', en: 'Weekly Habit Grid + 0-100% Graph (7d)' },
  'monthly-grid-30': { kind: 'grid', days: 30, ar: 'متتبع شهري كامل + منحنى 0-100%', en: 'Monthly Habit Grid + 0-100% Graph (30d)' },
  'study-exam': { kind: 'grid', days: 14, ar: 'جدول مذاكرة وامتحانات + رسم تقدّم', en: 'Study & Exam Grid + Progress Graph (14d)' },
  'calm-daily': { kind: 'calm', days: 1, ar: 'صفحة يومية هادئة (مهام + ماء + امتنان)', en: 'Calm Daily Planner (Tasks + Water + Gratitude)' },
  'fitness-curve': { kind: 'grid', days: 14, ar: 'متتبع رياضة وتغذية + منحنى التزام', en: 'Fitness & Nutrition Grid + Curve (14d)' },
  'weekly-budget': { kind: 'budget', days: 7, ar: 'أهداف الأسبوع والميزانية في صفحة A4', en: 'Weekly Goals & Budget Sheet (A4)' },
  daily: { kind: 'classic', days: 1, ar: 'مخطط يومي · BloomDay', en: 'Daily Planner · BloomDay' },
  study: { kind: 'classic', days: 1, ar: 'مخطط المذاكرة · BloomDay', en: 'Study Planner · BloomDay' },
  wellness: { kind: 'classic', days: 1, ar: 'مخطط العافية · BloomDay', en: 'Wellness Planner · BloomDay' },
  minimal: { kind: 'classic', days: 1, ar: 'مخطط مبسط · BloomDay', en: 'Minimal Planner · BloomDay' }
});

/** Converts Arabic-Indic (U+0660..0669) and Persian (U+06F0..06F9) digits to Western ASCII 0123456789. @param {unknown} value */
export function toAsciiDigits(value) {
  return String(value ?? '')
    .replace(/[\u0660-\u0669]/g, ch => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, ch => String(ch.charCodeAt(0) - 0x06F0));
}

/** Normalizes any v10 template ID, hyphen alias, or classic layout ID. @param {unknown} raw */
export function normalizeTemplateId(raw) {
  const key = String(raw || '').trim().toLowerCase();
  return TEMPLATE_ALIASES[/** @type {keyof typeof TEMPLATE_ALIASES} */ (key)] || 'daily';
}

/** Returns layout metadata (kind, days, default bilingual titles) for a template ID. @param {unknown} raw */
export function getTemplateSpec(raw) {
  const id = normalizeTemplateId(raw);
  return { id, ...TEMPLATE_META[/** @type {keyof typeof TEMPLATE_META} */ (id)] };
}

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
  const tx = ((A4_PT_W - w * scale) / 2).toFixed(2), ty = ((A4_PT_H - h * scale) / 2).toFixed(2);
  const contentBytes = enc.encode(`q\n${(w * scale).toFixed(2)} 0 0 ${(h * scale).toFixed(2)} ${tx} ${ty} cm\n/Im0 Do\nQ\n`);
  /** @type {Uint8Array[]} */ const chunks = [];
  let cursor = 0;
  const push = (/** @type {Uint8Array} */ b) => { chunks.push(b); cursor += b.byteLength; };
  const pushStr = (/** @type {string} */ s) => push(enc.encode(s));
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

/** @param {unknown} it */
const itemText = (it) => {
  if (it && typeof it === 'object') {
    const obj = /** @type {{text?:unknown,t?:unknown,title?:unknown,label?:unknown}} */ (it);
    return toAsciiDigits(obj.text || obj.t || obj.title || obj.label || '').trim();
  }
  return toAsciiDigits(it ?? '').trim();
};

/** @param {string} templateId @param {boolean} isAr */
function defaultGoalsFor(templateId, isAr) {
  if (templateId === 'study-exam') {
    return isAr
      ? ['مراجعة محاضرة اليوم', 'حل 10 مسائل تطبيقية', 'تلخيص الفصل الأساسي', 'بطاقات استذكار سريعة', 'جلسة تركيز 45 دقيقة', 'مراجعة الأخطاء السابقة', 'تحضير درس الغد', 'استراحة ونوم مبكر']
      : ['Review today lecture', 'Solve 10 practice items', 'Summarize key chapter', 'Flashcard active recall', '45 min deep focus', 'Fix past mistakes', 'Prep tomorrow lesson', 'Early rest & sleep'];
  }
  if (templateId === 'fitness-curve') {
    return isAr
      ? ['شرب 8 أكواب ماء', 'مشي 25 دقيقة', 'تمارين إطالة 10 د', 'وجبة بروتين متوازنة', 'خضار وفواكه طازجة', 'تقليل السكر المضاف', 'نوم 7-8 ساعات', 'تتبّع النشاط والطاقة']
      : ['Drink 8 cups water', '25 min brisk walk', '10 min mobility stretch', 'Balanced protein meal', 'Fresh veggies & fruit', 'Low added sugar', '7-8 hours sleep', 'Log energy & soreness'];
  }
  return isAr
    ? ['شرب 8 أكواب ماء', 'نوم 7-8 ساعات', 'مشي أو حركة 20 د', 'قراءة أو مذاكرة 30 د', 'ترتيب الغرفة 10 د', 'وجبة متوازنة', 'لحظة هدوء وتنفس', 'مراجعة أهداف الغد']
    : ['Drink 8 glasses water', 'Sleep 7-8 hours', '20 min walk / move', '30 min read / study', '10 min tidy space', 'Balanced meal', 'Calm breathing break', 'Plan tomorrow'];
}

/** @param {CanvasRenderingContext2D} ctx @param {unknown} text @param {number} x @param {number} y @param {number} [maxW] */
function drawText(ctx, text, x, y, maxW) {
  const safe = toAsciiDigits(text);
  if (!safe) return;
  if (maxW != null) ctx.fillText(safe, x, y, maxW);
  else ctx.fillText(safe, x, y);
}

/** @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} w @param {number} h @param {number} r @param {string|null} fill @param {string|null} stroke */
function box(ctx, x, y, w, h, r, fill, stroke, lineW = 2) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineW; ctx.stroke(); }
}

/** @param {CanvasRenderingContext2D} ctx @param {Record<string,string>} pal @param {number} x1 @param {number} x2 @param {number} y */
function rule(ctx, pal, x1, x2, y, dash = false) {
  ctx.strokeStyle = dash ? pal.border : pal.soft;
  ctx.lineWidth = dash ? 1.5 : 2;
  ctx.setLineDash(dash ? [6, 6] : []);
  ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
  ctx.setLineDash([]);
}

/** @param {CanvasRenderingContext2D} ctx @param {unknown} text @param {number} x @param {number} y @param {number} maxW @param {number} lineH */
function wrapText(ctx, text, x, y, maxW, lineH, maxLines = 3) {
  let line = '', row = 0;
  for (const word of toAsciiDigits(text).split(/\s+/).filter(Boolean)) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      drawText(ctx, line, x, y + row * lineH, maxW);
      if (++row >= maxLines) return y + row * lineH;
      line = word;
    } else line = test;
  }
  if (line) { drawText(ctx, line, x, y + row * lineH, maxW); row++; }
  return y + Math.max(1, row) * lineH;
}

/** @param {CanvasRenderingContext2D} ctx @param {Record<string,string>} pal @param {boolean} isAr @param {string} label @param {number} x @param {number} y @param {number} w */
function drawCardTitle(ctx, pal, isAr, label, x, y, w) {
  ctx.textAlign = isAr ? 'right' : 'left';
  ctx.fillStyle = pal.accent;
  ctx.font = `700 22px ${FONT}`;
  drawText(ctx, label, isAr ? x + w - 22 : x + 22, y + 18, w - 44);
}

/** @param {CanvasRenderingContext2D} ctx @param {Record<string,string>} pal @param {boolean} isAr @param {Record<string,any>} data @param {{id:string,ar:string,en:string}} spec */
function drawHeader(ctx, pal, isAr, data, spec) {
  const align = isAr ? 'right' : 'left', opp = isAr ? 'left' : 'right';
  const startX = isAr ? CANVAS_W - PAD : PAD, endX = isAr ? PAD : CANVAS_W - PAD;
  ctx.textAlign = align; ctx.fillStyle = pal.accent; ctx.font = `700 22px ${FONT}`;
  drawText(ctx, 'BloomDay ♡', startX, PAD);
  const heading = data.title || data.templateTitle || (isAr ? spec.ar : spec.en);
  ctx.font = `800 34px ${FONT}`;
  drawText(ctx, heading, startX, PAD + 32, INNER_W - 280);
  const sub = [data.subtitle || data.monthLabel || '', data.locationText || ''].filter(Boolean).join(' · ');
  ctx.fillStyle = pal.muted; ctx.font = `500 19px ${FONT}`;
  drawText(ctx, sub || (isAr ? 'صفحة A4 جاهزة للطباعة' : 'Print-ready A4 page'), startX, PAD + 82, INNER_W - 280);
  ctx.textAlign = opp; ctx.fillStyle = pal.accent; ctx.font = `700 20px ${FONT}`;
  drawText(ctx, data.dateText || data.dateKey || '', endX, PAD + 18, 270);
  const moodLine = [data.mood ? `${isAr ? 'المزاج' : 'Mood'}: ${data.mood}` : '', data.energy != null ? `${isAr ? 'الطاقة' : 'Energy'}: ${data.energy}/5` : ''].filter(Boolean).join(' · ');
  if (moodLine) { ctx.fillStyle = pal.muted; ctx.font = `600 17px ${FONT}`; drawText(ctx, moodLine, endX, PAD + 52, 270); }
  ctx.strokeStyle = pal.dot; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(PAD, PAD + 124); ctx.lineTo(CANVAS_W - PAD, PAD + 124); ctx.stroke();
}

/** @param {CanvasRenderingContext2D} ctx @param {Record<string,string>} pal @param {boolean} isAr @param {Record<string,any>} data */
function drawFooter(ctx, pal, isAr, data) {
  ctx.textAlign = isAr ? 'right' : 'left'; ctx.fillStyle = pal.muted; ctx.font = `500 18px ${FONT}`;
  drawText(ctx, data.quote || (isAr ? 'خطوة واحدة لطيفة في كل مرة ♡' : 'One gentle step at a time ♡'), isAr ? CANVAS_W - PAD : PAD, FOOTER_Y + 8, INNER_W - 220);
  ctx.textAlign = isAr ? 'left' : 'right'; ctx.fillStyle = pal.accent; ctx.font = `700 18px ${FONT}`;
  drawText(ctx, 'BloomDay · A4 · 1/1', isAr ? PAD : CANVAS_W - PAD, FOOTER_Y + 8);
}

/** @param {CanvasRenderingContext2D} ctx @param {Record<string,string>} pal @param {boolean} isAr @param {number} x @param {number} y @param {number} w @param {number} h */
function drawWaterCups(ctx, pal, isAr, x, y, w, h) {
  box(ctx, x, y, w, h, 16, pal.card, pal.border);
  drawCardTitle(ctx, pal, isAr, isAr ? 'الماء · 8 أكواب' : 'Water · 8 Cups', x, y, w);
  for (let i = 0; i < 8; i++) {
    const dx = x + 44 + i * ((w - 88) / 7), dy = y + Math.min(h - 28, 72);
    ctx.beginPath(); ctx.moveTo(dx, dy - 15); ctx.quadraticCurveTo(dx + 13, dy + 2, dx, dy + 13); ctx.quadraticCurveTo(dx - 13, dy + 2, dx, dy - 15);
    ctx.strokeStyle = pal.accent; ctx.lineWidth = 2.2; ctx.stroke();
  }
}

/** @param {CanvasRenderingContext2D} ctx @param {Record<string,string>} pal @param {boolean} isAr @param {number} x @param {number} y @param {number} w @param {number} h */
function drawMoodFaces(ctx, pal, isAr, x, y, w, h) {
  box(ctx, x, y, w, h, 16, pal.card, pal.border);
  drawCardTitle(ctx, pal, isAr, isAr ? 'مزاجي اليوم' : 'Today Mood', x, y, w);
  const labels = isAr ? ['صعب', 'عادي', 'كويس', 'جميل', 'رائع'] : ['Hard', 'Okay', 'Good', 'Lovely', 'Great'];
  for (let i = 0; i < 5; i++) {
    const cx = x + (w / 5) * (i + 0.5), cy = y + 72;
    ctx.strokeStyle = pal.accent; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, 17, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = pal.accent;
    ctx.beginPath(); ctx.arc(cx - 5, cy - 4, 2, 0, Math.PI * 2); ctx.arc(cx + 5, cy - 4, 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    if (i === 0) ctx.arc(cx, cy + 12, 8, Math.PI * 1.15, Math.PI * 1.85);
    else if (i === 1) { ctx.moveTo(cx - 7, cy + 6); ctx.lineTo(cx + 7, cy + 6); }
    else ctx.arc(cx, cy + 2 + (4 - i) * 0.5, 6 + (i - 2) * 1.2, Math.PI * 0.12, Math.PI * 0.88);
    ctx.stroke();
    ctx.textAlign = 'center'; ctx.fillStyle = pal.muted; ctx.font = `500 14px ${FONT}`;
    drawText(ctx, labels[i], cx, cy + 24);
  }
}

/** @param {CanvasRenderingContext2D} ctx @param {Record<string,string>} pal @param {boolean} isAr @param {number} x @param {number} y @param {number} w @param {number} h @param {string} title */
function drawNotesCard(ctx, pal, isAr, x, y, w, h, title, noteTxt = '', maxLines = 3) {
  box(ctx, x, y, w, h, 16, pal.card, pal.border);
  drawCardTitle(ctx, pal, isAr, title, x, y, w);
  const startY = noteTxt ? (ctx.textAlign = isAr ? 'right' : 'left', ctx.fillStyle = pal.muted, ctx.font = `500 18px ${FONT}`, wrapText(ctx, noteTxt, isAr ? x + w - 22 : x + 22, y + 58, w - 44, 28, maxLines) + 18) : y + 70;
  for (let ly = startY; ly < y + h - 22; ly += 38) rule(ctx, pal, x + 22, x + w - 22, ly, true);
}

/** @param {CanvasRenderingContext2D} ctx @param {Record<string,string>} pal @param {boolean} isAr @param {number} x @param {number} y @param {number} w @param {number} h @param {number} days @param {Record<string,any>} data */
function drawProgressChart(ctx, pal, isAr, x, y, w, h, days, data) {
  box(ctx, x, y, w, h, 16, pal.card, pal.border);
  drawCardTitle(ctx, pal, isAr, isAr ? 'منحنى نسبة الإنجاز اليومي (0% - 100%)' : 'Daily Completion Curve (0% - 100%)', x, y, w);
  const gx = x + 64, gy = y + 60, gw = w - 92, gh = h - 108;
  ctx.textAlign = 'right'; ctx.font = `600 14px ${FONT}`;
  for (const v of [0, 25, 50, 75, 100]) {
    const ty = gy + gh - (v / 100) * gh;
    ctx.strokeStyle = v === 0 || v === 100 ? pal.accent : pal.soft; ctx.lineWidth = v === 0 ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(gx, ty); ctx.lineTo(gx + gw, ty); ctx.stroke();
    ctx.fillStyle = pal.muted; drawText(ctx, `${v}%`, gx - 10, ty - 7);
  }
  const safeDays = Math.max(2, Number(days) || 7), stepX = gw / (safeDays - 1);
  ctx.textAlign = 'center'; ctx.font = `500 13px ${FONT}`;
  for (let i = 0; i < safeDays; i++) {
    const tx = gx + i * stepX;
    ctx.strokeStyle = pal.soft; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(tx, gy); ctx.lineTo(tx, gy + gh); ctx.stroke();
    if (safeDays <= 14 || i === 0 || (i + 1) % 5 === 0 || i === safeDays - 1) {
      ctx.fillStyle = pal.muted; drawText(ctx, String(i + 1), tx, gy + gh + 8);
    }
  }
  const vals = Array.isArray(data.values) ? data.values : [];
  /** @type {Array<[number, number]>} */
  const pts = [];
  for (let i = 0; i < Math.min(vals.length, safeDays); i++) {
    const v = vals[i];
    if (v != null && Number.isFinite(Number(v))) {
      pts.push([gx + i * stepX, gy + gh - (Math.max(0, Math.min(100, Number(v))) / 100) * gh]);
    }
  }
  if (pts.length >= 2) {
    ctx.strokeStyle = pal.accent; ctx.lineWidth = 3.2; ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.stroke();
    pts.forEach(([px, py]) => { ctx.beginPath(); ctx.arc(px, py, 4.5, 0, Math.PI * 2); ctx.fillStyle = pal.dot; ctx.fill(); ctx.strokeStyle = pal.accent; ctx.lineWidth = 2; ctx.stroke(); });
  }
}

/** @param {CanvasRenderingContext2D} ctx @param {Record<string,string>} pal @param {boolean} isAr @param {number} x @param {number} y @param {number} w @param {number} h @param {number} days @param {Record<string,any>} data @param {string} templateId */
function drawHabitTable(ctx, pal, isAr, x, y, w, h, days, data, templateId, maxRows = 12) {
  const raw = (data.goals || data.habits || []).map(itemText).filter(Boolean);
  const goals = (raw.length ? raw : defaultGoalsFor(templateId, isAr)).slice(0, maxRows);
  const isMonth = days >= 28;
  const labelW = Math.round(w * (isMonth ? 0.22 : 0.30)), pctW = isMonth ? 56 : 70;
  const dayW = (w - labelW - pctW) / days;
  const headH = 44, footRowH = 38, rows = Math.max(Math.min(maxRows, 8), goals.length);
  const rowH = Math.min(60, Math.floor((h - headH - footRowH) / rows));
  const labelX = isAr ? x + w - labelW : x, pctX = isAr ? x : x + w - pctW;
  const dayX = (/** @type {number} */ i) => isAr ? x + w - labelW - (i + 1) * dayW : x + labelW + i * dayW;

  box(ctx, x, y, w, headH + rows * rowH + footRowH, 12, pal.card, pal.border);
  ctx.fillStyle = pal.soft; ctx.fillRect(x + 1, y + 1, w - 2, headH - 1);
  ctx.fillRect(x + 1, y + headH + rows * rowH, w - 2, footRowH - 1);
  ctx.strokeStyle = pal.border; ctx.lineWidth = 1.2;

  ctx.textAlign = isAr ? 'right' : 'left'; ctx.fillStyle = pal.accent; ctx.font = `700 ${isMonth ? 15 : 17}px ${FONT}`;
  drawText(ctx, isAr ? 'العادة / الهدف اليومي' : 'Daily Habit / Goal', isAr ? labelX + labelW - 14 : labelX + 14, y + 13, labelW - 24);
  ctx.textAlign = 'center'; ctx.font = `700 ${isMonth ? 12 : 15}px ${FONT}`;
  for (let i = 0; i < days; i++) drawText(ctx, String(i + 1), dayX(i) + dayW / 2, y + (isMonth ? 15 : 13), dayW - 2);
  drawText(ctx, '%', pctX + pctW / 2, y + 13);

  for (let r = 0; r < rows; r++) {
    const ry = y + headH + r * rowH;
    ctx.beginPath(); ctx.moveTo(x, ry); ctx.lineTo(x + w, ry); ctx.stroke();
    if (goals[r]) {
      ctx.textAlign = isAr ? 'right' : 'left'; ctx.fillStyle = pal.ink; ctx.font = `500 ${isMonth ? 15 : 17}px ${FONT}`;
      drawText(ctx, goals[r], isAr ? labelX + labelW - 14 : labelX + 14, ry + Math.round((rowH - 18) / 2), labelW - 24);
    }
  }
  const footRy = y + headH + rows * rowH;
  ctx.beginPath(); ctx.moveTo(x, footRy); ctx.lineTo(x + w, footRy); ctx.stroke();
  ctx.textAlign = isAr ? 'right' : 'left'; ctx.fillStyle = pal.accent; ctx.font = `700 15px ${FONT}`;
  drawText(ctx, isAr ? 'نسبة اليوم %' : 'Day %', isAr ? labelX + labelW - 14 : labelX + 14, footRy + 10, labelW - 24);
  for (let i = 0; i < days; i++) { const lx = dayX(i); ctx.beginPath(); ctx.moveTo(lx, y); ctx.lineTo(lx, footRy + footRowH); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(isAr ? x + pctW : x + w - pctW, y); ctx.lineTo(isAr ? x + pctW : x + w - pctW, footRy + footRowH); ctx.stroke();
  return footRy + footRowH;
}

/** @param {CanvasRenderingContext2D} ctx @param {Record<string,string>} pal @param {boolean} isAr @param {Record<string,any>} data @param {{id:string,days:number}} spec */
function drawHabitGridTemplate(ctx, pal, isAr, data, spec) {
  const topY = PAD + 146, chartH = 310, stripH = spec.id === 'study-exam' || spec.id === 'fitness-curve' ? 112 : 0;
  const tableMaxH = FOOTER_Y - 22 - chartH - (stripH ? stripH + 20 : 0) - topY;
  const tableEnd = drawHabitTable(ctx, pal, isAr, PAD, topY, INNER_W, tableMaxH, spec.days, data, spec.id, 12);
  let nextY = Math.min(tableEnd + 22, FOOTER_Y - 22 - chartH - (stripH ? stripH + 14 : 0));
  if (stripH) {
    box(ctx, PAD, nextY, INNER_W, stripH - 6, 14, pal.card, pal.border);
    if (spec.id === 'study-exam') {
      drawCardTitle(ctx, pal, isAr, isAr ? 'مواعيد الاختبارات والدرجة المستهدفة' : 'Exam Dates & Target Scores', PAD, nextY, INNER_W);
      rule(ctx, pal, PAD + 24, CANVAS_W - PAD - 24, nextY + 76, true);
    } else {
      drawCardTitle(ctx, pal, isAr, isAr ? 'ملاحظات التغذية / الخطوات / النوم' : 'Nutrition, Steps & Recovery Check', PAD, nextY, INNER_W);
      rule(ctx, pal, PAD + 24, CANVAS_W - PAD - 24, nextY + 76, true);
    }
    nextY += stripH + 14;
  }
  drawProgressChart(ctx, pal, isAr, PAD, nextY, INNER_W, FOOTER_Y - 20 - nextY, spec.days, data);
}

/** @param {CanvasRenderingContext2D} ctx @param {Record<string,string>} pal @param {boolean} isAr @param {Record<string,any>} data */
function drawWeeklyBudgetTemplate(ctx, pal, isAr, data) {
  const topY = PAD + 146, chartH = 290, midH = 330;
  const tableEnd = drawHabitTable(ctx, pal, isAr, PAD, topY, INNER_W, 560, 7, data, 'weekly-budget', 7);
  const midY = tableEnd + 24, gap = 24, colW = (INNER_W - gap) / 2;
  const ax = isAr ? CANVAS_W - PAD - colW : PAD, bx = isAr ? PAD : PAD + colW + gap;
  drawNotesCard(ctx, pal, isAr, ax, midY, colW, midH, isAr ? 'ملخص الدخل والمصاريف' : 'Income & Expenses', '', 0);
  drawNotesCard(ctx, pal, isAr, bx, midY, colW, midH, isAr ? 'هدف الادخار وملاحظات' : 'Savings Goal & Notes', String(data.notes || ''), 2);
  drawProgressChart(ctx, pal, isAr, PAD, midY + midH + 24, INNER_W, Math.max(chartH, FOOTER_Y - 20 - (midY + midH + 24)), 7, data);
}

/** @param {CanvasRenderingContext2D} ctx @param {Record<string,string>} pal @param {boolean} isAr @param {Record<string,any>} data */
function drawCalmDailyTemplate(ctx, pal, isAr, data) {
  const topY = PAD + 148, gap = 26, colW = (INNER_W - gap) / 2;
  const colAX = isAr ? CANVAS_W - PAD - colW : PAD, colBX = isAr ? PAD : PAD + colW + gap, bottom = FOOTER_Y - 20;
  box(ctx, colAX, topY, colW, 470, 16, pal.card, pal.border);
  drawCardTitle(ctx, pal, isAr, isAr ? 'أولويات اليوم الهادئة' : 'Calm Priorities', colAX, topY, colW);
  const goals = (data.priorities || data.goals || []).slice(0, 6);
  for (let i = 0; i < 6; i++) {
    const ry = topY + 72 + i * 62, it = goals[i], done = Boolean(it && typeof it === 'object' && it.done);
    const bx = isAr ? colAX + colW - 44 : colAX + 22;
    box(ctx, bx, ry + 4, 22, 22, 5, done ? pal.accent : '#FFF', pal.accent);
    ctx.textAlign = isAr ? 'right' : 'left'; ctx.fillStyle = done ? pal.muted : pal.ink; ctx.font = `500 19px ${FONT}`;
    if (it) drawText(ctx, itemText(it), isAr ? bx - 12 : bx + 32, ry + 3, colW - 84);
    rule(ctx, pal, colAX + 22, colAX + colW - 22, ry + 42);
  }
  drawNotesCard(ctx, pal, isAr, colAX, topY + 494, colW, 250, isAr ? 'امتنان اليوم' : 'Today Gratitude', '', 0);
  drawNotesCard(ctx, pal, isAr, colAX, topY + 768, colW, Math.max(220, bottom - (topY + 768)), isAr ? 'ملاحظات ومساحة تنفّس' : 'Notes & Calm Space', String(data.notes || ''), 3);

  box(ctx, colBX, topY, colW, 600, 16, pal.card, pal.border);
  drawCardTitle(ctx, pal, isAr, isAr ? 'جدول الوقت' : 'Time Blocks', colBX, topY, colW);
  const blocks = (data.blocks || []).slice(0, 8), hours = ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00'];
  for (let i = 0; i < 8; i++) {
    const ry = topY + 68 + i * 64, b = blocks[i], tx = isAr ? colBX + colW - 22 : colBX + 22, dir = isAr ? -1 : 1;
    const tLbl = (b && typeof b === 'object' ? (b.end ? `${b.time || hours[i]}-${b.end}` : (b.time || hours[i])) : hours[i]);
    ctx.textAlign = isAr ? 'right' : 'left'; ctx.fillStyle = pal.accent; ctx.font = `700 17px ${FONT}`;
    drawText(ctx, tLbl, tx, ry + 6, 108);
    ctx.fillStyle = pal.ink; ctx.font = `500 18px ${FONT}`;
    if (b) drawText(ctx, itemText(b), tx + dir * 116, ry + 5, colW - 154);
    rule(ctx, pal, colBX + 22, colBX + colW - 22, ry + 48, true);
  }
  drawWaterCups(ctx, pal, isAr, colBX, topY + 624, colW, 118);
  drawMoodFaces(ctx, pal, isAr, colBX, topY + 766, colW, 134);
  if (bottom - (topY + 924) > 120) drawNotesCard(ctx, pal, isAr, colBX, topY + 924, colW, bottom - (topY + 924), isAr ? 'نية اليوم' : 'Daily Intention', '', 0);
}

/** @param {CanvasRenderingContext2D} ctx @param {Record<string,string>} pal @param {boolean} isAr @param {Record<string,any>} data @param {string} layout */
function drawClassicTemplate(ctx, pal, isAr, data, layout) {
  const topY = PAD + 148, gap = 26, bottom = FOOTER_Y - 20;
  const chartH = (Array.isArray(data.values) && data.values.some(v => v != null)) || data.showChart ? 240 : 0;
  const gridBottom = bottom - (chartH ? chartH + 20 : 0);
  if (layout === 'minimal') {
    box(ctx, PAD, topY, INNER_W, 250, 16, pal.card, pal.border);
    drawCardTitle(ctx, pal, isAr, isAr ? 'أهم 3 أولويات اليوم' : 'Big 3 Priorities', PAD, topY, INNER_W);
    const goals = (data.priorities || data.goals || []).slice(0, 4);
    for (let i = 0; i < 4; i++) {
      const ry = topY + 64 + i * 44, bx = isAr ? CANVAS_W - PAD - 44 : PAD + 22, it = goals[i];
      box(ctx, bx, ry + 4, 22, 22, 5, it?.done ? pal.accent : '#FFF', pal.accent);
      ctx.textAlign = isAr ? 'right' : 'left'; ctx.fillStyle = pal.ink; ctx.font = `500 19px ${FONT}`;
      if (it) drawText(ctx, itemText(it), isAr ? bx - 12 : bx + 32, ry + 3, INNER_W - 84);
      rule(ctx, pal, PAD + 22, CANVAS_W - PAD - 22, ry + 34);
    }
    box(ctx, PAD, topY + 272, INNER_W, 380, 16, pal.card, pal.border);
    drawCardTitle(ctx, pal, isAr, isAr ? 'الجدول الزمني' : 'Time-Blocking Schedule', PAD, topY + 272, INNER_W);
    const blocks = (data.blocks || []).slice(0, 6);
    for (let i = 0; i < 6; i++) {
      const ry = topY + 334 + i * 50, b = blocks[i], tx = isAr ? CANVAS_W - PAD - 22 : PAD + 22, dir = isAr ? -1 : 1;
      ctx.textAlign = isAr ? 'right' : 'left'; ctx.fillStyle = pal.accent; ctx.font = `700 17px ${FONT}`;
      drawText(ctx, b?.time || `${String(8 + i * 2).padStart(2, '0')}:00`, tx, ry + 6, 100);
      ctx.fillStyle = pal.ink; ctx.font = `500 18px ${FONT}`;
      if (b) drawText(ctx, itemText(b), tx + dir * 112, ry + 5, INNER_W - 154);
      rule(ctx, pal, PAD + 22, CANVAS_W - PAD - 22, ry + 40, true);
    }
    const colW = (INNER_W - gap) / 2;
    drawWaterCups(ctx, pal, isAr, PAD, topY + 676, colW, 118);
    drawMoodFaces(ctx, pal, isAr, PAD + colW + gap, topY + 676, colW, 118);
    drawNotesCard(ctx, pal, isAr, PAD, topY + 818, INNER_W, Math.max(200, gridBottom - (topY + 818)), isAr ? 'ملاحظات وأفكار اليوم' : 'Notes & Brain Dump', String(data.notes || data.notesHint || ''), 3);
    if (chartH) drawProgressChart(ctx, pal, isAr, PAD, gridBottom + 20, INNER_W, chartH, data.days || 7, data);
    return;
  }

  const colW = (INNER_W - gap) / 2, colAX = isAr ? CANVAS_W - PAD - colW : PAD, colBX = isAr ? PAD : PAD + colW + gap;
  box(ctx, colAX, topY, colW, 290, 16, pal.card, pal.border);
  drawCardTitle(ctx, pal, isAr, layout === 'study' ? (isAr ? 'أهم 3 أهداف مذاكرة' : 'Top 3 Study Targets') : (isAr ? 'أولويات وأهداف اليوم' : 'Today Priorities & Goals'), colAX, topY, colW);
  const goals = (data.priorities || data.goals || []).slice(0, 5);
  for (let i = 0; i < 5; i++) {
    const ry = topY + 64 + i * 42, it = goals[i], done = Boolean(it && typeof it === 'object' && it.done), bx = isAr ? colAX + colW - 44 : colAX + 22;
    box(ctx, bx, ry + 4, 22, 22, 5, done ? pal.accent : '#FFF', pal.accent);
    ctx.textAlign = isAr ? 'right' : 'left'; ctx.fillStyle = done ? pal.muted : pal.ink; ctx.font = `500 19px ${FONT}`;
    if (it) drawText(ctx, itemText(it), isAr ? bx - 12 : bx + 32, ry + 3, colW - 84);
    rule(ctx, pal, colAX + 20, colAX + colW - 20, ry + 34);
  }
  const schedY = topY + 312, schedH = Math.max(300, gridBottom - schedY);
  box(ctx, colAX, schedY, colW, schedH, 16, pal.card, pal.border);
  drawCardTitle(ctx, pal, isAr, layout === 'study' ? (isAr ? 'جلسات التركيز والمذاكرة' : 'Focus & Study Blocks') : layout === 'wellness' ? (isAr ? 'إيقاع يومكِ اللطيف' : 'Gentle Daily Rhythm') : (isAr ? 'الجدول الزمني' : 'Time-Blocking Schedule'), colAX, schedY, colW);
  const blocks = (data.blocks || []).slice(0, 10), rows = Math.max(8, blocks.length), step = Math.min(62, (schedH - 76) / rows);
  const defHours = layout === 'study' ? ['08:00', '09:30', '11:00', '12:30', '14:00', '15:30', '17:00', '18:30', '20:00', '21:30'] : ['07:00', '09:00', '11:00', '13:00', '15:00', '17:00', '19:00', '21:00', '22:00', '23:00'];
  for (let i = 0; i < rows; i++) {
    const ry = schedY + 60 + i * step, b = blocks[i], tx = isAr ? colAX + colW - 22 : colAX + 22, dir = isAr ? -1 : 1;
    const tLbl = (b && typeof b === 'object' ? (b.end ? `${b.time || ''}-${b.end}` : b.time) : '') || defHours[i] || `${String(8 + i).padStart(2, '0')}:00`;
    ctx.textAlign = isAr ? 'right' : 'left'; ctx.fillStyle = pal.accent; ctx.font = `700 17px ${FONT}`; drawText(ctx, tLbl, tx, ry + 6, 106);
    ctx.fillStyle = pal.ink; ctx.font = `500 18px ${FONT}`;
    if (b) drawText(ctx, itemText(b), tx + dir * 114, ry + 5, colW - 156);
    rule(ctx, pal, colAX + 20, colAX + colW - 20, ry + step - 8);
  }

  box(ctx, colBX, topY, colW, 290, 16, pal.card, pal.border);
  drawCardTitle(ctx, pal, isAr, isAr ? 'عادات اليوم' : 'Daily Habits', colBX, topY, colW);
  const habits = (data.habits || []).slice(0, 6);
  for (let i = 0; i < 6; i++) {
    const ry = topY + 60 + i * 36, h = habits[i], done = Boolean(h && typeof h === 'object' && h.done), cx = isAr ? colBX + colW - 33 : colBX + 33;
    ctx.beginPath(); ctx.arc(cx, ry + 13, 10, 0, Math.PI * 2);
    if (done) { ctx.fillStyle = pal.accent; ctx.fill(); }
    ctx.strokeStyle = pal.accent; ctx.lineWidth = 2; ctx.stroke();
    ctx.textAlign = isAr ? 'right' : 'left'; ctx.fillStyle = pal.ink; ctx.font = `500 18px ${FONT}`;
    if (h) drawText(ctx, itemText(h), isAr ? cx - 20 : cx + 20, ry + 2, colW - 80);
  }
  let curY = topY + 312;
  if (data.includeWater !== false) { drawWaterCups(ctx, pal, isAr, colBX, curY, colW, 112); curY += 132; }
  if (data.includeMood !== false) { drawMoodFaces(ctx, pal, isAr, colBX, curY, colW, 126); curY += 146; }
  if (data.includeCycle && data.cycle) {
    box(ctx, colBX, curY, colW, 102, 16, pal.card, pal.border);
    drawCardTitle(ctx, pal, isAr, isAr ? 'الدورة والطاقة' : 'Cycle & Energy', colBX, curY, colW);
    ctx.textAlign = isAr ? 'right' : 'left'; ctx.fillStyle = pal.muted; ctx.font = `500 16px ${FONT}`;
    drawText(ctx, [data.cycle.day != null ? `${isAr ? 'يوم' : 'Day'} ${data.cycle.day}` : '', data.cycle.phaseLabel || ''].filter(Boolean).join(' · '), isAr ? colBX + colW - 22 : colBX + 22, curY + 58, colW - 44);
    curY += 122;
  }
  drawNotesCard(ctx, pal, isAr, colBX, curY, colW, Math.max(180, gridBottom - curY), isAr ? 'ملاحظات وأفكار اليوم' : 'Notes & Brain Dump', String(data.notes || data.notesHint || ''), 3);
  if (chartH) drawProgressChart(ctx, pal, isAr, PAD, gridBottom + 20, INNER_W, chartH, data.days || 7, data);
}

/**
 * Renders any v10 template (all 6) or classic layout (daily/study/wellness/minimal) onto a 1240x1754 A4 canvas.
 * @param {Record<string, any>} [templateData={}]
 * @param {string} [lang='ar']
 */
export function renderPlannerToCanvas(templateData = {}, lang = 'ar') {
  const isAr = lang !== 'en';
  const pal = THEMES[/** @type {keyof typeof THEMES} */ (templateData.theme)] || THEMES.rose;
  const spec = getTemplateSpec(templateData.templateId || templateData.layout || 'daily');
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W; canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.direction = isAr ? 'rtl' : 'ltr';
  ctx.textBaseline = 'top';
  ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  box(ctx, 26, 26, CANVAS_W - 52, CANVAS_H - 52, 22, pal.bg, pal.border);

  drawHeader(ctx, pal, isAr, templateData, spec);
  if (spec.kind === 'grid') drawHabitGridTemplate(ctx, pal, isAr, templateData, spec);
  else if (spec.kind === 'budget') drawWeeklyBudgetTemplate(ctx, pal, isAr, templateData);
  else if (spec.kind === 'calm') drawCalmDailyTemplate(ctx, pal, isAr, templateData);
  else drawClassicTemplate(ctx, pal, isAr, templateData, spec.id);
  drawFooter(ctx, pal, isAr, templateData);
  return canvas;
}

/** @param {Uint8Array|null} b */
const isValidJpeg = (b) => Boolean(b && b.byteLength >= 4 && b[0] === 0xFF && b[1] === 0xD8);

/** @param {HTMLCanvasElement} canvas */
async function canvasToJpegBytes(canvas, quality = 0.88) {
  if (typeof canvas.toBlob === 'function') {
    try {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size > 0) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (isValidJpeg(bytes)) return bytes;
      }
    } catch (err) {
      console.warn('[BloomDay PDF] canvas.toBlob failed, falling back to toDataURL:', err);
    }
  }
  const url = canvas.toDataURL('image/jpeg', quality);
  const comma = typeof url === 'string' ? url.indexOf(',') : -1;
  if (comma < 0) throw new Error('Canvas JPEG export returned empty data URL');
  const bin = atob(url.slice(comma + 1));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  if (!isValidJpeg(out)) throw new Error('Canvas JPEG export produced invalid JPEG bytes');
  return out;
}

/** @param {Blob} blob @param {string} filename */
function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename, rel: 'noopener', style: 'display:none' });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/**
 * Exports active planner template as real %PDF-1.4 A4 for download, Web/native share, or print.
 * @param {{ templateData?: Record<string, any>, mode?: 'download'|'share'|'print', lang?: string, filename?: string, toast?: (msg:string)=>void, onPrint?: ()=>boolean }} [opts]
 */
export async function exportPlannerPdf({ templateData = {}, mode = 'download', lang = 'ar', filename, toast, onPrint } = {}) {
  const isAr = lang !== 'en', native = isNativeApp();
  const rawDate = toAsciiDigits(templateData.dateKey || '');
  const stamp = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : new Date().toISOString().slice(0, 10);
  const safeName = String(filename || `BloomDay-Planner-${stamp}.pdf`).replace(/[^a-zA-Z0-9._-]/g, '_');
  const title = toAsciiDigits(templateData.title || (isAr ? 'مخطط BloomDay' : 'BloomDay Planner'));
  if (mode === 'print' && !native && (typeof onPrint === 'function' || typeof window?.print === 'function')) {
    return { ok: typeof onPrint === 'function' ? Boolean(onPrint()) : (window.print(), true), mode, method: onPrint ? 'custom-print' : 'window.print' };
  }
  const canvas = renderPlannerToCanvas(templateData, lang);
  const pdfBytes = buildPdfFromJpegBytes(await canvasToJpegBytes(canvas, 0.88), canvas.width, canvas.height);
  const base64 = native ? uint8ToBase64(pdfBytes) : '';
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  if (native && (mode === 'share' || mode === 'print')) {
    const res = await shareFileNative({ filename: safeName, base64, mimeType: 'application/pdf', title });
    if (res.cancelled) return { ok: true, mode, cancelled: true, method: 'native-share', filename: safeName };
    if (res.ok) return { ...res, mode, method: 'native-share', filename: safeName };
    console.warn('[BloomDay PDF] Native share unavailable, trying native save:', res.error);
    const saved = await saveFileNative({ filename: safeName, base64, mimeType: 'application/pdf' });
    if (saved.ok) {
      toast?.(isAr ? 'تم حفظ ملف PDF بدلًا من المشاركة ♡' : 'PDF saved instead of sharing ♡');
      return { ...saved, mode, method: 'native-save-fallback', toasted: Boolean(toast), filename: safeName };
    }
  }
  if (native && mode === 'download') {
    const res = await saveFileNative({ filename: safeName, base64, mimeType: 'application/pdf' });
    if (res.ok) {
      const msg = res.directory === 'DOCUMENTS'
        ? (isAr ? 'تم حفظ ملف PDF في المستندات ♡' : 'PDF saved to Documents ♡')
        : (isAr ? 'تم حفظ ملف PDF على جهازك ♡' : 'PDF saved to device storage ♡');
      toast?.(msg);
      return { ...res, mode, method: 'native-save', toasted: Boolean(toast), filename: safeName };
    }
    console.error('[BloomDay PDF] Native save failed:', res.error);
  }
  if (!native && mode === 'share' && typeof navigator?.share === 'function' && typeof File === 'function') {
    const file = new File([blob], safeName, { type: 'application/pdf' });
    let canShareFiles = true;
    if (typeof navigator.canShare === 'function') {
      try { canShareFiles = navigator.canShare({ files: [file] }); } catch { canShareFiles = false; }
    }
    if (canShareFiles) {
      try {
        await navigator.share({ files: [file], title });
        return { ok: true, mode, method: 'web-share', filename: safeName };
      } catch (err) {
        if (err != null && typeof err === 'object' && 'name' in err && err.name === 'AbortError') return { ok: true, mode, cancelled: true, filename: safeName };
        console.warn('[BloomDay PDF] navigator.share failed, downloading instead:', err);
      }
    }
    triggerDownload(blob, safeName);
    toast?.(isAr ? 'المشاركة غير مدعومة هنا — تم تحميل PDF بدلًا من ذلك' : 'Share unavailable here — downloaded PDF instead');
    return { ok: true, mode, method: 'download-fallback', toasted: Boolean(toast), filename: safeName };
  }
  if (!native && mode === 'share') {
    triggerDownload(blob, safeName);
    toast?.(isAr ? 'المشاركة غير مدعومة هنا — تم تحميل PDF بدلًا من ذلك' : 'Share unavailable here — downloaded PDF instead');
    return { ok: true, mode, method: 'download-fallback', toasted: Boolean(toast), filename: safeName };
  }
  triggerDownload(blob, safeName);
  return { ok: true, mode: 'download', method: 'browser-download', filename: safeName };
}
