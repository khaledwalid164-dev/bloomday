// @ts-check
// BloomDay v10.0 — 6 Customizable 1-Page A4 Printable Templates, featuring Khaled's exact:
// Fixed Daily Habits Check-Grid (Goals x Days checkboxes) + Bottom 0%-100% Y-Axis x Days X-Axis SVG Line Graph!

export const PRINT_TEMPLATES_V10 = [
  { id: 'grid7', icon: '📊', ar: 'جدول أسبوعي + منحنى إنجاز (7 أيام)', en: 'Weekly Habit Grid + 0–100% Graph (7d)', days: 7 },
  { id: 'grid30', icon: '📅', ar: 'متتبع شهري كامل + منحنى 0–100%', en: 'Monthly Habit Grid + 0–100% Graph (30d)', days: 30 },
  { id: 'study_grid', icon: '📚', ar: 'جدول مذاكرة وامتحانات + رسم تقدّم', en: 'Study & Exam Grid + Progress Graph', days: 14 },
  { id: 'calm_daily', icon: '🫧', ar: 'صفحة يومية هادئة (مهام + ماء + امتنان)', en: 'Calm Daily Planner (Tasks + Water + Gratitude)', days: 1 },
  { id: 'fitness_grid', icon: '💪', ar: 'متتبع رياضة وتغذية + منحنى التزام', en: 'Fitness & Nutrition Grid + Curve', days: 14 },
  { id: 'weekly_budget', icon: '💰', ar: 'أهداف الأسبوع والميزانية في صفحة A4', en: 'Weekly Goals & Budget Sheet (A4)', days: 7 }
];

/** @param {string} s */
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Generates an inline print-sharp SVG 0%-100% Y-axis x Days X-axis line graph.
 * Users can either print it blank to draw manually with a pen OR pre-plot their live completion %.
 * @param {number} days
 * @param {number[]} [values] optional 0..100 percentages per day
 * @param {boolean} [ar]
 */
export function buildProgressGraphSvg(days, values = [], ar = true) {
  const W = 700, H = 172, pl = 40, pr = 12, pt = 12, pb = 24;
  const cw = W - pl - pr, ch = H - pt - pb;
  const yTicks = [0, 25, 50, 75, 100];
  const gridY = yTicks.map(v => {
    const y = pt + ch - (v / 100) * ch;
    return `<line x1="${pl}" y1="${y}" x2="${W - pr}" y2="${y}" stroke="${v === 0 || v === 100 ? '#7B3F52' : '#E5CFD6'}" stroke-width="${v === 0 ? 1.4 : 0.8}" stroke-dasharray="${v % 50 === 0 ? '' : '3 3'}"/>
            <text x="${pl - 6}" y="${y + 3}" text-anchor="end" font-size="9" fill="#5E404B">${v}%</text>`;
  }).join('');
  const stepX = cw / Math.max(1, days - 1);
  const gridX = Array.from({ length: days }, (_, i) => {
    const x = days === 1 ? pl + cw / 2 : pl + i * stepX;
    const showLbl = days <= 14 || i === 0 || (i + 1) % 5 === 0 || i === days - 1;
    return `<line x1="${x}" y1="${pt}" x2="${x}" y2="${pt + ch}" stroke="#F0DFE4" stroke-width="0.7"/>
            ${showLbl ? `<text x="${x}" y="${H - 10}" text-anchor="middle" font-size="8.5" fill="#5E404B">${i + 1}</text>` : ''}`;
  }).join('');
  let line = '';
  /** @type {Array<[number, number]>} */
  const validPts = [];
  values.slice(0, days).forEach((v, i) => {
    if (Number.isFinite(v)) validPts.push([pl + i * stepX, pt + ch - (Math.max(0, Math.min(100, v)) / 100) * ch]);
  });
  if (validPts.length >= 2) {
    const d = validPts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    line = `<path d="${d}" fill="none" stroke="#7B3F52" stroke-width="2.2" stroke-linejoin="round"/>` +
      validPts.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.8" fill="#D99AA8" stroke="#7B3F52" stroke-width="1"/>`).join('');
  }
  const title = ar ? 'منحنى نسبة الإنجاز اليومي (0% ← 100%)' : 'Daily Completion Curve (0% → 100%)';
  return `<div style="margin-top:6px">
    <div style="font-size:10px;font-weight:700;color:#7B3F52;margin-bottom:2px;text-align:center">${esc(title)}</div>
    <svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;max-height:172px;border:1px solid #DFC4CC;border-radius:8px;background:#FFFDFD">
      ${gridY}${gridX}
      <line x1="${pl}" y1="${pt}" x2="${pl}" y2="${pt + ch}" stroke="#7B3F52" stroke-width="1.4"/>
      ${line}
    </svg>
    <div style="font-size:8.5px;color:#5E404B;text-align:center;margin-top:2px">${esc(ar ? 'المحور الأفقي: رقم اليوم · المحور الرأسي: نسبة المهام المكتملة (%)' : 'Horizontal axis: Day # · Vertical axis: Completion (%)')}</div>
  </div>`;
}

/**
 * Generates a single-page A4 print-ready HTML document for any of the 6 templates.
 * @param {{templateId:string, lang:string, title?:string, goals?:string[], monthLabel?:string, values?:number[], includeCycle?:boolean}} opts
 */
export function renderPrintableTemplateA4(opts) {
  const ar = opts.lang !== 'en';
  const tpl = PRINT_TEMPLATES_V10.find(x => x.id === opts.templateId) || PRINT_TEMPLATES_V10[0];
  const heading = opts.title?.trim() || (ar ? tpl.ar : tpl.en);
  const rawGoals = (opts.goals || []).map(g => String(g || '').trim()).filter(Boolean);
  const defaultGoals = ar
    ? ['شرب 8 أكواب ماء', 'نوم 7–8 ساعات', 'مشي أو حركة 20 د', 'قراءة أو مذاكرة 30 د', 'ترتيب الغرفة 10 د', 'وجبة متوازنة', 'لحظة هدوء وتنفس', 'مراجعة أهداف الغد']
    : ['Drink 8 glasses water', 'Sleep 7–8 hours', '20 min walk / move', '30 min read / study', '10 min tidy space', 'Balanced meal', 'Calm breathing break', 'Plan tomorrow'];
  const goals = (rawGoals.length ? rawGoals : defaultGoals).slice(0, 12);
  const days = tpl.days;

  let bodyHtml = '';
  if (tpl.id === 'calm_daily') {
    bodyHtml = `<div style="display:grid;grid-template-columns:1.1fr .9fr;gap:12px;margin-top:10px">
      <div style="border:1px solid #DFC4CC;border-radius:10px;padding:10px">
        <b style="color:#7B3F52;font-size:12px">${ar ? 'أولويات اليوم' : 'Top Priorities'}</b>
        ${Array.from({ length: 6 }, () => `<div style="display:flex;gap:8px;align-items:center;border-bottom:1px dashed #E5CFD6;padding:10px 0"><span style="width:14px;height:14px;border:1.5px solid #7B3F52;border-radius:4px;display:inline-block"></span><span style="flex:1"></span></div>`).join('')}
        <div style="margin-top:12px"><b style="color:#7B3F52;font-size:11px">${ar ? 'امتنان اليوم' : 'Gratitude'}</b>
          <div style="height:56px;border-bottom:1px dashed #E5CFD6"></div>
        </div>
      </div>
      <div style="border:1px solid #DFC4CC;border-radius:10px;padding:10px">
        <b style="color:#7B3F52;font-size:12px">${ar ? 'جدول الوقت' : 'Time Blocks'}</b>
        ${['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00'].map(h => `<div style="display:flex;gap:8px;border-bottom:1px dashed #E5CFD6;padding:7px 0;font-size:10px"><b style="width:38px;color:#7B3F52">${h}</b><span></span></div>`).join('')}
        <div style="margin-top:12px"><b style="color:#7B3F52;font-size:11px">${ar ? 'أكواب الماء' : 'Water'}</b>
          <div style="display:flex;gap:5px;margin-top:6px">${Array.from({ length: 8 }, () => `<span style="width:18px;height:20px;border:1.2px solid #7B3F52;border-radius:3px 3px 6px 6px;display:inline-block"></span>`).join('')}</div>
        </div>
      </div>
    </div>`;
  } else if (tpl.id === 'weekly_budget') {
    bodyHtml = `<div style="display:grid;gap:10px;margin-top:8px">
      <table style="width:100%;border-collapse:collapse;font-size:10px">
        <thead><tr style="background:#F7E5EA"><th style="border:1px solid #DFC4CC;padding:6px;text-align:start">${ar ? 'الهدف / البند' : 'Goal / Item'}</th>
        ${Array.from({ length: 7 }, (_, i) => `<th style="border:1px solid #DFC4CC;padding:4px;width:28px">${i + 1}</th>`).join('')}</tr></thead>
        <tbody>${goals.slice(0, 7).map(g => `<tr><td style="border:1px solid #DFC4CC;padding:6px">${esc(g)}</td>${Array.from({ length: 7 }, () => `<td style="border:1px solid #DFC4CC;text-align:center">☐</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div style="border:1px solid #DFC4CC;border-radius:8px;padding:8px;font-size:10px"><b style="color:#7B3F52">${ar ? 'ملخص الدخل والمصاريف' : 'Income & Expenses'}</b>
          ${Array.from({ length: 5 }, () => `<div style="border-bottom:1px dashed #E5CFD6;height:22px"></div>`).join('')}</div>
        <div style="border:1px solid #DFC4CC;border-radius:8px;padding:8px;font-size:10px"><b style="color:#7B3F52">${ar ? 'هدف الادخار وملاحظات' : 'Savings & Notes'}</b>
          ${Array.from({ length: 5 }, () => `<div style="border-bottom:1px dashed #E5CFD6;height:22px"></div>`).join('')}</div>
      </div>
      ${buildProgressGraphSvg(7, opts.values, ar)}
    </div>`;
  } else {
    const isMonth = days >= 28;
    const labelW = isMonth ? '18%' : '28%';
    const pctW = '5%';
    const dayW = `${((100 - (isMonth ? 23 : 33)) / days).toFixed(2)}%`;
    const fontSize = isMonth ? '7px' : '9px';
    const rowH = isMonth ? '17px' : '19px';
    const cells = Array.from({ length: days }, () => `<td style="border:1px solid #DFC4CC;text-align:center;width:${dayW};height:${rowH};font-size:${fontSize};padding:0"></td>`).join('');
    bodyHtml = `<table style="width:100%;table-layout:fixed;border-collapse:collapse;margin-top:6px;font-size:${fontSize}">
      <thead><tr style="background:#F7E5EA">
        <th style="border:1px solid #DFC4CC;padding:4px 5px;text-align:start;width:${labelW}">${ar ? 'العادة / الهدف اليومي' : 'Daily Habit / Goal'}</th>
        ${Array.from({ length: days }, (_, i) => `<th style="border:1px solid #DFC4CC;padding:2px 0;width:${dayW}">${i + 1}</th>`).join('')}
        <th style="border:1px solid #DFC4CC;padding:2px 0;width:${pctW}">%</th>
      </tr></thead>
      <tbody>
        ${goals.map(g => `<tr><td style="border:1px solid #DFC4CC;padding:3px 5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(g)}</td>${cells}<td style="border:1px solid #DFC4CC"></td></tr>`).join('')}
        <tr style="background:#FFF5F7;font-weight:700"><td style="border:1px solid #DFC4CC;padding:3px 5px">${ar ? 'نسبة اليوم %' : 'Day %'}</td>${Array.from({ length: days }, () => `<td style="border:1px solid #DFC4CC;height:16px"></td>`).join('')}<td style="border:1px solid #DFC4CC"></td></tr>
      </tbody>
    </table>
    ${buildProgressGraphSvg(days, opts.values, ar)}`;
  }

  return `<div class="a4-v10-sheet" dir="${ar ? 'rtl' : 'ltr'}" style="width:194mm;max-width:100%;height:279mm;max-height:279mm;padding:8mm;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;background:#fff;color:#3A232D;font-family:'Segoe UI','Noto Sans Arabic',Tahoma,sans-serif;overflow:hidden;border:1px solid #EAD6DC;page-break-inside:avoid;break-inside:avoid">
    <div>
    <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #D99AA8;padding-bottom:6px">
      <div>
        <div style="font-size:15px;font-weight:800;color:#7B3F52">${esc(heading)}</div>
        <div style="font-size:10px;color:#5E404B">${esc(opts.monthLabel || (ar ? 'الشهر / الأسبوع: ____________' : 'Month / Week: ____________'))}</div>
      </div>
      <div style="text-align:end;font-size:10px;color:#7B3F52"><b>BloomDay ♡</b><br>${ar ? 'صفحة A4 جاهزة للطباعة' : 'Print-ready A4'}</div>
    </div>
    ${bodyHtml}
    </div>
    <div style="margin-top:6px;font-size:8.5px;color:#5E404B;display:flex;justify-content:space-between">
      <span>${ar ? 'ملاحظات سريعة / مكافأة نهاية الفترة: ________________________' : 'Notes / Reward: ________________________'}</span>
      <span>${ar ? 'استمري بخطوات لطيفة كل يوم ♡' : 'Gentle progress every day ♡'}</span>
    </div>
  </div>`;
}
