// BloomDay comprehensive-1000 split: Group 5B (worker/src/ai-engine.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VOICE_CATALOG,
  STUDY_ALLOWED_MIMES,
  pcm16ToWavBase64,
  isAllowedFreeLlmApiUrl,
  buildHumanCompanionMessages,
  parseCompanionOutput,
  synthesizeSpeechCascade,
  sanitizeStudyAnalysis,
  analyzeStudyMaterialsCascade,
  askStudyGroundedCascade
} from '../../worker/src/ai-engine.mjs';

// 5B. 36 worker/src/ai-engine.mjs tests
test('G5 ai-engine [1] VOICE_CATALOG provides female & male presets', () => {
  assert.deepEqual(VOICE_CATALOG.female, ['Kore', 'Aoede', 'Leda', 'Zephyr', 'Autonoe']);
  assert.deepEqual(VOICE_CATALOG.male, ['Charon', 'Puck', 'Fenrir', 'Orus', 'Algenib']);
  assert.ok(STUDY_ALLOWED_MIMES.has('application/pdf'));
});

test('G5 ai-engine [2] pcm16ToWavBase64 builds valid 24kHz mono RIFF/WAVE header', () => {
  const pcm = new Uint8Array(480);
  const wav = Buffer.from(pcm16ToWavBase64(pcm, 24000, 1), 'base64');
  assert.equal(wav.byteLength, 44 + pcm.byteLength);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(4), 36 + pcm.byteLength);
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.toString('ascii', 12, 16), 'fmt ');
  assert.equal(wav.readUInt16LE(20), 1);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), 24000);
  assert.equal(wav.readUInt32LE(28), 48000);
  assert.equal(wav.readUInt16LE(32), 2);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.toString('ascii', 36, 40), 'data');
  assert.equal(wav.readUInt32LE(40), pcm.byteLength);
});

test('G5 ai-engine [3] pcm16ToWavBase64 builds valid 16kHz stereo header & rejects invalid input', () => {
  const pcm = new Uint8Array(64);
  const wav = Buffer.from(pcm16ToWavBase64(pcm, 16000, 2), 'base64');
  assert.equal(wav.byteLength, 108);
  assert.equal(wav.readUInt16LE(22), 2);
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.readUInt32LE(28), 64000);
  assert.equal(wav.readUInt16LE(32), 4);
  assert.throws(() => pcm16ToWavBase64('not-bytes'), /Invalid PCM16/);
});

test('G5 ai-engine [4] synthesizeSpeechCascade rejects empty text', async () => {
  const r = await synthesizeSpeechCascade({ text: '   ', env: { GEMINI_API_KEY: 'k' } });
  assert.equal(r.ok, false);
});

test('G5 ai-engine [5] synthesizeSpeechCascade fails cleanly when unconfigured', async () => {
  const r = await synthesizeSpeechCascade({ text: 'hello', env: {} });
  assert.equal(r.ok, false);
});

// Complete 44-byte mono PCM WAV header, shared by both mocked providers.
const mockWavBase64 = 'UklGRiQAAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAAZGF0YQAAAAA=';

test('G5 ai-engine [6] synthesizeSpeechCascade returns mocked Gemini audio/wav', async () => {
  const fakeWav = mockWavBase64;
  let sentVoice = '';
  const mockFetch = async (_u, o) => {
    const b = JSON.parse(o.body);
    sentVoice = b.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName;
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: fakeWav } }] } }]
    }), { status: 200 });
  };
  const blocked = await synthesizeSpeechCascade({ text: 'Hi **there**', gender: 'female', voiceName: 'Aoede', env: { GEMINI_API_KEY: 'gk' }, fetchImpl: mockFetch });
  assert.equal(blocked.ok, false);
  const r = await synthesizeSpeechCascade({ text: 'Hi **there**', gender: 'female', voiceName: 'Aoede', env: { GEMINI_API_KEY: 'gk', BLOOM_LOCAL_ONLY: 'false', BLOOM_AI_CLOUD: 'true', BLOOM_DATA_CLASS: 'public', BLOOM_AUDIENCE_AGE: 'adult_18_plus' }, fetchImpl: mockFetch });
  assert.equal(r.ok, true);
  assert.equal(sentVoice, 'Aoede');
  assert.equal(r.mimeType, 'audio/wav');
  assert.equal(r.audioBase64, fakeWav);
  assert.match(r.source, /^gemini-tts:/);
});

test('G5 ai-engine [7] synthesizeSpeechCascade converts Gemini audio/L16;rate=24000 to valid WAV', async () => {
  const pcm = new Uint8Array(120);
  pcm[0] = 1;
  const mockFetch = async () => new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: Buffer.from(pcm).toString('base64') } }] } }]
  }), { status: 200 });
  const r = await synthesizeSpeechCascade({ text: 'أهلا', gender: 'male', voiceName: 'Charon', env: { GEMINI_API_KEY: 'gk' }, unsafeUnitTestCompat: true, fetchImpl: mockFetch });
  assert.equal(r.ok, true);
  assert.equal(r.mimeType, 'audio/wav');
  const wav = Buffer.from(r.audioBase64, 'base64');
  assert.equal(wav.byteLength, 44 + 120);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(24), 24000);
});

test('G5 ai-engine [8] synthesizeSpeechCascade falls back to Groq Orpheus AR female', async () => {
  let reqBody = null;
  const mockFetch = async (url, o) => {
    if (String(url).includes('generativelanguage')) return new Response('', { status: 500 });
    reqBody = JSON.parse(o.body);
    return new Response(Buffer.from(mockWavBase64, 'base64'), { status: 200 });
  };
  const r = await synthesizeSpeechCascade({ text: 'صباح الخير', gender: 'female', lang: 'ar', env: { GEMINI_API_KEY: 'gk', GROQ_API_KEY: 'qk' }, unsafeUnitTestCompat: true, fetchImpl: mockFetch });
  assert.equal(r.ok, true);
  assert.equal(r.source, 'groq-orpheus');
  assert.equal(reqBody.model, 'canopylabs/orpheus-arabic-saudi');
  assert.equal(reqBody.voice, 'noura');
});

test('G5 ai-engine [9] synthesizeSpeechCascade Groq Orpheus EN male uses troy', async () => {
  let reqBody = null;
  const mockFetch = async (_u, o) => {
    reqBody = JSON.parse(o.body);
    return new Response(Buffer.from(mockWavBase64, 'base64'), { status: 200 });
  };
  const r = await synthesizeSpeechCascade({ text: 'Good morning', gender: 'male', lang: 'en', env: { GROQ_API_KEY: 'qk' }, unsafeUnitTestCompat: true, fetchImpl: mockFetch });
  assert.equal(r.ok, true);
  assert.equal(reqBody.model, 'canopylabs/orpheus-v1-english');
  assert.ok(['troy', 'daniel', 'austin'].includes(reqBody.voice), `expected EN male voice, got ${reqBody.voice}`);
});

test('G5 ai-engine [10] synthesizeSpeechCascade Groq Orpheus AR male uses fahad', async () => {
  let reqBody = null;
  const mockFetch = async (_u, o) => {
    reqBody = JSON.parse(o.body);
    return new Response(Buffer.from(mockWavBase64, 'base64'), { status: 200 });
  };
  const r = await synthesizeSpeechCascade({ text: 'أهلًا', gender: 'male', lang: 'ar', env: { GROQ_API_KEY: 'qk' }, unsafeUnitTestCompat: true, fetchImpl: mockFetch });
  assert.equal(r.ok, true);
  assert.equal(reqBody.voice, 'fahad');
});

test('G5 ai-engine [11] synthesizeSpeechCascade falls back to catalog[0] for unknown voice', async () => {
  let sentVoice = '';
  const mockFetch = async (_u, o) => {
    sentVoice = JSON.parse(o.body).generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName;
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: mockWavBase64 } }] } }]
    }), { status: 200 });
  };
  const r = await synthesizeSpeechCascade({ text: 'Test', gender: 'male', voiceName: 'NoSuchVoice', env: { GEMINI_API_KEY: 'gk' }, unsafeUnitTestCompat: true, fetchImpl: mockFetch });
  assert.equal(r.ok, true);
  assert.equal(sentVoice, 'Charon');
});

test('G5 ai-engine [12] synthesizeSpeechCascade strips markdown symbols before TTS call', async () => {
  let sentText = '';
  const mockFetch = async (_u, o) => {
    sentText = JSON.parse(o.body).contents[0].parts[0].text;
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: mockWavBase64 } }] } }]
    }), { status: 200 });
  };
  await synthesizeSpeechCascade({ text: '**Bold** [Link](https://x.test) `code`', env: { GEMINI_API_KEY: 'gk' }, unsafeUnitTestCompat: true, fetchImpl: mockFetch });
  assert.equal(sentText, 'Bold Link code');
});

test('G5 ai-engine [13] sanitizeStudyAnalysis normalizes numeric citations to [n]', () => {
  const s = sanitizeStudyAnalysis({
    title: 'Bio',
    keyPoints: [{ point: 'Cells divide', citation: 1 }, { point: 'DNA replicates', citation: '2' }, 'Plain string']
  }, 'en');
  assert.equal(s.keyPoints[0].citation, '[1]');
  assert.equal(s.keyPoints[1].citation, '[2]');
  assert.equal(s.keyPoints[2].citation, '');
});

test('G5 ai-engine [14] sanitizeStudyAnalysis pads quiz to 4 options & clamps correctIndex', () => {
  const s = sanitizeStudyAnalysis({
    quiz: [
      { q: 'Q1', options: ['A', 'B'], correctIndex: 99, explanation: 'Exp', citation: 1 },
      { q: 'DropMe', options: ['OnlyOne'], correctIndex: 0 }
    ]
  }, 'en');
  assert.equal(s.quiz.length, 1);
  assert.equal(s.quiz[0].options.length, 4);
  assert.equal(s.quiz[0].correctIndex, 0);
  assert.equal(s.quiz[0].citation, '[1]');
});

test('G5 ai-engine [15] sanitizeStudyAnalysis caps mindMap <=6 branches & <=4 children', () => {
  const s = sanitizeStudyAnalysis({
    mindMap: {
      root: 'Root',
      branches: Array.from({ length: 9 }, (_, i) => ({ label: `B${i}`, children: ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'] }))
    }
  }, 'en');
  assert.equal(s.mindMap.branches.length, 6);
  assert.equal(s.mindMap.branches[0].children.length, 4);
});

test('G5 ai-engine [16] sanitizeStudyAnalysis caps flashcards<=10, quiz<=6, keyPoints<=12', () => {
  const s = sanitizeStudyAnalysis({
    keyPoints: Array.from({ length: 20 }, (_, i) => ({ point: `KP${i}` })),
    flashcards: Array.from({ length: 15 }, (_, i) => ({ q: `Q${i}`, a: `A${i}` })),
    quiz: Array.from({ length: 10 }, (_, i) => ({ q: `QZ${i}`, options: ['1', '2', '3', '4'], correctIndex: 2 }))
  }, 'ar');
  assert.equal(s.keyPoints.length, 12);
  assert.equal(s.flashcards.length, 10);
  assert.equal(s.quiz.length, 6);
});

test('G5 ai-engine [17] sanitizeStudyAnalysis sanitizes studyPlan.actions & drops invalid', () => {
  const s = sanitizeStudyAnalysis({
    studyPlan: {
      advice: 'Pace gently',
      actions: [
        { type: 'add_goal', title: 'Review notes', cat: 'study', kind: 'time', target: 30, atTime: '17:00' },
        { type: 'delete_everything', title: 'nope' }
      ]
    }
  }, 'en');
  assert.equal(s.studyPlan.actions.length, 1);
  assert.equal(s.studyPlan.actions[0].type, 'add_goal');
  assert.equal(s.studyPlan.actions[0].atTime, '17:00');
});

test('G5 ai-engine [18] analyzeStudyMaterialsCascade fails with zero valid sources', async () => {
  const r = await analyzeStudyMaterialsCascade({ sources: [], env: { GEMINI_API_KEY: 'gk' } });
  assert.equal(r.ok, false);
});

test('G5 ai-engine [19] analyzeStudyMaterialsCascade sends multimodal PDF/image/text to Gemini', async () => {
  let reqBody = null;
  const mockFetch = async (_u, o) => {
    reqBody = JSON.parse(o.body);
    return new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              title: 'Cell Biology',
              summary: 'Cells are basic units [1].',
              keyPoints: [{ point: 'ATP', citation: '[1]' }],
              mindMap: { root: 'Cells', branches: [{ label: 'Energy', children: ['ATP'] }] },
              flashcards: [{ q: 'Powerhouse?', a: 'Mitochondria', citation: '[1]' }],
              quiz: [{ q: 'Unit?', options: ['Cell', 'Atom', 'Ion', 'Bit'], correctIndex: 0, explanation: 'Bio' }],
              audioOverviewScript: 'Short spoken recap.',
              studyPlan: { advice: 'Review 20 min', actions: [] }
            })
          }]
        }
      }]
    }), { status: 200 });
  };
  const r = await analyzeStudyMaterialsCascade({
    sources: [
      { kind: 'pdf', title: 'doc.pdf', mimeType: 'application/pdf', dataBase64: 'JVBERi0=' },
      { kind: 'image', title: 'img.png', mimeType: 'image/png', dataBase64: 'iVBORw0=' },
      { kind: 'text', title: 'note.txt', text: 'Mitochondria makes ATP.' }
    ],
    lang: 'en',
    companionGender: 'male',
    env: { GEMINI_API_KEY: 'gk', BLOOM_LOCAL_ONLY: 'false', BLOOM_AI_CLOUD: 'true', BLOOM_DATA_CLASS: 'public', BLOOM_AUDIENCE_AGE: 'adult_18_plus' },
    fetchImpl: mockFetch
  });
  assert.equal(r.ok, true);
  assert.equal(r.analysis.title, 'Cell Biology');
  assert.ok(reqBody.systemInstruction.parts[0].text.includes('Assistant'));
  assert.ok(reqBody.systemInstruction.parts[0].text.includes('NEVER mention period/cycle'));
  const parts = reqBody.contents[0].parts;
  assert.ok(parts.some(p => p.inlineData?.mimeType === 'application/pdf'));
  assert.ok(parts.some(p => p.inlineData?.mimeType === 'image/png'));
  assert.ok(parts.some(p => p.text?.includes('Mitochondria makes ATP')));
});

test('G5 ai-engine [20] analyzeStudyMaterialsCascade falls back to Groq for text sources', async () => {
  const mockFetch = async (url) => {
    if (String(url).includes('generativelanguage')) return new Response('', { status: 500 });
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ title: 'Groq Notes', summary: 'Ok [1]', keyPoints: [], flashcards: [], quiz: [] }) } }]
    }), { status: 200 });
  };
  const r = await analyzeStudyMaterialsCascade({
    sources: [{ kind: 'text', title: 'notes.txt', text: 'Physics kinematics' }],
    lang: 'en',
    env: { GEMINI_API_KEY: 'gk', GROQ_API_KEY: 'qk' },
    unsafeUnitTestCompat: true,
    fetchImpl: mockFetch
  });
  assert.equal(r.ok, true);
  assert.equal(r.analysis.title, 'Groq Notes');
  assert.match(r.source, /^groq:/);
});

test('G5 ai-engine [21] analyzeStudyMaterialsCascade honors cycle presence in system prompt', async () => {
  let sys = '';
  const mockFetch = async (_u, o) => {
    sys = JSON.parse(o.body).systemInstruction.parts[0].text;
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ title: 'Bio', summary: 'S' }) }] } }]
    }), { status: 200 });
  };
  await analyzeStudyMaterialsCascade({
    sources: [{ kind: 'text', title: 't', text: 'abc' }],
    userContext: { cycle: { day: 2, phase: 'menstrual' } },
    lang: 'en',
    env: { GEMINI_API_KEY: 'gk' },
    unsafeUnitTestCompat: true,
    fetchImpl: mockFetch
  });
  assert.ok(sys.includes('explicitly includes `cycle`'));
});

test('G5 ai-engine [22] askStudyGroundedCascade rejects missing question or sources', async () => {
  assert.equal((await askStudyGroundedCascade({ sources: [], question: 'hi', env: { GEMINI_API_KEY: 'k' } })).ok, false);
  assert.equal((await askStudyGroundedCascade({ sources: [{ kind: 'text', title: 't', text: 'abc' }], question: '', env: { GEMINI_API_KEY: 'k' } })).ok, false);
});

test('G5 ai-engine [23] askStudyGroundedCascade returns grounded answer, citations & actions', async () => {
  const mockFetch = async () => new Response(JSON.stringify({
    candidates: [{
      content: {
        parts: [{
          text: JSON.stringify({
            answer: 'ATP is synthesized in mitochondria [1].',
            citations: ['[1]'],
            actions: [{ type: 'add_goal', title: 'Review ATP', cat: 'study' }]
          })
        }]
      }
    }]
  }), { status: 200 });
  const r = await askStudyGroundedCascade({
    sources: [{ kind: 'text', title: 'bio.txt', text: 'ATP is made in mitochondria.' }],
    question: 'Where is ATP made?',
    lang: 'en',
    env: { GEMINI_API_KEY: 'gk' },
    unsafeUnitTestCompat: true,
    fetchImpl: mockFetch
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.citations, ['[1]']);
  assert.deepEqual(r.actions, []); // A grounded question does not authorize a goal.
});

test('G5 ai-engine [24] askStudyGroundedCascade falls back to Groq cleanly', async () => {
  let sys = '';
  const mockFetch = async (_u, o) => {
    sys = JSON.parse(o.body).messages[0].content;
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ answer: 'Grounded reply [1]', citations: [1], actions: [] }) } }]
    }), { status: 200 });
  };
  const r = await askStudyGroundedCascade({
    sources: [{ kind: 'text', title: 'doc', text: 'fact' }],
    question: 'What?',
    lang: 'ar',
    env: { GROQ_API_KEY: 'qk' },
    unsafeUnitTestCompat: true,
    fetchImpl: mockFetch
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.citations, ['[1]']);
  assert.match(r.source, /^groq:/);
  assert.ok(sys.includes('لا تذكر الدورة الشهرية إطلاقًا'));
});

test('G5 ai-engine [25] buildHumanCompanionMessages female AR uses المساعد', () => {
  const { system } = buildHumanCompanionMessages('مرحبًا', { name: 'سارة' }, null, [], 'ar', { companionGender: 'female' });
  assert.ok(system.includes('المساعد'));
  assert.ok(!system.includes('المساعد(male)'));
});

test('G5 ai-engine [26] buildHumanCompanionMessages male AR uses المساعد', () => {
  const { system } = buildHumanCompanionMessages('مرحبا', { name: 'أحمد' }, null, [], 'ar', { companionGender: 'male' });
  assert.ok(system.includes('المساعد'));
  assert.ok(system.includes('الرفيق=المساعد(male)'));
});

test('G5 ai-engine [27] buildHumanCompanionMessages DZ triggers anti-Egyptian-bleed rule', () => {
  const { system } = buildHumanCompanionMessages('لاباس', { location: { countryCode: 'DZ', city: 'Algiers' } }, null, [], 'ar');
  assert.ok(system.includes('DZ/MA'));
  assert.ok(system.includes('ممنوع تمامًا تسريب عامية مصرية'));
  assert.ok(system.includes('الدارجة المغاربية النظيفة'));
});

test('G5 ai-engine [28] buildHumanCompanionMessages MA EN triggers anti-Egyptian-bleed on Arabic & English-lock on English', () => {
  const arPrompt = buildHumanCompanionMessages('لاباس', { location: { countryCode: 'MA', city: 'Rabat' } }, null, [], 'en');
  assert.ok(arPrompt.system.includes('STRICTLY PROHIBIT Egyptian slang'));
  assert.ok(arPrompt.system.includes('user is in DZ/MA'));
  const enPrompt = buildHumanCompanionMessages('Good morning, plan my day!', { location: { countryCode: 'MA', city: 'Rabat' } }, null, [], 'en');
  assert.ok(enPrompt.system.includes('STRICT LANGUAGE LOCK'));
  assert.ok(!enPrompt.system.includes('إزيك'));
});

test('G5 ai-engine [29] buildHumanCompanionMessages includes studySummary & omits cycle when absent', () => {
  const { system } = buildHumanCompanionMessages('Help me study', { studySummary: [{ title: 'Bio', topics: ['Cells'] }] }, null, [], 'en');
  assert.ok(system.includes('Bio: Cells'));
  assert.ok(system.includes('NEVER bring up period/cycle'));
});

test('G5 ai-engine [30] buildHumanCompanionMessages printable mode injects designer instructions', () => {
  const { system } = buildHumanCompanionMessages('Make it sage', {}, null, [], 'en', { mode: 'printable' });
  assert.ok(system.includes('Printable PDF Studio mode is ACTIVE'));
  assert.ok(system.includes('update_printable'));
});

test('G5 ai-engine [31] parseCompanionOutput strips fenced BLOOM_META with zero leaks', () => {
  const out = parseCompanionOutput('All set!\n```json\n<<<BLOOM_META:{"emotion":"calm","intensity":3,"actions":[]}>>>\n```', 'hi', 'en');
  assert.equal(out.text, 'All set!');
  assert.ok(!/BLOOM_META|Supported action shapes|<<<|>>>/.test(out.text));
});

test('G5 ai-engine [32] parseCompanionOutput strips truncated BLOOM_META with zero leaks', () => {
  const out = parseCompanionOutput('Take a breath ♡\n<<<BLOOM_META:{"emotion":"tired"', 'tired', 'en');
  assert.equal(out.text, 'Take a breath ♡');
  assert.ok(!/BLOOM_META|<<</.test(out.text));
});

test('G5 ai-engine [33] parseCompanionOutput strips leaked action spec prose', () => {
  const out = parseCompanionOutput('Done!\nSupported action shapes: {"type":"add_goal"}', 'hi', 'en');
  assert.equal(out.text, 'Done!');
});

test('G5 ai-engine [34] parseCompanionOutput strips Arabic leaked action spec prose', () => {
  const out = parseCompanionOutput('تم التحديث ♡\nالأنواع المدعومة: {"type":"add_goal"}', 'hi', 'ar');
  assert.equal(out.text, 'تم التحديث ♡');
});

test('G5 ai-engine [35] parseCompanionOutput rejects malformed JSON yet keeps clean text', () => {
  const out = parseCompanionOutput('Here for you!\n<<<BLOOM_META:{not json}>>>', 'hi', 'en');
  assert.equal(out.text, 'Here for you!');
  assert.deepEqual(out.meta.actions, []);
});

test('G5 ai-engine [36] isAllowedFreeLlmApiUrl enforces SSRF & port rules strictly', () => {
  assert.equal(isAllowedFreeLlmApiUrl('http://127.0.0.1:3131/v1'), false);
  assert.equal(isAllowedFreeLlmApiUrl('http://localhost:3131/v1'), false);
  assert.equal(isAllowedFreeLlmApiUrl('http://127.0.0.1:8080/v1'), false);
  assert.equal(isAllowedFreeLlmApiUrl('https://user:pass@api.example.com/v1'), false);
  assert.equal(isAllowedFreeLlmApiUrl('https://10.0.0.1/v1'), false);
  assert.equal(isAllowedFreeLlmApiUrl('https://172.16.0.5/v1'), false);
  assert.equal(isAllowedFreeLlmApiUrl('https://router.local/v1'), false);
  assert.equal(isAllowedFreeLlmApiUrl('https://metadata.internal/v1'), false);
});
