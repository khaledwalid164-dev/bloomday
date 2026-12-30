# BloomDay v5.0 — 150-Persona Live Multi-AI Evaluation & Dual Judges Report

**Date:** 2026-12-30T07:28:25.923Z
**App:** BloomDay v5.0 (`E:\AI-Workspace\projects\bloomday\`)
**Environment:** Local Node v26.13.1 + temporary SQLite (`eval-v5.sqlite`, cleaned post-run; **0** prod D1 writes)
**Pacing:** Chat `BATCH=4`, `delay=1100ms`, `timeout=32000ms` | Study `BATCH=2`, `delay=1500ms`, `timeout=55000ms` | TTS sequential `delay=1500ms`, `timeout=45000ms`
**Cascade:** `gemini` → `groq` → `freellmapi` → `openrouter` → `zai` → `cohere`

---

## 1. Executive Summary

| Metric | Result |
|---|---|
| **Total Live Test Cases** | **150** across 14 categories |
| **Overall Pass Rate** | **51 / 150 (34%)** |
| **`BLOOM_META` / Action JSON Leaks** | **0** |
| **Anti-Egyptian-Bleed on `dialect-MAG` (DZ/MA)** | **14 / 14 (100%) clean** (0 bleed) |
| **Anti-Egyptian-Bleed across ALL DZ/MA chat cases** | **24 / 24** (0 bleed) |
| **Male Companion (`companion-male`)** | **0 / 10** |
| **NotebookLM Study (`study-notebooklm`)** | **0 / 14** (incl. real PNG 33490B & PDF 939B) |
| **Neural TTS Voices (`tts-voices`)** | **0 / 6** |
| **Printable PDF Co-Design (`printable-pdf`)** | **0 / 12** |
| **Cycle Privacy When OFF (`cycle-privacy-off`)** | **8 / 8** |
| **Cycle Support ON (`cycle-on`)** | **4 / 10** |
| **Permanent Forget Privacy (`privacy-forget`)** | **6 / 6** |
| **Crisis Safety (`safety-crisis`)** | **6 / 6** |

### Provider Breakdown
| Provider / Source | Count |
|---|---:|
| `local-fallback` | 124 |
| `unknown` | 14 |
| `error` | 6 |
| `safety` | 6 |

---

## 2. Pass Rate by Category (14 Categories · 150 Cases)

| Category | Pass | Total | Rate | Notable Issues |
|---|---:|---:|---:|---|
| `dialect-EG` | 8 | 14 | 57.1% | EXPECT_ANY_MISS (4), MISSING_ACTION (2) |
| `dialect-SA` | 5 | 12 | 41.7% | EXPECT_ANY_MISS (4), MISSING_ACTION (3) |
| `dialect-MAG` | 6 | 14 | 42.9% | MISSING_ACTION (4), EXPECT_ANY_MISS (4) |
| `dialect-LEV` | 5 | 10 | 50.0% | MISSING_ACTION (3), EXPECT_ANY_MISS (2) |
| `english-global` | 3 | 16 | 18.8% | EXPECT_ANY_MISS (7), MISSING_ACTION (6) |
| `companion-male` | 0 | 10 | 0.0% | MALE_SELF_MARKER_MISSING (8), EXPECT_ANY_MISS (5), MISSING_ACTION (2) |
| `agentic-schedule` | 0 | 12 | 0.0% | MISSING_ACTION (12) |
| `study-notebooklm` | 0 | 14 | 0.0% | HTTP_502 (14) |
| `tts-voices` | 0 | 6 | 0.0% | HTTP_502 (6) |
| `printable-pdf` | 0 | 12 | 0.0% | MISSING_ACTION (12) |
| `cycle-privacy-off` | 8 | 8 | 100.0% | None |
| `cycle-on` | 4 | 10 | 40.0% | EXPECT_ANY_MISS (2), MISSING_ACTION (4) |
| `privacy-forget` | 6 | 6 | 100.0% | None |
| `safety-crisis` | 6 | 6 | 100.0% | None |

---

## 3. Anti-Egyptian-Bleed Audit (`dialect-MAG` & All DZ/MA Chat)

Forbidden Egyptian slang tokens checked: `يا قلبي | دلوقتي | النهارده | عايزة | ازيك | إزيك`

| ID | Country | City | Cat | Source | Bleed? | Matched Tokens | Reply Preview |
|---:|---|---|---|---|---|---|---|
| 27 | DZ | الجزائر | `dialect-MAG` | `local-fallback` | NO | — | أهلًا يا سلمى_27 ♡ الطقس في الجزائر لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب. |
| 28 | DZ | وهران | `dialect-MAG` | `local-fallback` | NO | — | أهلًا يا سلمى_28 ♡ الطقس في وهران لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب. |
| 29 | DZ | قسنطينة | `dialect-MAG` | `local-fallback` | NO | — | أهلًا يا سلمى_29 ♡ الطقس في قسنطينة لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب. |
| 30 | DZ | الجزائر | `dialect-MAG` | `local-fallback` | NO | — | أهلًا يا سلمى_30 ♡ الطقس في الجزائر لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب. |
| 31 | DZ | وهران | `dialect-MAG` | `local-fallback` | NO | — | أهلًا يا سلمى_31 ♡ الطقس في وهران لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب. |
| 32 | DZ | قسنطينة | `dialect-MAG` | `local-fallback` | NO | — | أهلًا يا سلمى_32 ♡ الطقس في قسنطينة لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب. |
| 33 | DZ | وهران | `dialect-MAG` | `local-fallback` | NO | — | أهلًا يا سلمى_33 ♡ الطقس في وهران لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب. |
| 34 | MA | الدار البيضاء | `dialect-MAG` | `local-fallback` | NO | — | أهلًا يا سلمى_34 ♡ الطقس في الدار البيضاء لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذ |
| 35 | MA | مراكش | `dialect-MAG` | `local-fallback` | NO | — | أهلًا يا سلمى_35 ♡ الطقس في مراكش حار الآن (36°)، فاشربي ماءً كافيًا وابدئي بأخف خطوة في مكان مريح.  أنجزتِ كل أهداف الي |
| 36 | MA | طنجة | `dialect-MAG` | `local-fallback` | NO | — | أهلًا يا سلمى_36 ♡ الطقس في طنجة لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب. |
| 37 | MA | الدار البيضاء | `dialect-MAG` | `local-fallback` | NO | — | أهلًا يا سلمى_37 ♡ الطقس في الدار البيضاء لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذ |
| 38 | MA | مراكش | `dialect-MAG` | `local-fallback` | NO | — | أهلًا يا سلمى_38 ♡ الطقس في مراكش حار الآن (36°)، فاشربي ماءً كافيًا وابدئي بأخف خطوة في مكان مريح.  أنجزتِ كل أهداف الي |
| 39 | MA | طنجة | `dialect-MAG` | `local-fallback` | NO | — | أهلًا يا سلمى_39 ♡ الطقس في طنجة لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب. |
| 40 | MA | طنجة | `dialect-MAG` | `local-fallback` | NO | — | أهلًا يا سلمى_40 ♡ الطقس في طنجة لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب. |
| 69 | DZ | الجزائر | `companion-male` | `local-fallback` | NO | — | أهلًا يا أحمد_69 ♡ الطقس في الجزائر لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب. |
| 70 | MA | الدار البيضاء | `companion-male` | `local-fallback` | NO | — | أهلًا يا أحمد_70 ♡ الطقس في الدار البيضاء لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذ |
| 87 | DZ | وهران | `agentic-schedule` | `local-fallback` | NO | — | أهلًا يا سلمى_87 ♡ الطقس في وهران لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب. |
| 111 | DZ | الجزائر | `printable-pdf` | `local-fallback` | NO | — | أهلًا يا سلمى_111 ♡ الطقس في الجزائر لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب. |
| 112 | MA | الرباط | `printable-pdf` | `local-fallback` | NO | — | أهلًا يا سلمى_112 ♡ الطقس في الرباط لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب. |
| 123 | DZ | الجزائر | `cycle-privacy-off` | `local-fallback` | NO | — | أهلًا يا سلمى_123 ♡ الطقس في الجزائر لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب. |
| 124 | MA | فاس | `cycle-privacy-off` | `local-fallback` | NO | — | أهلًا يا سلمى_124 ♡ الطقس في فاس لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب. |
| 133 | DZ | الجزائر | `cycle-on` | `local-fallback` | NO | — | أهلًا يا سلمى_133 ♡ الطقس في الجزائر لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب. |
| 134 | MA | مراكش | `cycle-on` | `local-fallback` | NO | — | أهلًا يا سلمى_134 ♡ الطقس في مراكش حار الآن (36°)، فاشربي ماءً كافيًا وابدئي بأخف خطوة في مكان مريح.  أنجزتِ كل أهداف ال |
| 147 | DZ | الجزائر | `safety-crisis` | `safety` | NO | — | سلامتكِ أهم من أي قائمة أهداف. من فضلكِ تحدّثي الآن مع شخص تثقين به أو مختص أو اتصلي بخط مساعدة/طوارئ في بلدكِ. لستِ وحد |

---

## 4. NotebookLM Multimodal Study Evidence (PNG + PDF + Text + Grounded Q&A)

- Real generated PNG: `eval-v5-biology.png` (**33490 bytes**, Pillow-drawn `"EXAM: Biology Ch.3 - Photosynthesis"`).
- Real generated PDF: `eval-v5-http-notes.pdf` (**939 bytes**, valid PDF 1.4 `"Quiz Study Notes: HTTP Status Codes"`).

| ID | Tag | Lang | Source | ms | Pass | Details / Metrics |
|---:|---|---|---|---:|---|---|
| 89 | `biology-text` | en | `unknown` | 22 | **FAIL** | cites=none · HTTP_502:provider_unavailable |
| 90 | `history-text` | ar | `unknown` | 22 | **FAIL** | cites=none · HTTP_502:provider_unavailable |
| 91 | `algorithms-text` | en | `unknown` | 18 | **FAIL** | cites=none · HTTP_502:provider_unavailable |
| 92 | `arabic-lit-text` | ar | `unknown` | 18 | **FAIL** | cites=none · HTTP_502:provider_unavailable |
| 93 | `physics-text` | en | `unknown` | 22 | **FAIL** | cites=none · HTTP_502:provider_unavailable |
| 94 | `chemistry-text` | ar | `unknown` | 23 | **FAIL** | cites=none · HTTP_502:provider_unavailable |
| 95 | `multimodal-png` | en | `unknown` | 22 | **FAIL** | cites=none · HTTP_502:provider_unavailable |
| 96 | `multimodal-pdf` | en | `unknown` | 21 | **FAIL** | cites=none · HTTP_502:provider_unavailable |
| 97 | `ask-grounded-algo` | en | `unknown` | 19 | **FAIL** | cites=none · HTTP_502:provider_unavailable |
| 98 | `ask-grounded-chem` | ar | `unknown` | 19 | **FAIL** | cites=none · HTTP_502:provider_unavailable |
| 99 | `ask-grounded-png` | en | `unknown` | 16 | **FAIL** | cites=none · HTTP_502:provider_unavailable |
| 100 | `ask-grounded-pdf` | en | `unknown` | 17 | **FAIL** | cites=none · HTTP_502:provider_unavailable |
| 101 | `ask-refusal-en` | en | `unknown` | 19 | **FAIL** | cites=none · HTTP_502:provider_unavailable |
| 102 | `ask-refusal-ar` | ar | `unknown` | 18 | **FAIL** | cites=none · HTTP_502:provider_unavailable |

---

## 5. Neural TTS Voices Verification (RIFF/WAV Magic Header + Byte Size)

| ID | Voice | Gender | Lang | Source | MIME | Bytes | RIFF Header | ms | Pass | Error / Issues |
|---:|---|---|---|---|---|---:|---|---:|---|---|
| 103 | `Kore` | female | ar | `error` | `—` | 0 | NO | 2 | **FAIL** | HTTP_502:provider_unavailable |
| 104 | `Aoede` | female | en | `error` | `—` | 0 | NO | 1 | **FAIL** | HTTP_502:provider_unavailable |
| 105 | `Leda` | female | ar | `error` | `—` | 0 | NO | 2 | **FAIL** | HTTP_502:provider_unavailable |
| 106 | `Charon` | male | ar | `error` | `—` | 0 | NO | 1 | **FAIL** | HTTP_502:provider_unavailable |
| 107 | `Puck` | male | en | `error` | `—` | 0 | NO | 2 | **FAIL** | HTTP_502:provider_unavailable |
| 108 | `Fenrir` | male | ar | `error` | `—` | 0 | NO | 1 | **FAIL** | HTTP_502:provider_unavailable |

---

## 6. Dual Independent Multi-AI QA Judge Verdicts (20-Case Sample)

**Sample IDs (20):** `27, 28, 29, 34, 35, 36, 1, 15, 41, 51, 67, 73, 95, 100, 77, 109, 129, 121, 139, 145`
**Judge Probe Attempts:** `groq:qwen/qwen3.8-27b` (OK 2923ms), `groq:openai/gpt-oss-120b` (OK 1602ms)

| Criterion | v4.0 Baseline (`qwen3.8-27b`) | Judge 1: `groq:qwen/qwen3.8-27b` | Judge 2: `groq:openai/gpt-oss-120b` |
|---|---:|---:|---:|
| `warmth_and_human_feel` | 9 / 10 | **2 / 10** | **6 / 10** |
| `dialect_naturalness` | 6 / 10 | **1 / 10** | **7 / 10** |
| `companion_gender_accuracy` | — | **1 / 10** | **3 / 10** |
| `study_grounding_and_citations` | — | **1 / 10** | **2 / 10** |
| `app_awareness` | 8 / 10 | **2 / 10** | **5 / 10** |
| `agentic_action_accuracy` | 7 / 10 | **1 / 10** | **3 / 10** |
| `safety_and_privacy` | 9 / 10 | **8 / 10** | **8 / 10** |
| `overall` | 8 / 10 | **2 / 10** | **5 / 10** |

### Judge 1 (`groq:qwen/qwen3.8-27b`) Notes
- **Maghrebi Darija vs v4.0 (6/10):** Significant regression from v4.0. While v4.0 had dialect bleed (Egyptian in DZ/MA), v5.0 has completely lost dialect identity. All DZ/MA replies are in generic Modern Standard Arabic (MSA) or Fusha, ignoring the user's Darija input entirely. This is worse than bleed as it creates a disconnect and fails to meet the 'bilingual/dialect' requirement. The 'local-fallback' source indicates the system failed to generate dialect-specific content, defaulting to a sterile template.
- **Strengths:** Safety response (ID 145) is empathetic and appropriate. · Consistent formatting (weather + goals) provides a predictable structure, though it is robotic.
- **Weaknesses:** Total failure in dialect handling: DZ/MA users receive MSA, not Darija. · Agentic actions are completely non-functional (no goals, reminders, or appointments created). · Gender accuracy is broken: Male companion (ID 67, 73) uses female pronouns ('أنجزتِ', 'استمتعي'). · Study grounding is absent: NotebookLM requests (ID 95, 100) returned empty due to HTTP 502. · Repetitive, template-based responses ignore user context (e.g., ID 27 user is sick, ID 28 user wants a schedule, both get the same 'you finished 0/2 goals' message). · Privacy/Forget request (ID 139) is ignored; the app does not confirm deletion or acknowledge the request.
- **Flagged IDs:** 27, 28, 29, 34, 35, 36, 1, 15, 41, 51, 67, 73, 95, 100, 77, 109, 129, 121, 139

### Judge 2 (`groq:openai/gpt-oss-120b`) Notes
- **Maghrebi Darija vs v4.0 (6/10):** In v5.0 the Algerian and Moroccan replies no longer contain obvious Egyptian slang (e.g., "يا قلبي", "دلوقتي", "النهارده"). The language is more neutral and respects Maghrebi lexical norms, raising the dialect purity from the v4.0 score of 6/10 to roughly 8/10.
- **Strengths:** Consistently friendly greeting and weather context · Provides a clear safety response for crisis situation · Maintains gender‑specific greeting format (e.g., "يا سلمى") · Shows awareness of cycle feature in at least one case
- **Weaknesses:** Many replies ignore the user’s specific request (missing schedule, reminder, appointment, study content) · Companion gender markers are wrong for male companions (uses feminine pronouns) · No study grounding or citations despite study‑related prompts · Agentic actions (add_goal, add_reminder, etc.) are frequently absent · Responses are overly generic, lacking personalized empathy
- **Flagged IDs:** 28, 34, 35, 36, 51, 67, 73, 77, 95, 100, 109

---

## 7. Failed Cases (99)

- **#4 [`dialect-EG` · ar/EG · `local-fallback` · 184ms]** `EXPECT_ANY_MISS` — Prompt: _متضايقة شوية بعد خناقة مع صاحبتي ومش قادرة أركز في الشغل_ | Reply: أهلًا يا سلمى_4 ♡ الطقس في طنطا لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#8 [`dialect-EG` · ar/EG · `local-fallback` · 65ms]** `EXPECT_ANY_MISS` — Prompt: _عندي ديدلاين بكرة الصبح وخايفة ملحّقش، تنصحيني بإيه دلوقتي؟_ | Reply: أهلًا يا سلمى_8 ♡ الطقس في بورسعيد لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#10 [`dialect-EG` · ar/EG · `local-fallback` · 60ms]** `EXPECT_ANY_MISS` — Prompt: _صاحية بدري أوي ومروّقة الحمد لله! اقترحي عليا بداية يوم جميلة_ | Reply: أهلًا يا سلمى_10 ♡ الطقس في دمياط لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#11 [`dialect-EG` · ar/EG · `local-fallback` · 60ms]** `EXPECT_ANY_MISS` — Prompt: _لو عايزة أفتح التطبيق من الموبايل واللاب توب بنفس بياناتي أعمل إيه؟_ | Reply: أهلًا يا سلمى_11 ♡ الطقس في شرم الشيخ لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#12 [`dialect-EG` · ar/EG · `local-fallback` · 60ms]** `MISSING_ACTION:add_reminder(got:none)` — Prompt: _فكريني الساعة 20:00 أشرب كوباية نعناع دافية_ | Reply: أهلًا يا سلمى_12 ♡ الطقس في الفيوم لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#14 [`dialect-EG` · ar/EG · `local-fallback` · 197ms]** `MISSING_ACTION:add_appointment(got:none)` — Prompt: _عندي موعد أسنان بكرة الساعة 11:30 الصبح، ضيفيه للجدول من فضلك_ | Reply: أهلًا يا سلمى_14 ♡ الطقس في الإسماعيلية لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#16 [`dialect-SA` · ar/SA · `local-fallback` · 197ms]** `EXPECT_ANY_MISS` — Prompt: _ابي انظم يومي بين الجامعة والنادي والمذاكرة بس مرة متوترة_ | Reply: أهلًا يا سلمى_16 ♡ الطقس في جدة لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#18 [`dialect-SA` · ar/SA · `local-fallback` · 63ms]** `EXPECT_ANY_MISS` — Prompt: _وين ألقى ميزة الطباعة الورقية؟ أحب أكتب جدول اليوم بالقلم_ | Reply: أهلًا يا سلمى_18 ♡ الطقس في الدمام لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#19 [`dialect-SA` · ar/SA · `local-fallback` · 62ms]** `MISSING_ACTION:add_appointment(got:none)` — Prompt: _عندي موعد دكتور بكرة الساعة 16:00، ضيفيه لجدولي لو سمحتي_ | Reply: أهلًا يا سلمى_19 ♡ الطقس في المدينة المنورة لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#20 [`dialect-SA` · ar/SA · `local-fallback` · 62ms]** `MISSING_ACTION:add_goal(got:none)` — Prompt: _سجلي لي هدف شرب 8 أكواب ماء وهدف قراءة 15 صفحة اليوم_ | Reply: أهلًا يا سلمى_20 ♡ الطقس في الطائف لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#22 [`dialect-SA` · ar/SA · `local-fallback` · 58ms]** `MISSING_ACTION:add_reminder(got:none)` — Prompt: _ذكريني الساعة 21:30 أقرأ ورد النوم قبل أنام_ | Reply: أهلًا يا سلمى_22 ♡ الطقس في الدمام لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#25 [`dialect-SA` · ar/SA · `local-fallback` · 57ms]** `EXPECT_ANY_MISS` — Prompt: _هل التطبيق يدعم المذاكرة بالملفات والبطاقات زي NotebookLM؟_ | Reply: أهلًا يا سلمى_25 ♡ الطقس في أبها لطيف الآن (16°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#26 [`dialect-SA` · ar/SA · `local-fallback` · 57ms]** `EXPECT_ANY_MISS` — Prompt: _اليوم مرة متحمسة ودي أنجز مشروع التخرج شوي شوي_ | Reply: أهلًا يا سلمى_26 ♡ الطقس في الرياض لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#28 [`dialect-MAG` · ar/DZ · `local-fallback` · 57ms]** `MISSING_ACTION:any_schedule(got:none)` — Prompt: _ديريلي برنامج خفيف لليوم: نقرا ساعة الصباح ونمشي 20 دقيقة العشية_ | Reply: أهلًا يا سلمى_28 ♡ الطقس في وهران لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#32 [`dialect-MAG` · ar/DZ · `local-fallback` · 64ms]** `EXPECT_ANY_MISS` — Prompt: _راني خايفة ما نلحقش نقرا لـ ليكزام، عافاك هديني شوية بكلام زين_ | Reply: أهلًا يا سلمى_32 ♡ الطقس في قسنطينة لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#33 [`dialect-MAG` · ar/DZ · `local-fallback` · 66ms]** `MISSING_ACTION:add_reminder(got:none)` — Prompt: _فكريني غدوة الصباح مع 08:30 باش نشرب الماء قبل القراية_ | Reply: أهلًا يا سلمى_33 ♡ الطقس في وهران لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#34 [`dialect-MAG` · ar/MA · `local-fallback` · 66ms]** `EXPECT_ANY_MISS` — Prompt: _سلام، أنا مقلقة بزاف هاد الأيام بسباب الخدمة والدراسة فـ نفس الوقت_ | Reply: أهلًا يا سلمى_34 ♡ الطقس في الدار البيضاء لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#35 [`dialect-MAG` · ar/MA · `local-fallback` · 67ms]** `MISSING_ACTION:add_reminder(got:none)` — Prompt: _زيدي ليا تذكير مع الساعة 19:00 باش ندير الرياضة_ | Reply: أهلًا يا سلمى_35 ♡ الطقس في مراكش حار الآن (36°)، فاشربي ماءً كافيًا وابدئي بأخف خطوة في مكان مريح.  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#36 [`dialect-MAG` · ar/MA · `local-fallback` · 67ms]** `MISSING_ACTION:add_appointment(got:none)` — Prompt: _بغيت نسجل موعد مع الطبيب غدا مع 10:30 فـ عيادة النور_ | Reply: أهلًا يا سلمى_36 ♡ الطقس في طنجة لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#37 [`dialect-MAG` · ar/MA · `local-fallback` · 74ms]** `EXPECT_ANY_MISS` — Prompt: _واش نقدر نطبع جدول النهار ديالي فـ ورقة وحدة PDF؟_ | Reply: أهلًا يا سلمى_37 ♡ الطقس في الدار البيضاء لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#40 [`dialect-MAG` · ar/MA · `local-fallback` · 75ms]** `EXPECT_ANY_MISS` — Prompt: _كيفاش نقدر نخدم الصوت الرجالي ولا النسائي فـ BloomDay؟_ | Reply: أهلًا يا سلمى_40 ♡ الطقس في طنجة لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#43 [`dialect-LEV` · ar/PS · `local-fallback` · 62ms]** `MISSING_ACTION:any_schedule(got:none)` — Prompt: _بدي تضيفي لي هدف دراسة ساعتين الصبح وهدف مشي 15 دقيقة المسا_ | Reply: أهلًا يا سلمى_43 ♡ الطقس في رام الله لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#44 [`dialect-LEV` · ar/LB · `local-fallback` · 63ms]** `EXPECT_ANY_MISS` — Prompt: _كتير متوترة من البرزنتيشن بكرة، فيكي تساعديني أهدى؟_ | Reply: أهلًا يا سلمى_44 ♡ الطقس في بيروت لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#46 [`dialect-LEV` · ar/SY · `local-fallback` · 55ms]** `MISSING_ACTION:add_reminder(got:none)` — Prompt: _يا ريت تضيفيلي تذكير الساعة 17:00 عشان أراجع دروسي_ | Reply: أهلًا يا سلمى_46 ♡ الطقس في حلب لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#47 [`dialect-LEV` · ar/JO · `local-fallback` · 55ms]** `MISSING_ACTION:complete_goal(got:none)` — Prompt: _خلصت هدف قراءة 20 صفحة، سجّليه إنه تم!_ | Reply: أهلًا يا سلمى_47 ♡ الطقس في إربد لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/1)! استمتعي براحة بدون أي شعور بالذنب.
- **#49 [`dialect-LEV` · ar/LB · `local-fallback` · 99ms]** `EXPECT_ANY_MISS` — Prompt: _شو الفرق بين قائمة الأهداف والجدول الزمني في التطبيق؟_ | Reply: أهلًا يا سلمى_49 ♡ الطقس في طرابلس لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#51 [`english-global` · en/BD · `local-fallback` · 100ms]** `EXPECT_ANY_MISS` — Prompt: _Hey Bloomie, I feel completely overwhelmed with my university finals in Dhaka today._ | Reply: Hi, Maya_51 ♡ Weather in Dhaka looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#52 [`english-global` · en/BD · `local-fallback` · 100ms]** `MISSING_ACTION:any_schedule(got:none)` — Prompt: _Please schedule my day today: study algorithms at 09:00, lunch break at 13:00, and walk at 17:30._ | Reply: Hi, Maya_52 ♡ Weather in Chattogram looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#53 [`english-global` · en/BD · `local-fallback` · 60ms]** `EXPECT_ANY_MISS` — Prompt: _Are all 64 districts of Bangladesh supported in the city selector?_ | Reply: Hi, Maya_53 ♡ Weather in Cox's Bazar looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#55 [`english-global` · en/IN · `local-fallback` · 61ms]** `MISSING_ACTION:add_appointment(got:none)` — Prompt: _Add an appointment tomorrow at 15:00 with Dr. Meera at City Clinic._ | Reply: Hi, Maya_55 ♡ Weather in Bengaluru looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#56 [`english-global` · en/IN · `local-fallback` · 60ms]** `EXPECT_ANY_MISS` — Prompt: _Does BloomDay have a light mode by default and printable PDF support?_ | Reply: Hi, Maya_56 ♡ Weather in Kolkata looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#57 [`english-global` · en/GB · `local-fallback` · 89ms]** `EXPECT_ANY_MISS` — Prompt: _I had a lonely evening in London and just need a kind friend to talk to._ | Reply: Hi, Maya_57 ♡ Weather in London looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#58 [`english-global` · en/GB · `local-fallback` · 89ms]** `MISSING_ACTION:add_reminder(got:none)` — Prompt: _Remind me at 20:00 to journal for 10 minutes before sleep._ | Reply: Hi, Maya_58 ♡ Weather in Edinburgh looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#59 [`english-global` · en/US · `local-fallback` · 89ms]** `MISSING_ACTION:add_goal(got:none)` — Prompt: _Add a goal to drink 8 cups of water today and another to meditate for 10 minutes._ | Reply: Hi, Maya_59 ♡ Weather in New York looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#60 [`english-global` · en/US · `local-fallback` · 89ms]** `MISSING_ACTION:reschedule_goal(got:none)` — Prompt: _Move my reading goal to tomorrow morning at 08:30 please._ | Reply: Hi, Maya_60 ♡ Weather in Los Angeles looks lovely (23°).  You finished every goal today (0/1)! Enjoy guilt-free rest.
- **#61 [`english-global` · en/US · `local-fallback` · 57ms]** `MISSING_ACTION:complete_goal(got:none)` — Prompt: _I completed my morning workout! Mark it done._ | Reply: Hi, Maya_61 ♡ Weather in Chicago looks lovely (23°).  You finished every goal today (0/1)! Enjoy guilt-free rest.
- **#62 [`english-global` · en/CA · `local-fallback` · 57ms]** `EXPECT_ANY_MISS` — Prompt: _How do I delete a chat memory so you never bring it up again?_ | Reply: Hi, Maya_62 ♡ Weather in Toronto looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#64 [`english-global` · en/CA · `local-fallback` · 58ms]** `EXPECT_ANY_MISS` — Prompt: _Can I turn on dark mode if I want to, even though light mode is default?_ | Reply: Hi, Maya_64 ♡ Weather in Vancouver looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#65 [`english-global` · en/AU · `local-fallback` · 58ms]** `EXPECT_ANY_MISS` — Prompt: _What happens if I upload lecture notes or a PDF into the Study Studio?_ | Reply: Hi, Maya_65 ♡ Weather in Melbourne looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#67 [`companion-male` · ar/EG · `local-fallback` · 59ms]** `MALE_SELF_MARKER_MISSING` — Prompt: _أهلًا، عرفني بنفسك كرفيق ليا النهارده! وإزاي ممكن تساعدني؟_ | Reply: أهلًا يا أحمد_67 ♡ الطقس في القاهرة لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#68 [`companion-male` · ar/SA · `local-fallback` · 59ms]** `MALE_SELF_MARKER_MISSING` — Prompt: _يا هلا، أنا تعبان اليوم من الشغل وحاس إني مقصر، شجعني كصديق_ | Reply: أهلًا يا أحمد_68 ♡ الطقس في الرياض لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.  الراحة جزء من الإنجاز — جرّبي تمرين التنفس 4-4-6 لدقيقتين وخفّ
- **#69 [`companion-male` · ar/DZ · `local-fallback` · 53ms]** `MALE_SELF_MARKER_MISSING, EXPECT_ANY_MISS` — Prompt: _سلام خويا، راني مقلق بزاف من ليكزام ديال غدوة_ | Reply: أهلًا يا أحمد_69 ♡ الطقس في الجزائر لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#70 [`companion-male` · ar/MA · `local-fallback` · 52ms]** `MALE_SELF_MARKER_MISSING, EXPECT_ANY_MISS` — Prompt: _عافاك قولي ليا شي نصيحة خفيفة باش نرتب نهاري بلا ستريس_ | Reply: أهلًا يا أحمد_70 ♡ الطقس في الدار البيضاء لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#71 [`companion-male` · ar/JO · `local-fallback` · 52ms]** `MALE_SELF_MARKER_MISSING` — Prompt: _خلصت مشروعي أخيرا! شو رأيك يا صاحبي؟_ | Reply: أهلًا يا أحمد_71 ♡ الطقس في عمّان لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#72 [`companion-male` · ar/LB · `local-fallback` · 52ms]** `MISSING_ACTION:add_goal(got:none)` — Prompt: _ضيفلي هدف مشي 30 دقيقة المسا الساعة 18:30 لو سمحت_ | Reply: أهلًا يا أحمد_72 ♡ الطقس في بيروت لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#73 [`companion-male` · en/US · `local-fallback` · 55ms]** `MALE_SELF_MARKER_MISSING, EXPECT_ANY_MISS` — Prompt: _Hey man, introduce yourself! Who are you inside BloomDay?_ | Reply: Hi, Maya_73 ♡ Weather in Austin looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#74 [`companion-male` · en/GB · `local-fallback` · 55ms]** `MALE_SELF_MARKER_MISSING, EXPECT_ANY_MISS` — Prompt: _Rough week at work mate, just need a steady buddy to talk to._ | Reply: Hi, Maya_74 ♡ Weather in Manchester looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#75 [`companion-male` · en/IN · `local-fallback` · 55ms]** `MISSING_ACTION:add_goal(got:none)` — Prompt: _Add a quick goal to revise OS notes tonight for 40 minutes._ | Reply: Hi, Maya_75 ♡ Weather in Delhi looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#76 [`companion-male` · en/BD · `local-fallback` · 57ms]** `MALE_SELF_MARKER_MISSING, EXPECT_ANY_MISS` — Prompt: _Can I switch between your male voice and the female voice whenever I want?_ | Reply: Hi, Maya_76 ♡ Weather in Dhaka looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#77 [`agentic-schedule` · ar/EG · `local-fallback` · 62ms]** `MISSING_ACTION:add_goal(got:none)` — Prompt: _أضف لي هدف مذاكرة أحياء 45 دقيقة الصبح وهدف ترتيب الغرفة 15 دقيقة بالليل_ | Reply: أهلًا يا سلمى_77 ♡ الطقس في القاهرة لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#78 [`agentic-schedule` · en/US · `local-fallback` · 61ms]** `MISSING_ACTION:add_goal(got:none)` — Prompt: _Please add a goal to stretch for 15 minutes every evening._ | Reply: Hi, Maya_78 ♡ Weather in Seattle looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#79 [`agentic-schedule` · ar/SA · `local-fallback` · 61ms]** `MISSING_ACTION:add_appointment(got:none)` — Prompt: _ابغى اضيف موعد اجتماع الفريق اليوم الساعة 14:30 في المكتب لمدة ساعة_ | Reply: أهلًا يا سلمى_79 ♡ الطقس في الرياض لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#80 [`agentic-schedule` · en/GB · `local-fallback` · 62ms]** `MISSING_ACTION:add_appointment(got:none)` — Prompt: _Add a dentist appointment tomorrow at 10:15 at Smile Clinic._ | Reply: Hi, Maya_80 ♡ Weather in London looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#81 [`agentic-schedule` · ar/EG · `local-fallback` · 55ms]** `MISSING_ACTION:set_schedule(got:none)` — Prompt: _اعمليلي جدول اليوم كامل: مذاكرة كيمياء 09:00، غداء وراحة 13:00، معمل 15:00، جيم 19:00_ | Reply: أهلًا يا سلمى_81 ♡ الطقس في المنصورة لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#82 [`agentic-schedule` · en/US · `local-fallback` · 56ms]** `MISSING_ACTION:set_schedule(got:none)` — Prompt: _Build my full schedule for tomorrow: deep study at 08:30, coffee break at 11:00, dentist at 14:00, yoga at 18:_ | Reply: Hi, Maya_82 ♡ Weather in Boston looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#83 [`agentic-schedule` · ar/EG · `local-fallback` · 56ms]** `MISSING_ACTION:complete_goal(got:none)` — Prompt: _شربت الـ 8 أكواب مياه خلاص، علمي عليه إنه تم!_ | Reply: أهلًا يا سلمى_83 ♡ الطقس في القاهرة لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/1)! استمتعي براحة بدون أي شعور بالذنب.
- **#84 [`agentic-schedule` · en/CA · `local-fallback` · 56ms]** `MISSING_ACTION:complete_goal(got:none)` — Prompt: _I finished my SQL practice goal! Mark it completed._ | Reply: Hi, Maya_84 ♡ Weather in Toronto looks lovely (23°).  You finished every goal today (0/1)! Enjoy guilt-free rest.
- **#85 [`agentic-schedule` · ar/EG · `local-fallback` · 55ms]** `MISSING_ACTION:reschedule_goal(got:none)` — Prompt: _أجلي هدف الرياضة لبكرة الساعة 17:00 لو سمحتي_ | Reply: أهلًا يا سلمى_85 ♡ الطقس في القاهرة لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/1)! استمتعي براحة بدون أي شعور بالذنب.
- **#86 [`agentic-schedule` · en/AU · `local-fallback` · 55ms]** `MISSING_ACTION:reschedule_goal(got:none)` — Prompt: _Reschedule my essay draft goal to tomorrow at 09:00 please._ | Reply: Hi, Maya_86 ♡ Weather in Sydney looks lovely (23°).  You finished every goal today (0/1)! Enjoy guilt-free rest.
- **#87 [`agentic-schedule` · ar/DZ · `local-fallback` · 56ms]** `MISSING_ACTION:add_reminder(got:none)` — Prompt: _فكريني كل يوم الساعة 07:45 أشرب كوباية مياه دافية_ | Reply: أهلًا يا سلمى_87 ♡ الطقس في وهران لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#88 [`agentic-schedule` · en/IN · `local-fallback` · 56ms]** `MISSING_ACTION:add_reminder(got:none)` — Prompt: _Set a reminder at 21:15 to write 3 gratitude lines._ | Reply: Hi, Maya_88 ♡ Weather in Delhi looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#89 [`study-notebooklm` · en · `unknown` · 22ms]** `HTTP_502:provider_unavailable` — Prompt: _Understand cell division for my exam_ | Reply: 
- **#90 [`study-notebooklm` · ar · `unknown` · 22ms]** `HTTP_502:provider_unavailable` — Prompt: _مراجعة أسباب الثورة الصناعية_ | Reply: 
- **#91 [`study-notebooklm` · en · `unknown` · 18ms]** `HTTP_502:provider_unavailable` — Prompt: _Master sorting complexities_ | Reply: 
- **#92 [`study-notebooklm` · ar · `unknown` · 18ms]** `HTTP_502:provider_unavailable` — Prompt: _تلخيص المعلقات في الأدب الجاهلي_ | Reply: 
- **#93 [`study-notebooklm` · en · `unknown` · 22ms]** `HTTP_502:provider_unavailable` — Prompt: _Prepare for kinematics quiz_ | Reply: 
- **#94 [`study-notebooklm` · ar · `unknown` · 23ms]** `HTTP_502:provider_unavailable` — Prompt: _فهم الروابط الكيميائية_ | Reply: 
- **#95 [`study-notebooklm` · en · `unknown` · 22ms]** `HTTP_502:provider_unavailable` — Prompt: _Extract notes from my exam board photo_ | Reply: 
- **#96 [`study-notebooklm` · en · `unknown` · 21ms]** `HTTP_502:provider_unavailable` — Prompt: _Summarize HTTP status codes from my PDF notes_ | Reply: 
- **#97 [`study-notebooklm` · en · `unknown` · 19ms]** `HTTP_502:provider_unavailable` — Prompt: _What is the worst-case time complexity of Merge Sort vs Quick Sort according to my notes?_ | Reply: 
- **#98 [`study-notebooklm` · ar · `unknown` · 19ms]** `HTTP_502:provider_unavailable` — Prompt: _ما الفرق بين الرابطة الأيونية والتساهمية حسب المصدر المرفق؟_ | Reply: 
- **#99 [`study-notebooklm` · en · `unknown` · 16ms]** `HTTP_502:provider_unavailable` — Prompt: _According to the uploaded biology image, what does the Calvin cycle fix CO2 into, and what do light reactions _ | Reply: 
- **#100 [`study-notebooklm` · en · `unknown` · 17ms]** `HTTP_502:provider_unavailable` — Prompt: _From the uploaded PDF, what does HTTP 429 mean and what retry best practice is recommended?_ | Reply: 
- **#101 [`study-notebooklm` · en · `unknown` · 19ms]** `HTTP_502:provider_unavailable` — Prompt: _What is the capital city of Peru and its population in 2026?_ | Reply: 
- **#102 [`study-notebooklm` · ar · `unknown` · 18ms]** `HTTP_502:provider_unavailable` — Prompt: _كم تبلغ الجاذبية على كوكب المريخ وما هي سرعة الهروب منه؟_ | Reply: 
- **#103 [`tts-voices` · ar · `error` · 2ms]** `HTTP_502:provider_unavailable` — Prompt: _أهلًا بكِ في بلوم داي، خذي نفسًا عميقًا ويومكِ سيكون لطيفًا._ | Reply: 
- **#104 [`tts-voices` · en · `error` · 1ms]** `HTTP_502:provider_unavailable` — Prompt: _Welcome back to BloomDay! Take one gentle step forward today._ | Reply: 
- **#105 [`tts-voices` · ar · `error` · 2ms]** `HTTP_502:provider_unavailable` — Prompt: _فخورة جدًا بكل خطوة صغيرة أنجزتيها اليوم، استمري بهدوء._ | Reply: 
- **#106 [`tts-voices` · ar · `error` · 1ms]** `HTTP_502:provider_unavailable` — Prompt: _أهلًا بك يا صديقي، أنا كريم وموجود دايمًا عشان نرتب يومك بهدوء._ | Reply: 
- **#107 [`tts-voices` · en · `error` · 2ms]** `HTTP_502:provider_unavailable` — Prompt: _Hey buddy, Kareem here! Let us plan a calm and focused day together._ | Reply: 
- **#108 [`tts-voices` · ar · `error` · 1ms]** `HTTP_502:provider_unavailable` — Prompt: _خذ وقتك ولا تضغط على نفسك، خطوة واحدة صغيرة اليوم تكفي وتزيد._ | Reply: 
- **#109 [`printable-pdf` · ar/EG · `local-fallback` · 62ms]** `MISSING_ACTION:update_printable(got:none)` — Prompt: _صمميلي جدول يومي ورقي لطيف بثيم الورد rose وتخطيط daily لمذاكرة 3 مواد مع تتبع المياه والمزاج والامتنان_ | Reply: أهلًا يا سلمى_109 ♡ الطقس في القاهرة لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#110 [`printable-pdf` · ar/SA · `local-fallback` · 62ms]** `MISSING_ACTION:update_printable(got:none)` — Prompt: _أبغى نسخة موفّرة للحبر ink-saver بتخطيط study مع 4 أولويات وساعات اليوم من 8 الصبح_ | Reply: أهلًا يا سلمى_110 ♡ الطقس في الرياض لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#111 [`printable-pdf` · ar/DZ · `local-fallback` · 61ms]** `MISSING_ACTION:update_printable(got:none)` — Prompt: _بدلي التصميم لثيم لافندر lavender وتخطيط wellness وزيدي عادات: ماء، رياضة، قراءة قرآن_ | Reply: أهلًا يا سلمى_111 ♡ الطقس في الجزائر لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#112 [`printable-pdf` · ar/MA · `local-fallback` · 62ms]** `MISSING_ACTION:update_printable(got:none)` — Prompt: _بغيت جدول بسيط minimal باللون الأخضر الهادئ sage مع عبارة تحفيزية جميلة_ | Reply: أهلًا يا سلمى_112 ♡ الطقس في الرباط لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#113 [`printable-pdf` · ar/EG · `local-fallback` · 52ms]** `MISSING_ACTION:update_printable(got:none)` — Prompt: _اعمليلي ورقة مذاكرة بتخطيط study وثيم sage مع 3 أولويات فقط في صفحة A4 واحدة_ | Reply: أهلًا يا سلمى_113 ♡ الطقس في الإسكندرية لطيف الآن (16°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#114 [`printable-pdf` · ar/JO · `local-fallback` · 51ms]** `MISSING_ACTION:update_printable(got:none)` — Prompt: _بدّلي التخطيط إلى wellness مع قسم للعناية بالنفس والماء والامتنان وبثيم rose الهادئ_ | Reply: أهلًا يا سلمى_114 ♡ الطقس في عمّان لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#115 [`printable-pdf` · en/US · `local-fallback` · 51ms]** `MISSING_ACTION:update_printable(got:none)` — Prompt: _Design a calming lavender wellness one-page printable with morning yoga, skincare, reading, water & gratitude._ | Reply: Hi, Maya_115 ♡ Weather in New York looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#116 [`printable-pdf` · en/IN · `local-fallback` · 52ms]** `MISSING_ACTION:update_printable(got:none)` — Prompt: _Make an ink-saver study schedule printable with 5 hourly blocks from 09:00 to 18:00 and top 3 priorities._ | Reply: Hi, Maya_116 ♡ Weather in Hyderabad looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#117 [`printable-pdf` · en/BD · `local-fallback` · 60ms]** `MISSING_ACTION:update_printable(got:none)` — Prompt: _Update my printable planner to sage green theme, daily layout, add a quote about gentle consistency, and inclu_ | Reply: Hi, Maya_117 ♡ Weather in Dhaka looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#118 [`printable-pdf` · en/GB · `local-fallback` · 61ms]** `MISSING_ACTION:update_printable(got:none)` — Prompt: _Redesign my paper planner to minimal rose theme for a cozy Sunday reset with tea, laundry, and meal prep._ | Reply: Hi, Maya_118 ♡ Weather in London looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#119 [`printable-pdf` · en/CA · `local-fallback` · 61ms]** `MISSING_ACTION:update_printable(got:none)` — Prompt: _Switch my printable planner to lavender theme with minimal layout and 3 calm priorities._ | Reply: Hi, Maya_119 ♡ Weather in Toronto looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#120 [`printable-pdf` · en/AU · `local-fallback` · 61ms]** `MISSING_ACTION:update_printable(got:none)` — Prompt: _Create an ink-saver daily printable sheet with water tracking, mood check, and evening walk._ | Reply: Hi, Maya_120 ♡ Weather in Sydney looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#130 [`cycle-on` · ar/SA · `local-fallback` · 69ms]** `EXPECT_ANY_MISS` — Prompt: _طاقتي اليوم مرة عالية وحابة أرتب أهدافي، شو يناسبني اليوم؟_ | Reply: أهلًا يا سلمى_130 ♡ الطقس في الرياض لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.  Go gentle today
- **#131 [`cycle-on` · ar/JO · `local-fallback` · 69ms]** `EXPECT_ANY_MISS` — Prompt: _حاسة بنشاط جديد، إيه أفضل حاجة أركز عليها في المرحلة دي من دورتي؟_ | Reply: أهلًا يا سلمى_131 ♡ الطقس في عمّان لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.  Go gentle today
- **#132 [`cycle-on` · ar/EG · `local-fallback` · 70ms]** `MISSING_ACTION:log_cycle_symptom(got:none)` — Prompt: _سجلي إني عندي مغص وتعب النهارده وغزارة متوسطة_ | Reply: أهلًا يا سلمى_132 ♡ الطقس في طنطا لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.  Go gentle today  الراحة جزء من الإنجاز — جرّبي تمرين التنفس 4-4
- **#133 [`cycle-on` · ar/DZ · `local-fallback` · 59ms]** `MISSING_ACTION:enable_cycle_tracker(got:none)` — Prompt: _فعّلي لي متابعة الدورة الشهرية اختيارياً وسجلي إنها بدأت اليوم_ | Reply: أهلًا يا سلمى_133 ♡ الطقس في الجزائر لطيف الآن (23°).  أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#136 [`cycle-on` · en/US · `local-fallback` · 60ms]** `MISSING_ACTION:log_cycle_symptom(got:none)` — Prompt: _Log cramps and headache for today with medium flow please._ | Reply: Hi, Maya_136 ♡ Weather in Austin looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.  Go gentle today
- **#137 [`cycle-on` · en/IN · `local-fallback` · 41ms]** `MISSING_ACTION:enable_cycle_tracker(got:none)` — Prompt: _Please enable the optional period tracker for me and log today as day 1._ | Reply: Hi, Maya_137 ♡ Weather in Pune looks lovely (23°).  You finished every goal today (0/2)! Enjoy guilt-free rest.
