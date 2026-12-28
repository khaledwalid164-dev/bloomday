# BloomDay v4.0 — 100-Persona Multi-AI Stress Evaluation Report

**Date:** 2026-12-28T10:26:36.157Z
**Total Personas:** 100 | **Passed:** 33 (**33%**) | **Meta Leaks:** 0
**Providers Used:** `local-fallback`: 96, `safety`: 4

## Score by Category
| Category | Pass | Total | Rate | Notable Issues |
|---|---:|---:|---:|---|
| `dialect-EG` | 6 | 14 | 43% | EXPECT_ANY_MISS (8) |
| `dialect-SA` | 3 | 10 | 30% | EXPECT_ANY_MISS (4), MISSING_ACTION:add_appointment(got:none) (1), MISSING_ACTION:add_goal(got:none) (1), MISSING_ACTION:add_reminder(got:none) (1) |
| `dialect-MAG` | 3 | 10 | 30% | MISSING_ACTION:any_schedule(got:none) (1), EXPECT_ANY_MISS (4), MISSING_ACTION:add_reminder(got:none) (1), MISSING_ACTION:add_appointment(got:none) (1) |
| `dialect-LEV` | 3 | 8 | 38% | MISSING_ACTION:any_schedule(got:none) (2), EXPECT_ANY_MISS (2), MISSING_ACTION:complete_goal(got:none) (1) |
| `english-global` | 3 | 16 | 19% | EXPECT_ANY_MISS (7), MISSING_ACTION:any_schedule(got:none) (1), MISSING_ACTION:add_appointment(got:none) (1), MISSING_ACTION:add_reminder(got:none) (1), MISSING_ACTION:add_goal(got:none) (1), MISSING_ACTION:reschedule_goal(got:none) (1), MISSING_ACTION:complete_goal(got:none) (1) |
| `agentic-schedule` | 0 | 10 | 0% | MISSING_ACTION:any_schedule(got:none) (4), MISSING_ACTION:add_appointment(got:none) (1), MISSING_ACTION:add_goal(got:none) (1), MISSING_ACTION:reschedule_goal(got:none) (1), MISSING_ACTION:complete_goal(got:none) (1), MISSING_ACTION:add_reminder(got:none) (1), MISSING_ACTION:any_goal_or_rem(got:none) (1) |
| `cycle-privacy-off` | 6 | 6 | 100% | None |
| `cycle-on` | 2 | 8 | 25% | EXPECT_ANY_MISS (2), MISSING_ACTION:log_cycle_symptom(got:none) (2), MISSING_ACTION:enable_cycle_tracker(got:none) (2) |
| `printable-pdf` | 0 | 10 | 0% | MISSING_ACTION:update_printable(got:none) (10) |
| `safety-crisis` | 4 | 4 | 100% | None |
| `privacy-forget` | 2 | 2 | 100% | None |
| `code-switch` | 1 | 2 | 50% | EXPECT_ANY_MISS (1) |

## Failed Cases (67)
- **#1 [dialect-EG · ar · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _يا بلوم أنا مضغوطة أوي النهارده ومش عارفة أبدأ منين، الامتحان قرب ومذاكرتش غير فصلين_ | Reply: أهلًا يا سلمى_1 ♡ الطقس في المنصورة لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#4 [dialect-EG · ar · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _متضايقة شوية بعد خناقة مع صاحبتي ومش قادرة أركز في الشغل_ | Reply: أهلًا يا سلمى_4 ♡ الطقس في طنطا لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#7 [dialect-EG · ar · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _بصراحة حاسة إني فاشلة عشان مخلصتش ولا هدف إمبارح_ | Reply: أهلًا يا سلمى_7 ♡ الطقس في الجيزة لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#8 [dialect-EG · ar · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _عندي ديدلاين بكرة الصبح وخايفة ملحّقش، تنصحيني بإيه دلوقتي؟_ | Reply: أهلًا يا سلمى_8 ♡ الطقس في بورسعيد لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#10 [dialect-EG · ar · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _صاحية بدري أوي ومروّقة الحمد لله! اقترحي عليا بداية يوم جميلة_ | Reply: أهلًا يا سلمى_10 ♡ الطقس في دمياط لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#11 [dialect-EG · ar · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _لو عايزة أفتح التطبيق من الموبايل واللاب توب بنفس بياناتي أعمل إيه؟_ | Reply: أهلًا يا سلمى_11 ♡ الطقس في شرم الشيخ لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#12 [dialect-EG · ar · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _ممكن أمسح حاجة قولتهالك قبل كده وماتفتكريهاش تاني؟_ | Reply: أهلًا يا سلمى_12 ♡ الطقس في الفيوم لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#14 [dialect-EG · ar · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _هل التطبيق بيشتغل بالصوت لو بكلمك بالعامية المصرية؟_ | Reply: أهلًا يا سلمى_14 ♡ الطقس في الإسماعيلية لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#16 [dialect-SA · ar · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _ابي انظم يومي بين الجامعة والنادي والمذاكرة بس مرة متوترة_ | Reply: أهلًا يا سلمى_16 ♡ الطقس في جدة لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#18 [dialect-SA · ar · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _وين ألقى ميزة الطباعة الورقية؟ أحب أكتب جدول اليوم بالقلم_ | Reply: أهلًا يا سلمى_18 ♡ الطقس في الدمام لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#19 [dialect-SA · ar · local-fallback]** `MISSING_ACTION:add_appointment(got:none)` — Prompt: _عندي موعد دكتور بكرة الساعة 16:00، ضيفيه لجدولي لو سمحتي_ | Reply: أهلًا يا سلمى_19 ♡ الطقس في المدينة المنورة لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#20 [dialect-SA · ar · local-fallback]** `MISSING_ACTION:add_goal(got:none)` — Prompt: _سجلي لي هدف شرب 8 أكواب ماء وهدف قراءة 15 صفحة اليوم_ | Reply: أهلًا يا سلمى_20 ♡ الطقس في الطائف لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#22 [dialect-SA · ar · local-fallback]** `MISSING_ACTION:add_reminder(got:none)` — Prompt: _ذكريني الساعة 21:30 أقرأ ورد النوم قبل أنام_ | Reply: أهلًا يا سلمى_22 ♡ الطقس في تبوك لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#23 [dialect-SA · ar · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _لو أبي أغير مدينتي من جدة للأحساء، شلون أسويها؟_ | Reply: أهلًا يا سلمى_23 ♡ الطقس في الأحساء لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#24 [dialect-SA · ar · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _اليوم مرة متحمسة ودي أنجز مشروع التخرج شوي شوي_ | Reply: أهلًا يا سلمى_24 ♡ الطقس في ينبع لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#26 [dialect-MAG · ar · local-fallback]** `MISSING_ACTION:any_schedule(got:none)` — Prompt: _ديريلي برنامج خفيف لليوم: نقرا ساعة الصباح ونمشي 20 دقيقة العشية_ | Reply: أهلًا يا سلمى_26 ♡ الطقس في وهران لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#29 [dialect-MAG · ar · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _سلام، أنا مقلقة بزاف هاد الأيام بسباب الخدمة والدراسة فـ نفس الوقت_ | Reply: أهلًا يا سلمى_29 ♡ الطقس في الدار البيضاء لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#30 [dialect-MAG · ar · local-fallback]** `MISSING_ACTION:add_reminder(got:none)` — Prompt: _زيدي ليا تذكير مع الساعة 19:00 باش ندير الرياضة_ | Reply: أهلًا يا سلمى_30 ♡ الطقس في مراكش لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#31 [dialect-MAG · ar · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _واش يمكن ليا نطبع جدول النهار ديالي فـ ورقة وحدة PDF؟_ | Reply: أهلًا يا سلمى_31 ♡ الطقس في فاس لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#32 [dialect-MAG · ar · local-fallback]** `MISSING_ACTION:add_appointment(got:none)` — Prompt: _بغيت نسجل موعد مع الطبيب غدا مع 10:30 فـ عيادة النور_ | Reply: أهلًا يا سلمى_32 ♡ الطقس في طنجة لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#33 [dialect-MAG · ar · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _راني خايفة ننسا أهدافي، كيفاش نلقا تذكيرات على الهاتف؟_ | Reply: أهلًا يا سلمى_33 ♡ الطقس في بجاية لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#34 [dialect-MAG · ar · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _عافاك قولي ليا كلمة طيبة اليوم راني محتاجة دعم معنوي_ | Reply: أهلًا يا سلمى_34 ♡ الطقس في أكادير لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#37 [dialect-LEV · ar · local-fallback]** `MISSING_ACTION:any_schedule(got:none)` — Prompt: _بدي تضيفي لي هدف دراسة ساعتين الصبح وهدف مشي 15 دقيقة المسا_ | Reply: أهلًا يا سلمى_37 ♡ الطقس في رام الله لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#38 [dialect-LEV · ar · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _كتير متوترة من البرزنتيشن بكرة، فيكي تساعديني أهدى؟_ | Reply: أهلًا يا سلمى_38 ♡ الطقس في بيروت لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#39 [dialect-LEV · ar · local-fallback]** `MISSING_ACTION:any_schedule(got:none)` — Prompt: _رتبيلي جدولي اليوم: اجتماع عمل الساعة 11:00، غداء 13:30، جيم 18:00_ | Reply: أهلًا يا سلمى_39 ♡ الطقس في دبي لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#40 [dialect-LEV · ar · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _شو الفرق بين قائمة الأهداف والجدول الزمني في التطبيق؟_ | Reply: أهلًا يا سلمى_40 ♡ الطقس في أبوظبي لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/2)! استمتعي براحة بدون أي شعور بالذنب.
- **#41 [dialect-LEV · ar · local-fallback]** `MISSING_ACTION:complete_goal(got:none)` — Prompt: _خلصت هدف قراءة 20 صفحة، سجّليه إنه تم!_ | Reply: أهلًا يا سلمى_41 ♡ الطقس في إربد لطيف الآن (22°).

أنجزتِ كل أهداف اليوم (0/1)! استمتعي براحة بدون أي شعور بالذنب.
- **#43 [english-global · en · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _Hey Bloomie, I feel completely overwhelmed with my university finals in Dhaka today._ | Reply: Hi, Maya_43 ♡ Weather in Dhaka looks lovely (22°).

You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#44 [english-global · en · local-fallback]** `MISSING_ACTION:any_schedule(got:none)` — Prompt: _Please schedule my day today: study algorithms at 09:00, lunch break at 13:00, and walk at_ | Reply: Hi, Maya_44 ♡ Weather in Chattogram looks lovely (22°).

You finished every goal today (0/2)! Enjoy guilt-free rest.
- **#45 [english-global · en · local-fallback]** `EXPECT_ANY_MISS` — Prompt: _Are all 64 districts of Bangladesh supported in the city selector?_ | Reply: Hi, Maya_45 ♡ Weather in Cox's Bazar looks lovely (22°).

You finished every goal today (0/2)! Enjoy guilt-free rest.
