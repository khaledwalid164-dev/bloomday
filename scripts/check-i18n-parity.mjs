#!/usr/bin/env node
// Standalone CI check for L1 bilingual AR/EN parity, C01 assistantName = null rules,
// X19 zero outbound CDN links on clean load, and hardcoded nav label detection.
// Exits 0 only on 100% parity & zero hard errors.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const i18nPath = path.join(rootDir, 'public', 'js', 'i18n.js');
const indexPath = path.join(rootDir, 'public', 'index.html');
const appPath = path.join(rootDir, 'public', 'js', 'app.js');
const privacyPath = path.join(rootDir, 'public', 'privacy.html');

const errors = [];
const warnings = [];

function flattenEntries(obj, prefix = '', out = {}) {
  if (!obj || typeof obj !== 'object') return out;
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => {
      const k = prefix ? `${prefix}[${i}]` : `[${i}]`;
      if (v && typeof v === 'object') flattenEntries(v, k, out);
      else out[k] = v;
    });
    return out;
  }
  for (const [key, val] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (val && typeof val === 'object') flattenEntries(val, next, out);
    else out[next] = val;
  }
  return out;
}

function placeholdersOf(val) {
  if (typeof val !== 'string') return [];
  return Array.from(new Set(val.match(/\{[a-zA-Z0-9_]+\}/g) || [])).sort();
}

function typeOfVal(v) {
  if (Array.isArray(v)) return 'array';
  return typeof v;
}

const i18nMod = await import(pathToFileURL(i18nPath).href);
const { T } = i18nMod;

if (!T || typeof T.ar !== 'object' || typeof T.en !== 'object') {
  errors.push('i18n.js does not export T.ar and T.en objects.');
} else {
  const arFlat = flattenEntries(T.ar);
  const enFlat = flattenEntries(T.en);
  const arKeys = Object.keys(arFlat).sort();
  const enKeys = Object.keys(enFlat).sort();

  for (const k of arKeys) {
    if (!Object.prototype.hasOwnProperty.call(enFlat, k)) {
      errors.push(`Missing EN key: T.en.${k}`);
    }
  }
  for (const k of enKeys) {
    if (!Object.prototype.hasOwnProperty.call(arFlat, k)) {
      errors.push(`Missing AR key: T.ar.${k}`);
    }
  }

  for (const k of arKeys) {
    if (!Object.prototype.hasOwnProperty.call(enFlat, k)) continue;
    const arV = arFlat[k];
    const enV = enFlat[k];
    if (typeOfVal(arV) !== typeOfVal(enV)) {
      errors.push(`Type mismatch for ${k}: ar=${typeOfVal(arV)} vs en=${typeOfVal(enV)}`);
      continue;
    }
    if (typeof arV === 'string' && arV.trim() === '') {
      errors.push(`Empty string value: T.ar.${k}`);
    }
    if (typeof enV === 'string' && enV.trim() === '') {
      errors.push(`Empty string value: T.en.${k}`);
    }
    const pa = placeholdersOf(arV).join(',');
    const pe = placeholdersOf(enV).join(',');
    if (pa !== pe) {
      errors.push(`Placeholder mismatch for ${k}: ar=[${pa}] vs en=[${pe}]`);
    }
  }

  // Check nested exported bilingual tables for missing ar/en or empty strings
  const bilingualTables = ['CATS', 'LEVELS', 'BADGES', 'MOODS', 'ENERGY'];
  for (const name of bilingualTables) {
    const tbl = i18nMod[name];
    if (!tbl) continue;
    const items = Array.isArray(tbl) ? tbl.map((v, i) => [String(i), v]) : Object.entries(tbl);
    for (const [k, v] of items) {
      if (!v || typeof v !== 'object') continue;
      for (const field of [v, v.n, v.desc, v.reply]) {
        if (field && typeof field === 'object' && ('ar' in field || 'en' in field)) {
          if (typeof field.ar !== 'string' || !field.ar.trim()) {
            errors.push(`Empty/missing ar in ${name}.${k}`);
          }
          if (typeof field.en !== 'string' || !field.en.trim()) {
            errors.push(`Empty/missing en in ${name}.${k}`);
          }
        }
      }
    }
  }

  // C01 legacy warnings inside i18n.js (reported clearly; hard gate applies to owned UI/app files)
  const nameRe = /\b(bloomie|kareem)\b|(?:^|\s)(بلوم|كريم)(?:\s|[.,،:!·]|$)/i;
  for (const lang of ['ar', 'en']) {
    const flat = lang === 'ar' ? arFlat : enFlat;
    for (const [k, v] of Object.entries(flat)) {
      if (typeof v === 'string' && nameRe.test(v) && !/bloomday/i.test(v)) {
        warnings.push(`Legacy i18n.js C01 mention (read-only file outside Worker 3A): T.${lang}.${k}`);
      }
    }
  }
}

// Validate owned UI files for X19, C01, and hardcoded nav labels
const indexHtml = fs.readFileSync(indexPath, 'utf8');
const appJs = fs.readFileSync(appPath, 'utf8');
const privacyHtml = fs.readFileSync(privacyPath, 'utf8');

// X19: Zero external fonts / flagcdn in index.html & privacy.html
for (const [fname, content] of [['index.html', indexHtml], ['privacy.html', privacyHtml]]) {
  if (/fonts\.googleapis\.com/i.test(content)) errors.push(`X19 violation: fonts.googleapis.com found in ${fname}`);
  if (/fonts\.gstatic\.com/i.test(content)) errors.push(`X19 violation: fonts.gstatic.com found in ${fname}`);
  if (/flagcdn\.com/i.test(content)) errors.push(`X19 violation: flagcdn.com found in ${fname}`);
}

// Ensure flagImgHTML (flagcdn.com) is never called unconditionally in app.js
if (/\bflagImgHTML\s*\(/.test(appJs.replace(/^\s*\/\/.*$/gm, ''))) {
  // Allow only inside consent-gated local helper if explicitly guarded
  const helperSafe = /externalMedia\s*===\s*true[\s\S]{0,120}flagImgHTML/.test(appJs);
  if (!helperSafe) {
    errors.push('X19 violation: unguarded flagImgHTML() call in app.js may trigger flagcdn.com on clean boot.');
  }
}

// C01: assistantName must default to null; no suggested names or placeholders
const appCodeNoComments = appJs.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
if (/assistantName\s*:\s*['"`][^'"`]+['"`]/.test(appCodeNoComments)) {
  errors.push('C01 violation: assistantName has a non-null default string in app.js.');
}
if (/id=["']setAssistantName["'][^>]*placeholder\s*=/.test(appCodeNoComments) ||
    /id=["']custAssistantName["'][^>]*placeholder\s*=/.test(appCodeNoComments)) {
  errors.push('C01 violation: assistantName input must NOT have a placeholder attribute.');
}
if (/\b(bloomie|kareem)\b/i.test(indexHtml.replace(/<!--[\s\S]*?-->/g, ''))) {
  errors.push('C01 violation: hardcoded assistant name (Bloomie/Kareem) found in index.html.');
}
if (/(?:^|[^\p{L}])(بلوم|كريم)(?:[^\p{L}]|$)/u.test(
  indexHtml.replace(/بلوم داي/g, '').replace(/<!--[\s\S]*?-->/g, '')
)) {
  errors.push('C01 violation: hardcoded Arabic assistant name (بلوم/كريم) found in index.html.');
}
if (/\b(bloomie|kareem)\b/i.test(privacyHtml)) {
  errors.push('C01 violation: hardcoded assistant name (Bloomie/Kareem) found in privacy.html.');
}
if (/['"`](Bloomie|Kareem|بلوم|كريم)['"`]/.test(appCodeNoComments)) {
  errors.push('C01 violation: hardcoded assistant name literal (Bloomie/Kareem/بلوم/كريم) found in app.js.');
}

// Verify 5 main nav tabs exist in index.html AND are dynamically localized in app.js
const navMatches = Array.from(indexHtml.matchAll(/<button[^>]*data-tab="([^"]+)"[^>]*>/g)).map(m => m[1]);
const expectedTabs = ['today', 'habits', 'ach', 'weekly', 'space'];
for (const tab of expectedTabs) {
  if (!navMatches.includes(tab)) {
    errors.push(`5-tab IA violation: missing nav button data-tab="${tab}" in index.html`);
  }
}
if (navMatches.length !== 5) {
  errors.push(`5-tab IA violation: expected 5 nav tabs in index.html, found ${navMatches.length} (${navMatches.join(', ')})`);
}
for (const tab of expectedTabs) {
  if (!new RegExp(`\\b${tab}\\s*:\\s*(tr\\(|'|")`).test(appJs) && !appJs.includes(`'${tab}'`) && !appJs.includes(`"${tab}"`)) {
    errors.push(`Nav localization violation: tab "${tab}" not referenced in app.js`);
  }
}
if (/aria-label=["']timer["']/i.test(appCodeNoComments)) {
  errors.push('BD-37 violation: hardcoded English aria-label="timer" found in app.js');
}
if (!/applyStaticLang\s*\(/.test(appCodeNoComments) || !/navAriaLabel|nav\.setAttribute\('aria-label'/.test(appCodeNoComments)) {
  errors.push('BD-37 violation: applyStaticLang() must localize #nav aria-label.');
}

// Print report
const arCount = T?.ar ? Object.keys(flattenEntries(T.ar)).length : 0;
const enCount = T?.en ? Object.keys(flattenEntries(T.en)).length : 0;
console.log(`check-i18n-parity: T.ar=${arCount} keys, T.en=${enCount} keys, tabs=${navMatches.join(',')}`);
console.log(`errors=${errors.length}, warnings=${warnings.length}`);
for (const w of warnings) console.warn(`WARN: ${w}`);
for (const e of errors) console.error(`ERROR: ${e}`);
process.exit(errors.length === 0 ? 0 : 1);
