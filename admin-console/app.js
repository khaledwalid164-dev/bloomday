// BloomDay Isolated Developer Console client script (safe textContent DOM only, zero innerHTML).

const I18N = {
  ar: {
    langToggle: 'English',
    title: 'لوحة المطور المعزولة',
    subtitle: 'ثلاثة مخازن SQLite مستقلة مع صلاحيات MFA منفصلة وسجل تدقيق خالٍ من المحتوى.',
    signedOut: 'غير مسجل',
    logout: 'إنهاء الجلسة',
    registered: 'حسابات مسجلة (guests غير محسوبة)',
    optNamed: 'موافقات تفضيل شهري',
    optSupport: 'موافقات ربط دعم',
    tickets: 'إجمالي التذاكر',
    identified: 'أشخاص معروفون مميزون',
    anonymous: 'تذاكر مجهولة',
    unresolved: 'مفتوحة',
    mutateBtn: 'اختبار منع تعديل الأصل',
    quarantineBtn: 'عزل معرّف ديني محليًا',
    accessDenied: 'الوصول مرفوض (403): هذا الدور لا يملك الصلاحية المطلوبة.'
  },
  en: {
    langToggle: 'العربية',
    title: 'Isolated Developer Console',
    subtitle: 'Three separate SQLite stores, simulated MFA RBAC, and payload-free access auditing.',
    signedOut: 'Signed out',
    logout: 'Sign out',
    registered: 'Registered accounts (guests excluded)',
    optNamed: 'Named-metrics opt-ins',
    optSupport: 'Support-link opt-ins',
    tickets: 'Total tickets',
    identified: 'Distinct identified users',
    anonymous: 'Anonymous tickets',
    unresolved: 'Unresolved',
    mutateBtn: 'Test immutable original guard',
    quarantineBtn: 'Quarantine religious ID locally',
    accessDenied: 'Access denied (403): current role lacks permission.'
  }
};

let lang = 'ar';
let currentChallenge = null;
let session = null;

function $(id) { return document.getElementById(id); }

function el(tag, attrs = {}, text = null) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  if (text !== null && text !== undefined) node.textContent = String(text);
  return node;
}

async function api(path, opts = {}) {
  const headers = { Accept: 'application/json', ...(opts.headers || {}) };
  if (session?.token) headers.Authorization = `Bearer ${session.token}`;
  if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, { ...opts, headers, cache: 'no-store', credentials: 'same-origin' });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

function makeKpi(label, value) {
  const box = el('div', { class: 'kpi' });
  box.append(el('small', { class: 'muted tiny' }, label), el('strong', { class: 'kpi-num' }, String(value)));
  return box;
}

function applyLang() {
  $('tabTelemetry').hidden = session?.role !== 'analytics';
  $('tabTelemetry').textContent = lang === 'ar' ? 'الأجهزة المشاركة' : 'Participating devices';
  $('telemetryTitle').textContent = lang === 'ar' ? 'إحصاءات المطوّر والأجهزة المشاركة' : 'Developer Telemetry & Participating Devices';
  $('refreshTelemetry').textContent = lang === 'ar' ? 'تحديث' : 'Refresh';
  const t = I18N[lang];
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  $('langToggle').textContent = t.langToggle;
  $('title').textContent = t.title;
  $('subtitle').textContent = t.subtitle;
  $('logoutBtn').textContent = t.logout;
  $('sessionBadge').textContent = session ? `${session.operatorId} · ${session.role}` : t.signedOut;
}

async function loadDirectory() {
  const t = I18N[lang];
  const sum = await api('/api/admin/directory/summary');
  const kpis = $('dirKpis');
  kpis.replaceChildren();
  if (!sum.ok) {
    kpis.append(el('p', { class: 'status-msg' }, `${sum.status}: ${t.accessDenied}`));
    return;
  }
  kpis.append(
    makeKpi(t.registered, sum.data.registered_accounts),
    makeKpi(t.optNamed, sum.data.named_metrics_opted_in),
    makeKpi(t.optSupport, sum.data.support_link_opted_in)
  );
  const dist = $('dirDistributions');
  dist.replaceChildren();
  const langCard = el('article', { class: 'mini-card' });
  langCard.append(el('h3', {}, 'Language'));
  for (const row of sum.data.byLanguage || []) langCard.append(el('p', {}, `${row.app_language}: ${row.count}`));
  const cCard = el('article', { class: 'mini-card' });
  cCard.append(el('h3', {}, 'Country (manual ISO-2)'));
  for (const row of sum.data.byCountry || []) cCard.append(el('p', {}, `${row.country}: ${row.count}`));
  dist.append(langCard, cCard);

  const profWrap = $('dirProfilesWrap');
  profWrap.replaceChildren();
  const prof = await api('/api/admin/directory/profiles');
  if (prof.ok) {
    for (const p of prof.data.profiles || []) {
      const card = el('article', { class: 'mini-card' });
      card.append(
        el('strong', {}, `${p.user_id} · ${p.display_name || '—'}`),
        el('p', { class: 'tiny muted' }, `lang=${p.app_language} · country=${p.country || 'unspecified'} · age=${p.age_status} · named_metrics=${p.named_metrics} · support_link=${p.support_link}`),
        p.favorite_category ? el('p', { class: 'tiny' }, `${p.favorite_month}: ${p.favorite_category}`) : el('span', {})
      );
      profWrap.append(card);
    }
  } else {
    profWrap.append(el('p', { class: 'tiny muted' }, `${prof.status}: ${t.accessDenied}`));
  }
}

async function loadMetrics() {
  const t = I18N[lang];
  const wrap = $('metricsRows');
  wrap.replaceChildren();
  const res = await api('/api/admin/metrics/totals');
  if (!res.ok) {
    wrap.append(el('p', { class: 'status-msg' }, `${res.status}: ${t.accessDenied}`));
    return;
  }
  const maxMins = Math.max(1, ...(res.data.totals || []).map((r) => r.active_minutes));
  for (const r of res.data.totals || []) {
    const card = el('article', { class: 'mini-card' });
    card.append(
      el('div', { class: 'row-between' }, `${r.month} · #${r.position} ${r.category} — ${r.active_minutes} min / ${r.contributors} contributors (mean ${r.mean_minutes})`),
      el('meter', { value: r.active_minutes, max: maxMins, class: 'metric-meter' })
    );
    wrap.append(card);
  }
}

async function loadFeedback() {
  const t = I18N[lang];
  const kpis = $('fbKpis');
  const groups = $('fbGroups');
  const list = $('fbTickets');
  kpis.replaceChildren();
  groups.replaceChildren();
  list.replaceChildren();
  const tri = await api('/api/admin/feedback/triage');
  if (!tri.ok) {
    kpis.append(el('p', { class: 'status-msg' }, `${tri.status}: ${t.accessDenied}`));
    return;
  }
  kpis.append(
    makeKpi(t.tickets, tri.data.overall.tickets),
    makeKpi(t.identified, tri.data.overall.identified_users),
    makeKpi(t.anonymous, tri.data.overall.anonymous_tickets),
    makeKpi(t.unresolved, tri.data.overall.unresolved)
  );
  for (const g of tri.data.groups || []) {
    groups.append(
      el('p', { class: 'tiny muted' }, `${g.category}/${g.cluster}/${g.kind}: tickets=${g.tickets}, identified_users=${g.identified_users}, anonymous=${g.anonymous_tickets}, priority=${g.highest_priority}`)
    );
  }
  const ticketsRes = await api('/api/admin/feedback/tickets');
  if (!ticketsRes.ok) {
    list.append(el('p', { class: 'tiny muted' }, `${ticketsRes.status}: ${t.accessDenied}`));
    return;
  }
  for (const tk of ticketsRes.data.tickets || []) {
    const d = el('details', { class: 'mini-card' });
    d.append(el('summary', {}, `${tk.id} · ${tk.category}/${tk.cluster} · ${tk.author_alias || 'anonymous'} · ${tk.state}`));
    d.append(el('p', {}, `ORIGINAL (immutable): ${tk.original}`));
    for (const s of tk.suggestions || []) {
      d.append(el('p', { class: 'tiny muted' }, `SUGGESTION DRAFT v${s.version}: ${s.summary} — ${s.idea}`));
    }
    const actions = el('div', { class: 'form-row' });
    const mutBtn = el('button', { type: 'button', class: 'pill' }, t.mutateBtn);
    mutBtn.addEventListener('click', async () => {
      const r = await api(`/api/admin/feedback/tickets/${encodeURIComponent(tk.id)}/original`, {
        method: 'PATCH',
        body: JSON.stringify({ original: 'edited' })
      });
      $('fbStatus').textContent = `HTTP ${r.status}: ${r.data.error || 'ok'}`;
    });
    const qBtn = el('button', { type: 'button', class: 'pill' }, t.quarantineBtn);
    qBtn.addEventListener('click', async () => {
      const r = await api(`/api/admin/feedback/tickets/${encodeURIComponent(tk.id)}/quarantine-religious`, {
        method: 'POST',
        body: JSON.stringify({ record_id: 'Q:2:255', source_version: '1.1', reason_code: 'lab_test' })
      });
      $('fbStatus').textContent = `HTTP ${r.status}: ${JSON.stringify(r.data)}`;
    });
    actions.append(mutBtn, qBtn);
    d.append(actions);
    list.append(d);
  }
}

async function loadAudit() {
  const t = I18N[lang];
  const wrap = $('auditRows');
  wrap.replaceChildren();
  const res = await api('/api/admin/audit');
  if (!res.ok) {
    wrap.append(el('p', { class: 'status-msg' }, `${res.status}: ${t.accessDenied}`));
    return;
  }
  for (const row of res.data.entries || []) {
    wrap.append(
      el('p', { class: 'tiny audit-line' }, `${row.ts} | ${row.actor_id} (${row.role}) | ${row.action} | ${row.target_ref || '-'} | ${row.outcome}${row.reason ? ` | reason=${row.reason}` : ''}`)
    );
  }
}

async function loadTelemetry() {
  const owner = session;
  const ar = lang === 'ar';
  const summary = $('telemetrySummary'), container = $('telemetryUsers');
  container.replaceChildren();
  summary.textContent = ar ? 'جارٍ التحديث…' : 'Refreshing…';
  const result = await api('/api/admin/developer-overview').catch(() => null);
  if (owner !== session) return;
  if (!result?.ok) {
    summary.textContent = ar ? 'إحصاءات الخادم المحلي غير متاحة.' : 'Local Worker telemetry unavailable.';
    return;
  }
  const { users, onlineNow, totalUsers } = result.data;
  summary.textContent = ar ? `نشط خلال آخر 6 دقائق: ${onlineNow} من ${totalUsers}`
    : `${onlineNow} of ${totalUsers} active in the last 6 minutes`;
  const table = el('table');
  const header = table.createTHead().insertRow();
  for (const label of ar ? ['الحالة','الاسم','المعرّف','الدولة','الوقت لكل قسم'] :
    ['Status','Name','Short ID','Country','Time per section']) header.append(el('th', { scope: 'col' }, label));
  const body = table.createTBody();
  for (const user of users) {
    const row = body.insertRow();
    const times = Object.entries(user.sectionSeconds).map(([k, s]) =>
      `${k} · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`).join('  /  ');
    const status = user.onlineNow ? (ar ? '🟢 متصل' : '🟢 Online') : (ar ? '⚪ غير متصل' : '⚪ Offline');
    for (const value of [status, user.displayName, user.shortId, user.countryCode, times]) {
      row.insertCell().textContent = value || '—';
    }
  }
  container.replaceChildren(table);
}
$('refreshTelemetry').addEventListener('click', loadTelemetry);

function showTab(tabName) {
  if (tabName === 'telemetry') loadTelemetry();
  for (const btn of document.querySelectorAll('.tab-btn')) {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  }
  for (const pane of document.querySelectorAll('.tab-pane')) {
    pane.hidden = pane.id !== `pane-${tabName}`;
  }
  if (!session) return;
  if (tabName === 'directory') loadDirectory();
  if (tabName === 'metrics') loadMetrics();
  if (tabName === 'feedback') loadFeedback();
  if (tabName === 'identity') loadAudit();
}

$('langToggle').addEventListener('click', () => {
  lang = lang === 'ar' ? 'en' : 'ar';
  applyLang();
});

$('challengeBtn').addEventListener('click', async () => {
  const res = await api('/api/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify({ role: $('roleSelect').value, operatorId: $('operatorInput').value })
  });
  if (!res.ok) {
    $('loginStatus').textContent = `HTTP ${res.status}: ${res.data.error}`;
    return;
  }
  currentChallenge = res.data.challengeId;
  $('mfaStep').hidden = false;
  $('mfaPreview').textContent = `LAB CODE: ${res.data.simulatedMfaCode}`;
  $('mfaCodeInput').value = res.data.simulatedMfaCode;
  $('loginStatus').textContent = 'Challenge issued (lab simulation only).';
});

$('verifyMfaBtn').addEventListener('click', async () => {
  const res = await api('/api/admin/auth/mfa', {
    method: 'POST',
    body: JSON.stringify({ challengeId: currentChallenge, code: $('mfaCodeInput').value })
  });
  if (!res.ok) {
    $('loginStatus').textContent = `HTTP ${res.status}: ${res.data.error}`;
    return;
  }
  session = res.data;
  $('loginPanel').hidden = true;
  $('workspace').hidden = false;
  $('logoutBtn').hidden = false;
  applyLang();
  showTab('directory');
});

$('logoutBtn').addEventListener('click', async () => {
  await api('/api/admin/auth/logout', { method: 'POST' });
  session = null;
  $('telemetryUsers').replaceChildren();
  $('telemetrySummary').textContent = '';
  currentChallenge = null;
  $('mfaStep').hidden = true;
  $('loginPanel').hidden = false;
  $('workspace').hidden = true;
  $('logoutBtn').hidden = true;
  applyLang();
});

for (const btn of document.querySelectorAll('.tab-btn')) {
  btn.addEventListener('click', () => showTab(btn.dataset.tab));
}

$('metSubmitBtn').addEventListener('click', async () => {
  const res = await api('/api/admin/metrics/totals', {
    method: 'POST',
    body: JSON.stringify({
      month: $('metMonth').value,
      category: $('metCat').value,
      contributors: Number($('metContrib').value),
      active_minutes: Number($('metMins').value)
    })
  });
  $('metStatus').textContent = `HTTP ${res.status}: ${res.data.error || 'accepted'}`;
  if (res.ok) loadMetrics();
});

$('revealBtn').addEventListener('click', async () => {
  const res = await api('/api/admin/identity/reveal', {
    method: 'POST',
    body: JSON.stringify({ alias: $('revealAlias').value, reason: $('revealReason').value })
  });
  $('revealStatus').textContent = res.ok
    ? `REVEALED: ${res.data.user_id} (${res.data.display_name}) — audited without payload`
    : `HTTP ${res.status}: ${res.data.error}`;
  loadAudit();
});

applyLang();
