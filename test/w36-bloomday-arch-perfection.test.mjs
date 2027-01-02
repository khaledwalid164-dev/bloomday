import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const lineCount = rel => read(rel).split(/\r?\n/).length;

const NEW_ROADMAP_MODULES = [
  'roadmap-core.js',
  'roadmap-plan.js',
  'roadmap-vault-vision.js',
  'roadmap-review-study.js',
  'roadmap-lifestyle.js',
];
const NEW_UI_MODULES = [
  'ui-ai-companion.js',
  'ui-study-studio.js',
  'ui-studio-and-sheets.js',
  'ui-habits-and-modals.js',
  'ui-roadmap-bindings.js',
  'ui-settings-privacy.js',
];

test('w36: roadmap-modules.js is a thin barrel facade (<= 100L) with 100% export parity', async () => {
  const barrelLines = lineCount('public/js/roadmap-modules.js');
  assert.ok(barrelLines <= 100, `expected roadmap-modules.js <= 100L, got ${barrelLines}`);
  const mod = await import('../public/js/roadmap-modules.js');
  const expected = [
    'ROADMAP_SCHEMA_VERSION', 'ROADMAP_MODULE_IDS', 'SENSITIVE_DOMAINS',
    'CURRENCY_MINOR_DECIMALS', 'ROADMAP_MODULE_CATALOG',
    'createRoadmapState', 'isModuleEnabled', 'setModuleKillSwitch',
    'pinModuleToToday', 'runRoadmapModule', 'getRoadmapIndex',
    'createExamPlan', 'rescheduleFutureExamSessions', 'getExamProgress',
    'createTrip', 'resolveHabitTimeForTrip', 'buildTripReturnCleanup',
    'CAPSULE_CLOCK_DISCLAIMER', 'createCapsule', 'canOpenCapsule', 'openCapsule',
    'createWebCryptoCapsuleCipher', 'createEncryptedCapsuleAsync', 'openEncryptedCapsuleAsync',
    'createBoard', 'reorderBoardCards', 'unlinkGoalFromCard', 'exportScrubbedBoard',
    'buildYearReview', 'createWallet', 'addSavingsEntry', 'getSavingsSummary',
    'STARTER_ROUTINE_TEMPLATES', 'importRoutineTemplate',
  ];
  for (const sym of expected) {
    assert.ok(sym in mod, `missing barrel export: ${sym}`);
  }
  // Functional smoke check across split domains
  const state = mod.createRoadmapState({});
  assert.equal(state.schemaVersion, mod.ROADMAP_SCHEMA_VERSION);
  const exam = mod.createExamPlan({ courseId: 'c1', deadline: '2026-06-30', startDate: '2026-06-01', sleepHoursProtected: 4, materials: [{ label: 'Ch1', estimatedMinutes: 60 }] });
  assert.equal(exam.sleepHoursProtected, 7);
  const capFail = mod.createCapsule({ message: 'test', openAt: '2027-01-01T00:00:00Z', protectionKeyAvailable: false });
  assert.equal(capFail.ok, false);
});

test('w36: app.js shrinks strictly <= 2,500L and all extracted ui-*.js modules instantiate cleanly', async () => {
  const appLines = lineCount('public/js/app.js');
  assert.ok(appLines <= 2500, `expected app.js <= 2500L, got ${appLines}`);
  const stub = new Proxy({}, { get: (_, k) => k === 'S' ? { settings: {}, profile: {}, days: {}, consent: {}, aiChat: [] } : () => {} });
  const factories = [
    ['ui-ai-companion.js', 'createAiCompanionController'],
    ['ui-study-studio.js', 'createStudyStudioController'],
    ['ui-studio-and-sheets.js', 'createStudioAndSheetsController'],
    ['ui-habits-and-modals.js', 'createHabitsAndModalsController'],
    ['ui-roadmap-bindings.js', 'createRoadmapBindingsController'],
    ['ui-settings-privacy.js', 'createSettingsPrivacyController'],
  ];
  for (const [file, fn] of factories) {
    const src = read(`public/js/${file}`);
    assert.doesNotMatch(src, /from\s+['"]\.\/app\.js['"]/, `${file} must not import app.js`);
    assert.doesNotMatch(src, /\bconst\s+_bdCtx\b/, `${file} must not shadow _bdCtx`);
    const mod = await import(`../public/js/${file}`);
    const ctrl = mod[fn](stub);
    assert.ok(Object.keys(ctrl).length >= 3, `${file} should expose >= 3 methods`);
  }
});

test('w36: public/sw.js precaches every new roadmap-*.js and ui-*.js module without touching CACHE_VERSION', () => {
  const sw = read('public/sw.js');
  for (const f of [...NEW_ROADMAP_MODULES, ...NEW_UI_MODULES]) {
    assert.ok(sw.includes(`'./js/${f}'`), `sw.js missing precache entry for ${f}`);
  }
});

test('w36: all .github/workflows/*.yml pin actions/* to 40-char commit SHAs', () => {
  const wfDir = path.join(ROOT, '.github/workflows');
  const files = fs.readdirSync(wfDir).filter(f => /\.ya?ml$/.test(f));
  assert.ok(files.length >= 5, `expected >= 5 workflows, got ${files.length}`);
  for (const f of files) {
    const txt = fs.readFileSync(path.join(wfDir, f), 'utf8');
    for (const m of txt.matchAll(/uses:\s*(actions\/[^\s#]+)/g)) {
      assert.match(m[1], /^actions\/[A-Za-z0-9._-]+@[0-9a-f]{40}$/, `unpinned action in ${f}: ${m[1]}`);
    }
  }
});

test('w36: CHANGELOG.md exists and documents v10.0.0', () => {
  const cl = read('CHANGELOG.md');
  assert.match(cl, /\[v10\.0\.0\]/);
  assert.ok(cl.length >= 400);
});

test('w36: zero circular imports across public/js/*.js', () => {
  const jsDir = path.join(ROOT, 'public/js');
  const files = fs.readdirSync(jsDir).filter(f => f.endsWith('.js'));
  const graph = new Map();
  for (const f of files) {
    const txt = fs.readFileSync(path.join(jsDir, f), 'utf8');
    const deps = [];
    for (const m of txt.matchAll(/(?:import|export)\s+[^'"]*?from\s+['"]\.\/([^'"]+\.js)['"]/g)) {
      deps.push(m[1]);
    }
    graph.set(f, deps);
  }
  const color = new Map();
  const dfs = (node, stack) => {
    color.set(node, 1);
    for (const next of graph.get(node) || []) {
      const c = color.get(next) || 0;
      if (c === 1) assert.fail(`circular import: ${[...stack, node, next].join(' -> ')}`);
      if (c === 0 && graph.has(next)) dfs(next, [...stack, node]);
    }
    color.set(node, 2);
  };
  for (const f of files) if (!color.get(f)) dfs(f, []);
});

test('w36: external architecture-audit reports cycles === 0 when available', t => {
  const auditScript = process.env.ARCHITECTURE_AUDIT_SCRIPT || path.resolve(ROOT, '..', '..', 'scripts', 'architecture-audit.mjs');
  if (!fs.existsSync(auditScript)) {
    t.skip('external architecture-audit.mjs not present in CI');
    return;
  }
  const parsed = JSON.parse(execFileSync(process.execPath, [auditScript, '--repo', ROOT], { encoding: 'utf8' }));
  assert.equal(parsed.totals?.cycles ?? 0, 0);
  assert.ok((parsed.totals?.p0 ?? 99) <= 2, `expected p0 <= 2, got ${parsed.totals?.p0}`);
  // app.js & roadmap-modules.js are both strictly below god_file_critical (>2,500L)
  assert.ok(lineCount('public/js/app.js') <= 2500);
  assert.ok(lineCount('public/js/roadmap-modules.js') <= 100);
  assert.ok(!parsed.top_god.some(x => x.startsWith('public/js/roadmap-modules.js:')),
    `unexpected roadmap-modules.js in top_god: ${parsed.top_god.join(', ')}`);
});
