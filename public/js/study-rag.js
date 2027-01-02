// @ts-check
/** @typedef {typeof globalThis & { Buffer?: { new (...args: never[]): unknown, byteLength(text: string, encoding: string): number, from(buffer: ArrayBufferLike, offset: number, length: number): { toString(encoding: string): string } } }} BufferGlobal */
// BloomDay Study RAG, Capability Manifest, Citation Guard & SM-2 Scheduler.
// Pure ESM, zero external dependencies, browser-global safe, Node.js safe.
// Covers BD-36 (retention/limits), X09 (no silent tail drop), X10 (strict citation range),
// and C02 (honest format capability manifest & tiered chunked ingestion).

/**
 * @typedef {'local_native' | 'local_text_only' | 'needs_native_ocr' | 'needs_ffmpeg' | 'unsupported'} FormatMode
 */

/**
 * @typedef {Object} DeviceTierConfig
 * @property {1 | 2 | 3} tier
 * @property {number} maxBytes
 * @property {number} maxPages
 * @property {number} maxSources
 * @property {number} maxCharsPerSource
 * @property {number} maxNotebooks
 * @property {number} checkpointBytes
 * @property {number} checkpointPages
 * @property {number} checkpointAudioSec
 * @property {number} chunkChars
 * @property {number} chunkOverlapChars
 * @property {number} maxVideoBytes
 */

/**
 * @typedef {Object} TruncationMeta
 * @property {boolean} truncated
 * @property {number} originalChars
 * @property {number} keptChars
 * @property {number} omittedChunks
 * @property {string | null} warningKey
 */

/**
 * @typedef {Object} FormatCapability
 * @property {string} id
 * @property {string} ext
 * @property {string} mimeType
 * @property {string} family
 * @property {FormatMode} mode
 * @property {boolean} canReadTextLocally
 * @property {boolean} canPreviewLocally
 * @property {boolean} requiresOcrEngine
 * @property {boolean} requiresFfmpegEngine
 * @property {boolean} ocrAvailable
 * @property {boolean} videoDecodeAvailable
 * @property {boolean} macrosAllowed
 * @property {boolean} scriptsAllowed
 * @property {boolean} syncBinaryAllowed
 * @property {string} labelAr
 * @property {string} labelEn
 * @property {string} reason
 */

/**
 * @typedef {Object} StudyChunk
 * @property {string} chunkId
 * @property {string} sourceId
 * @property {number} sourceIndex
 * @property {string} sourceTitle
 * @property {string} version
 * @property {number} index
 * @property {string} text
 * @property {string} normalizedText
 * @property {number} startOffset
 * @property {number} endOffset
 * @property {number} page
 * @property {boolean} pageEstimated
 * @property {string} section
 * @property {string | null} timestamp
 * @property {number | null} timestampSec
 */

/**
 * @typedef {Object} CheckpointMarker
 * @property {number} index
 * @property {'bytes' | 'pages' | 'audio' | 'final'} kind
 * @property {number} offsetChars
 * @property {number} byteOffset
 * @property {number} page
 * @property {number} timestampSec
 * @property {number} chunkCount
 */

/**
 * @typedef {Object} CitationValidationResult
 * @property {string} text
 * @property {string[]} validCitations
 * @property {string[]} invalidCitations
 * @property {boolean} grounded
 */

/**
 * @typedef {Object} FlashcardReviewResult
 * @property {string} [front]
 * @property {string} [back]
 * @property {number} repetitions
 * @property {number} intervalDays
 * @property {number} easeFactor
 * @property {number} lapses
 * @property {number} lastQuality
 * @property {string} lastReviewed
 * @property {string} dueDate
 * @property {'relearning' | 'review'} state
 */

export const DEFAULT_DEVICE_TIER = 1;
export const CHECKPOINT_BYTES = 2 * 1024 * 1024;
export const CHECKPOINT_PAGES = 5;
export const CHECKPOINT_AUDIO_SEC = 30;
export const ESTIMATED_CHARS_PER_PAGE = 2500;
export const MAX_PREVIEW_CHARS_DEFAULT = 320;

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;

/** @type {Readonly<Record<1 | 2 | 3, Readonly<DeviceTierConfig>>>} */
export const DEVICE_TIERS = Object.freeze({
  1: Object.freeze({
    tier: 1,
    maxBytes: 25 * MIB,
    maxPages: 100,
    maxSources: 20,
    maxCharsPerSource: 250_000,
    maxNotebooks: 200,
    checkpointBytes: CHECKPOINT_BYTES,
    checkpointPages: CHECKPOINT_PAGES,
    checkpointAudioSec: CHECKPOINT_AUDIO_SEC,
    chunkChars: 1800,
    chunkOverlapChars: 240,
    maxVideoBytes: 1 * GIB
  }),
  2: Object.freeze({
    tier: 2,
    maxBytes: 100 * MIB,
    maxPages: 500,
    maxSources: 100,
    maxCharsPerSource: 1_200_000,
    maxNotebooks: 500,
    checkpointBytes: CHECKPOINT_BYTES,
    checkpointPages: CHECKPOINT_PAGES,
    checkpointAudioSec: CHECKPOINT_AUDIO_SEC,
    chunkChars: 2000,
    chunkOverlapChars: 260,
    maxVideoBytes: 1 * GIB
  }),
  3: Object.freeze({
    tier: 3,
    maxBytes: 250 * MIB,
    maxPages: 1000,
    maxSources: 250,
    maxCharsPerSource: 2_500_000,
    maxNotebooks: 1000,
    checkpointBytes: CHECKPOINT_BYTES,
    checkpointPages: CHECKPOINT_PAGES,
    checkpointAudioSec: CHECKPOINT_AUDIO_SEC,
    chunkChars: 2200,
    chunkOverlapChars: 280,
    maxVideoBytes: 1 * GIB
  })
});

/**
 * Returns a mutable shallow copy of the requested device tier config.
 * Defaults safely to Tier 1 on unknown or missing tier input.
 * @param {number} [tier=1]
 * @returns {DeviceTierConfig}
 */
export function getDeviceTierConfig(tier = DEFAULT_DEVICE_TIER) {
  const num = Number(tier);
  if (num === 3) return { ...DEVICE_TIERS[3] };
  if (num === 2) return { ...DEVICE_TIERS[2] };
  return { ...DEVICE_TIERS[1] };
}

/**
 * Conservative device tier estimate based solely on explicit caller hints.
 * Never escalates above Tier 1 without sufficient memory and storage signals.
 * @param {{ deviceMemoryGb?: number, storageQuotaBytes?: number, maxTier?: number }} [hints]
 * @returns {DeviceTierConfig}
 */
export function estimateDeviceTier(hints = {}) {
  const memGb = Number(hints?.deviceMemoryGb || 0);
  const quota = Number(hints?.storageQuotaBytes || 0);
  const maxTier = Number(hints?.maxTier || 3);
  /** @type {1 | 2 | 3} */
  let tier = 1;
  if (memGb >= 8 && quota >= 2 * GIB) tier = 3;
  else if (memGb >= 4 && quota >= 512 * MIB) tier = 2;
  if (maxTier < tier) tier = maxTier === 2 ? 2 : 1;
  return getDeviceTierConfig(tier);
}

/**
 * @param {string} id
 * @param {string} ext
 * @param {string} mimeType
 * @param {string} family
 * @param {FormatMode} mode
 * @param {string} labelAr
 * @param {string} labelEn
 * @param {string} reason
 * @param {{ canReadTextLocally?: boolean, canPreviewLocally?: boolean }} [flags]
 * @returns {Readonly<FormatCapability>}
 */
function cap(id, ext, mimeType, family, mode, labelAr, labelEn, reason, flags = {}) {
  const isTextReadable = flags.canReadTextLocally ?? (mode === 'local_native' || mode === 'local_text_only');
  const isPreviewable = flags.canPreviewLocally ?? (mode !== 'unsupported');
  return Object.freeze({
    id,
    ext,
    mimeType,
    family,
    mode,
    canReadTextLocally: isTextReadable,
    canPreviewLocally: isPreviewable,
    requiresOcrEngine: mode === 'needs_native_ocr',
    requiresFfmpegEngine: mode === 'needs_ffmpeg',
    ocrAvailable: false,
    videoDecodeAvailable: false,
    macrosAllowed: false,
    scriptsAllowed: false,
    syncBinaryAllowed: false,
    labelAr,
    labelEn,
    reason
  });
}

/** @type {ReadonlyArray<Readonly<FormatCapability>>} */
export const FORMAT_CAPABILITY_MANIFEST = Object.freeze([
  // Documents & structured text
  cap('pdf', '.pdf', 'application/pdf', 'document', 'local_text_only',
    'PDF نصي (فحص المسح يتطلب OCR محلي)', 'Text PDF (scanned pages need native OCR)',
    'Text layers can be indexed locally; scanned/image PDFs require a native OCR engine (not bundled). Scripts inside PDFs are never executed.'),
  cap('txt', '.txt', 'text/plain', 'text', 'local_native',
    'نص عادي — قراءة محلية كاملة', 'Plain text — full local reading',
    'Decoded locally as UTF-8 in chunked segments with zero remote dependency.'),
  cap('md', '.md', 'text/markdown', 'text', 'local_native',
    'Markdown — قراءة محلية كاملة', 'Markdown — full local reading',
    'Decoded locally with heading hierarchy preserved for citations.'),
  cap('json', '.json', 'application/json', 'data', 'local_native',
    'JSON — قراءة محلية كنص منظم', 'JSON — full local structured text',
    'Read locally as safe text without executing code.'),
  cap('csv', '.csv', 'text/csv', 'spreadsheet', 'local_native',
    'CSV — قراءة محلية كاملة', 'CSV — full local reading',
    'Row-based local text indexing; formulas are never evaluated.'),
  cap('tsv', '.tsv', 'text/tab-separated-values', 'spreadsheet', 'local_native',
    'TSV — قراءة محلية كاملة', 'TSV — full local reading',
    'Tab-separated local text indexing; formulas are never evaluated.'),
  cap('docx', '.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'document', 'local_native',
    'DOCX — استخراج XML محلي آمن', 'DOCX — safe local XML extraction',
    'Pure-JS ZIP + word/document.xml extraction; no macros; reflowable (no fixed page claim).'),
  cap('pptx', '.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'presentation', 'local_text_only',
    'PPTX — نص الشرائح فقط (بلا ماكرو)', 'PPTX — slide text only (no macros)',
    'Slide XML text and speaker notes are extracted safely without running macros or animations.'),
  cap('xlsx', '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'spreadsheet', 'local_text_only',
    'XLSX — قيم نصية آمنة فقط (بلا ماكرو)', 'XLSX — safe cell text only (no macros)',
    'Reads cell values only; macros and formulas are never executed.'),
  cap('odt', '.odt', 'application/vnd.oasis.opendocument.text', 'document', 'local_text_only',
    'ODT — نص XML فقط', 'ODT — XML text only',
    'Reflowable document text extracted safely without fixed page guarantees.'),
  cap('odp', '.odp', 'application/vnd.oasis.opendocument.presentation', 'presentation', 'local_text_only',
    'ODP — نص الشرائح فقط', 'ODP — slide text only',
    'Slide XML text extracted safely without macros.'),
  cap('ods', '.ods', 'application/vnd.oasis.opendocument.spreadsheet', 'spreadsheet', 'local_text_only',
    'ODS — قيم آمنة فقط (بلا ماكرو)', 'ODS — safe values only (no macros)',
    'Spreadsheet values extracted safely; macros/formulas are never executed.'),
  cap('rtf', '.rtf', 'application/rtf', 'document', 'local_text_only',
    'RTF — نص فقط', 'RTF — text only',
    'Control words stripped safely to plain text; embedded objects are ignored.'),
  cap('html', '.html', 'text/html', 'markup', 'local_text_only',
    'HTML — نص منقّى فقط (بلا سكربت)', 'HTML — sanitized text only (no scripts)',
    'Scripts, styles, and event handlers are stripped; rendered strictly as plain text.'),
  cap('svg', '.svg', 'image/svg+xml', 'markup', 'local_text_only',
    'SVG — نص وبيانات آمنة فقط (بلا سكربت)', 'SVG — safe text/metadata only (no scripts)',
    'Active SVG scripts/handlers are stripped; never executed or injected raw.'),
  cap('tex', '.tex', 'application/x-tex', 'markup', 'local_text_only',
    'LaTeX — نص مصدري فقط', 'LaTeX — source text only',
    'Indexed as raw source text so equations and variable definitions stay intact.'),
  cap('vtt', '.vtt', 'text/vtt', 'transcript', 'local_native',
    'WebVTT — تفريغ زمني محلي كامل', 'WebVTT — full local timestamped transcript',
    'Timestamps and cues indexed natively offline.'),
  cap('srt', '.srt', 'application/x-subrip', 'transcript', 'local_native',
    'SRT — تفريغ زمني محلي كامل', 'SRT — full local timestamped transcript',
    'Timestamps and subtitles indexed natively offline.'),
  cap('code', '.code', 'text/x-code', 'code', 'local_text_only',
    'ملف برمجي — قراءة كنص فقط (بلا تنفيذ)', 'Source code — read as text only (never executed)',
    'Indexed strictly as static plain text; never executed.'),

  // Images (preview/metadata native, OCR NOT bundled!)
  cap('png', '.png', 'image/png', 'image', 'needs_native_ocr',
    'PNG — معاينة محلية؛ النص يحتاج OCR محلي', 'PNG — local preview; text needs native OCR',
    'Image metadata and local preview work natively, but text extraction requires a native OCR engine (not bundled; OCR is never faked).',
    { canReadTextLocally: false, canPreviewLocally: true }),
  cap('jpeg', '.jpg', 'image/jpeg', 'image', 'needs_native_ocr',
    'JPEG — معاينة محلية؛ النص يحتاج OCR محلي', 'JPEG — local preview; text needs native OCR',
    'Image metadata and local preview work natively (EXIF excluded from sync); OCR requires a native engine (not bundled).',
    { canReadTextLocally: false, canPreviewLocally: true }),
  cap('webp', '.webp', 'image/webp', 'image', 'needs_native_ocr',
    'WebP — معاينة محلية؛ النص يحتاج OCR محلي', 'WebP — local preview; text needs native OCR',
    'Image metadata and local preview work natively; OCR requires a native engine (not bundled).',
    { canReadTextLocally: false, canPreviewLocally: true }),
  cap('heic', '.heic', 'image/heic', 'image', 'needs_native_ocr',
    'HEIC — يحتاج تحويل نسخة أو OCR محلي', 'HEIC — needs local conversion or native OCR',
    'HEIC decoding and OCR require native platform support; export a PNG/JPEG copy if preview is unavailable.',
    { canReadTextLocally: false, canPreviewLocally: false }),
  cap('avif', '.avif', 'image/avif', 'image', 'needs_native_ocr',
    'AVIF — معاينة عند دعم الجهاز؛ OCR غير متاح', 'AVIF — preview if supported; OCR needs native engine',
    'Text extraction requires a native OCR engine (not bundled).',
    { canReadTextLocally: false, canPreviewLocally: true }),
  cap('tiff', '.tiff', 'image/tiff', 'image', 'needs_native_ocr',
    'TIFF — يحتاج OCR محلي', 'TIFF — needs native OCR',
    'Multi-page TIFF decoding and OCR require a native engine (not bundled).',
    { canReadTextLocally: false, canPreviewLocally: false }),
  cap('bmp', '.bmp', 'image/bmp', 'image', 'needs_native_ocr',
    'BMP — معاينة محلية؛ النص يحتاج OCR محلي', 'BMP — local preview; text needs native OCR',
    'OCR requires a native engine (not bundled).',
    { canReadTextLocally: false, canPreviewLocally: true }),
  cap('gif', '.gif', 'image/gif', 'image', 'needs_native_ocr',
    'GIF — معاينة محلية؛ النص يحتاج OCR محلي', 'GIF — local preview; text needs native OCR',
    'OCR requires a native engine (not bundled).',
    { canReadTextLocally: false, canPreviewLocally: true }),

  // Audio & Video (metadata/external VTT/SRT local; decoding/ASR needs ffmpeg!)
  cap('mp3', '.mp3', 'audio/mpeg', 'audio', 'needs_ffmpeg',
    'MP3 — بيانات وصفية فقط؛ التفريغ يحتاج ffmpeg/ASR', 'MP3 — metadata only; decoding needs ffmpeg/ASR',
    'Local playback/metadata only; audio decoding and transcription require native ffmpeg/ASR (never faked).',
    { canReadTextLocally: false, canPreviewLocally: true }),
  cap('wav', '.wav', 'audio/wav', 'audio', 'needs_ffmpeg',
    'WAV — بيانات وصفية فقط؛ التفريغ يحتاج ffmpeg/ASR', 'WAV — metadata only; decoding needs ffmpeg/ASR',
    'Audio transcription requires native ffmpeg/ASR (never faked).',
    { canReadTextLocally: false, canPreviewLocally: true }),
  cap('m4a', '.m4a', 'audio/mp4', 'audio', 'needs_ffmpeg',
    'M4A — بيانات وصفية فقط؛ التفريغ يحتاج ffmpeg/ASR', 'M4A — metadata only; decoding needs ffmpeg/ASR',
    'Audio decoding/ASR requires native ffmpeg (never faked).',
    { canReadTextLocally: false, canPreviewLocally: true }),
  cap('ogg', '.ogg', 'audio/ogg', 'audio', 'needs_ffmpeg',
    'OGG — بيانات وصفية فقط؛ التفريغ يحتاج ffmpeg/ASR', 'OGG — metadata only; decoding needs ffmpeg/ASR',
    'Audio decoding/ASR requires native ffmpeg (never faked).',
    { canReadTextLocally: false, canPreviewLocally: true }),
  cap('opus', '.opus', 'audio/opus', 'audio', 'needs_ffmpeg',
    'Opus — بيانات وصفية فقط؛ التفريغ يحتاج ffmpeg/ASR', 'Opus — metadata only; decoding needs ffmpeg/ASR',
    'Audio decoding/ASR requires native ffmpeg (never faked).',
    { canReadTextLocally: false, canPreviewLocally: true }),
  cap('flac', '.flac', 'audio/flac', 'audio', 'needs_ffmpeg',
    'FLAC — بيانات وصفية فقط؛ التفريغ يحتاج ffmpeg/ASR', 'FLAC — metadata only; decoding needs ffmpeg/ASR',
    'Audio decoding/ASR requires native ffmpeg (never faked).',
    { canReadTextLocally: false, canPreviewLocally: true }),
  cap('aac', '.aac', 'audio/aac', 'audio', 'needs_ffmpeg',
    'AAC — بيانات وصفية فقط؛ التفريغ يحتاج ffmpeg/ASR', 'AAC — metadata only; decoding needs ffmpeg/ASR',
    'Audio decoding/ASR requires native ffmpeg (never faked).',
    { canReadTextLocally: false, canPreviewLocally: true }),
  cap('mp4', '.mp4', 'video/mp4', 'video', 'needs_ffmpeg',
    'MP4 — بيانات وصفية/ترجمة فقط؛ فك الفيديو يحتاج ffmpeg', 'MP4 — metadata/transcript only; video decoding needs ffmpeg',
    'Attach a .vtt/.srt transcript for local indexing. Video frame/audio decoding requires native ffmpeg (never faked).',
    { canReadTextLocally: false, canPreviewLocally: true }),
  cap('webm', '.webm', 'video/webm', 'video', 'needs_ffmpeg',
    'WebM — بيانات وصفية/ترجمة فقط؛ فك الفيديو يحتاج ffmpeg', 'WebM — metadata/transcript only; video decoding needs ffmpeg',
    'Attach a .vtt/.srt transcript for local indexing. Video decoding requires native ffmpeg (never faked).',
    { canReadTextLocally: false, canPreviewLocally: true }),
  cap('mov', '.mov', 'video/quicktime', 'video', 'needs_ffmpeg',
    'MOV — يحتاج ffmpeg لفك الفيديو', 'MOV — video decoding needs ffmpeg',
    'Attach a .vtt/.srt transcript for local indexing. Decoding requires native ffmpeg (never faked).',
    { canReadTextLocally: false, canPreviewLocally: false }),
  cap('mkv', '.mkv', 'video/x-matroska', 'video', 'needs_ffmpeg',
    'MKV — يحتاج ffmpeg لفك الفيديو', 'MKV — video decoding needs ffmpeg',
    'Attach a .vtt/.srt transcript for local indexing. Decoding requires native ffmpeg (never faked).',
    { canReadTextLocally: false, canPreviewLocally: false }),

  // Legacy Office binary & unsupported / executable / archive formats
  cap('doc', '.doc', 'application/msword', 'legacy_office', 'unsupported',
    'DOC قديم — غير مدعوم مباشرة', 'Legacy DOC — unsupported directly',
    'Convert locally to .docx or text PDF before importing; legacy binary macros are never executed.',
    { canReadTextLocally: false, canPreviewLocally: false }),
  cap('xls', '.xls', 'application/vnd.ms-excel', 'legacy_office', 'unsupported',
    'XLS قديم — غير مدعوم مباشرة', 'Legacy XLS — unsupported directly',
    'Export locally as .csv/.tsv or .xlsx before importing; legacy macros are never executed.',
    { canReadTextLocally: false, canPreviewLocally: false }),
  cap('ppt', '.ppt', 'application/vnd.ms-powerpoint', 'legacy_office', 'unsupported',
    'PPT قديم — غير مدعوم مباشرة', 'Legacy PPT — unsupported directly',
    'Export locally as .pptx or text PDF before importing; legacy macros are never executed.',
    { canReadTextLocally: false, canPreviewLocally: false }),
  cap('unsupported', '', 'application/octet-stream', 'unsupported', 'unsupported',
    'صيغة غير مدعومة', 'Unsupported file format',
    'File type is not supported for local study ingestion. Executables, macros, and arbitrary archives are rejected.',
    { canReadTextLocally: false, canPreviewLocally: false })
]);

const CAP_BY_ID = new Map(FORMAT_CAPABILITY_MANIFEST.map((c) => [c.id, c]));

/** @type {Record<string, string>} */
const EXT_ALIAS_TO_CAP_ID = {
  pdf: 'pdf',
  txt: 'txt',
  text: 'txt',
  log: 'txt',
  md: 'md',
  markdown: 'md',
  json: 'json',
  csv: 'csv',
  tsv: 'tsv',
  docx: 'docx',
  pptx: 'pptx',
  xlsx: 'xlsx',
  odt: 'odt',
  odp: 'odp',
  ods: 'ods',
  rtf: 'rtf',
  html: 'html',
  htm: 'html',
  svg: 'svg',
  tex: 'tex',
  latex: 'tex',
  vtt: 'vtt',
  srt: 'srt',
  // Code-as-text extensions
  js: 'code', mjs: 'code', cjs: 'code', ts: 'code', tsx: 'code', jsx: 'code',
  py: 'code', rs: 'code', go: 'code', java: 'code', c: 'code', h: 'code',
  cpp: 'code', cc: 'code', cs: 'code', css: 'code', sql: 'code', yaml: 'code',
  yml: 'code', xml: 'code', toml: 'code', ini: 'code', sh: 'code', ps1: 'code',
  // Images
  png: 'png',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  webp: 'webp',
  heic: 'heic',
  heif: 'heic',
  avif: 'avif',
  tiff: 'tiff',
  tif: 'tiff',
  bmp: 'bmp',
  gif: 'gif',
  // Audio
  mp3: 'mp3',
  wav: 'wav',
  m4a: 'm4a',
  ogg: 'ogg',
  oga: 'ogg',
  opus: 'opus',
  flac: 'flac',
  aac: 'aac',
  // Video
  mp4: 'mp4',
  m4v: 'mp4',
  webm: 'webm',
  mov: 'mov',
  mkv: 'mkv',
  // Legacy office
  doc: 'doc',
  xls: 'xls',
  ppt: 'ppt'
};

/** @type {Record<string, string>} */
const MIME_ALIAS_TO_CAP_ID = {
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'text/markdown': 'md',
  'text/x-markdown': 'md',
  'application/json': 'json',
  'text/json': 'json',
  'text/csv': 'csv',
  'application/csv': 'csv',
  'text/tab-separated-values': 'tsv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.oasis.opendocument.text': 'odt',
  'application/vnd.oasis.opendocument.presentation': 'odp',
  'application/vnd.oasis.opendocument.spreadsheet': 'ods',
  'application/rtf': 'rtf',
  'text/rtf': 'rtf',
  'text/html': 'html',
  'image/svg+xml': 'svg',
  'application/x-tex': 'tex',
  'application/x-latex': 'tex',
  'text/x-tex': 'tex',
  'text/vtt': 'vtt',
  'application/x-subrip': 'srt',
  'text/javascript': 'code',
  'application/javascript': 'code',
  'application/typescript': 'code',
  'text/x-python': 'code',
  'text/x-code': 'code',
  'text/css': 'code',
  'application/xml': 'code',
  'text/xml': 'code',
  'application/x-yaml': 'code',
  'text/yaml': 'code',
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/jpg': 'jpeg',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heic',
  'image/avif': 'avif',
  'image/tiff': 'tiff',
  'image/bmp': 'bmp',
  'image/gif': 'gif',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/ogg': 'ogg',
  'audio/opus': 'opus',
  'audio/flac': 'flac',
  'audio/aac': 'aac',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-matroska': 'mkv',
  'application/msword': 'doc',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.ms-powerpoint': 'ppt'
};

/**
 * Honestly classifies a file extension, filename, or MIME type against the capability manifest.
 * Never falsely claims OCR or video decoding capability without an actual engine.
 * @param {string} extOrMime
 * @returns {FormatCapability}
 */
export function getFormatCapability(extOrMime) {
  const raw = String(extOrMime || '').trim().toLowerCase().split(';')[0].trim();
  const fallback = /** @type {FormatCapability} */ ({ ...CAP_BY_ID.get('unsupported') });
  if (!raw) return fallback;

  if (MIME_ALIAS_TO_CAP_ID[raw]) {
    return /** @type {FormatCapability} */ ({ ...CAP_BY_ID.get(MIME_ALIAS_TO_CAP_ID[raw]) });
  }

  let ext = raw;
  if (raw.includes('/')) {
    // Unknown MIME type (e.g., application/x-msdownload, application/zip)
    return { ...fallback, mimeType: raw };
  }
  const dot = raw.lastIndexOf('.');
  if (dot >= 0) ext = raw.slice(dot + 1);
  if (EXT_ALIAS_TO_CAP_ID[ext]) {
    const found = /** @type {FormatCapability} */ ({ ...CAP_BY_ID.get(EXT_ALIAS_TO_CAP_ID[ext]) });
    if (found.id === 'code') found.ext = `.${ext}`;
    return found;
  }

  return { ...fallback, ext: ext ? `.${ext}` : '' };
}

/**
 * Strips NUL bytes while preserving tabs/newlines for plain-text storage.
 * @param {unknown} value
 * @returns {string}
 */
function stripNul(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).replace(/\u0000/g, '');
}

/**
 * Estimates UTF-8 byte length cleanly across Node and browsers.
 * @param {string} text
 * @returns {number}
 */
function byteLengthUtf8(text) {
  if (typeof TextEncoder === 'function') {
    return new TextEncoder().encode(text).byteLength;
  }
  const buf = /** @type {BufferGlobal} */ (globalThis).Buffer;
  if (typeof buf === 'function') {
    return buf.byteLength(text, 'utf8');
  }
  return text.length * 2;
}

/**
 * Truncates text without splitting UTF-16 surrogate pairs and always returns explicit metadata.
 * @param {unknown} rawText
 * @param {number} maxChars
 * @param {{ chunkChars?: number, warningKey?: string, trim?: boolean }} [options]
 * @returns {{ text: string } & TruncationMeta}
 */
export function truncateWithMeta(rawText, maxChars, options = {}) {
  const cleaned = stripNul(rawText);
  const full = options.trim ? cleaned.trim() : cleaned;
  const originalChars = full.length;
  const limit = Number.isFinite(Number(maxChars)) && Number(maxChars) >= 0
    ? Math.floor(Number(maxChars))
    : DEVICE_TIERS[1].maxCharsPerSource;
  const chunkChars = Math.max(200, Math.floor(Number(options.chunkChars) || DEVICE_TIERS[1].chunkChars));

  if (originalChars <= limit) {
    return {
      text: full,
      truncated: false,
      originalChars,
      keptChars: originalChars,
      omittedChunks: 0,
      warningKey: null
    };
  }

  let cut = limit;
  if (cut > 0) {
    const code = full.charCodeAt(cut - 1);
    if (code >= 0xd800 && code <= 0xdbff) cut -= 1;
  }
  const text = full.slice(0, cut);
  const omittedChars = originalChars - text.length;
  const omittedChunks = Math.max(1, Math.ceil(omittedChars / chunkChars));
  return {
    text,
    truncated: true,
    originalChars,
    keptChars: text.length,
    omittedChunks,
    warningKey: options.warningKey || 'study_text_truncated'
  };
}

/**
 * Normalizes a single Unicode character for AR/EN search matching.
 * Diacritics, tatweel, and Quranic annotation marks map to '' (dropped).
 * Hamza/alef/taa marbuta/alef maksura and Arabic-Indic digits are folded.
 * @param {string} ch
 * @returns {string}
 */
function foldCharForSearch(ch) {
  const cp = ch.codePointAt(0) || 0;
  // Arabic diacritics (tashkeel), superscript alef, tatweel, Quranic marks
  if ((cp >= 0x064b && cp <= 0x065f) || cp === 0x0670 || cp === 0x0640 || (cp >= 0x06d6 && cp <= 0x06ed)) {
    return '';
  }
  // Arabic-Indic digits ٠-٩ -> 0-9
  if (cp >= 0x0660 && cp <= 0x0669) return String(cp - 0x0660);
  // Extended Arabic-Indic digits ۰-۹ -> 0-9
  if (cp >= 0x06f0 && cp <= 0x06f9) return String(cp - 0x06f0);
  // Alef / hamza variants
  if (cp === 0x0622 || cp === 0x0623 || cp === 0x0625 || cp === 0x0671) return '\u0627';
  if (cp === 0x0649) return '\u064a'; // ى -> ي
  if (cp === 0x0629) return '\u0647'; // ة -> ه
  if (cp === 0x0624) return '\u0648'; // ؤ -> و
  if (cp === 0x0626) return '\u064a'; // ئ -> ي
  return ch.toLowerCase();
}

/**
 * Normalizes raw text for AR/EN matching while tracking exact UTF-16 raw offsets.
 * @param {string} raw
 * @returns {{ normalized: string, rawStarts: number[], rawEnds: number[] }}
 */
function normalizeWithOffsets(raw) {
  const str = String(raw || '');
  /** @type {string[]} */
  const out = [];
  /** @type {number[]} */
  const rawStarts = [];
  /** @type {number[]} */
  const rawEnds = [];
  let i = 0;
  while (i < str.length) {
    const cp = str.codePointAt(i) || 0;
    const step = cp > 0xffff ? 2 : 1;
    const ch = str.slice(i, i + step);
    const folded = foldCharForSearch(ch);
    for (let k = 0; k < folded.length; k++) {
      out.push(folded[k]);
      rawStarts.push(i);
      rawEnds.push(i + step);
    }
    i += step;
  }
  return { normalized: out.join(''), rawStarts, rawEnds };
}

const AR_STRIP_RE = /[\u064b-\u065f\u0670\u0640\u06d6-\u06ed]/g;
const AR_ALEF_RE = /[\u0622\u0623\u0625\u0671]/g;
const AR_DIGIT_RE = /[\u0660-\u0669\u06f0-\u06f9]/g;
const NON_ASCII_RE = /[^\x00-\x7f]/;

/**
 * Normalizes Arabic & English text for offline BM25 indexing (diacritic, tatweel, hamza, digit folding).
 * Fast native regex path avoids per-char array allocation on long documents.
 * @param {unknown} str
 * @returns {string}
 */
export function normalizeSearchText(str) {
  const s = String(str || '').toLowerCase();
  if (!NON_ASCII_RE.test(s)) return s;
  return s
    .replace(AR_STRIP_RE, '')
    .replace(AR_ALEF_RE, '\u0627')
    .replace(/\u0649/g, '\u064a')
    .replace(/\u0629/g, '\u0647')
    .replace(/\u0624/g, '\u0648')
    .replace(/\u0626/g, '\u064a')
    .replace(AR_DIGIT_RE, (c) => {
      const code = c.charCodeAt(0);
      return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
    });
}

const TOKEN_RE = /[\p{L}\p{N}]+/gu;
const AR_ONLY_TOKEN_RE = /^[\u0621-\u064a]+$/;
const AR_PROCLITICS = ['وال', 'بال', 'كال', 'فال', 'لل', 'ال'];
const AR_POSSESSIVE_SUFFIXES = ['ها', 'هم', 'كم'];
const AR_PLURAL_SUFFIXES = ['ون', 'ين', 'ات'];
/** @type {Record<string, string>} */
const AR_BROKEN_PLURALS = {
  كتب: 'كتاب',
  مدارس: 'مدرسه',
  علوم: 'علم',
  دروس: 'درس',
  طرق: 'طريقه',
  قوانين: 'قانون',
  مهام: 'مهمه',
  افكار: 'فكره',
  مواد: 'ماده',
  اقسام: 'قسم',
  فصول: 'فصل',
  ابواب: 'باب',
  انواع: 'نوع',
  اهداف: 'هدف',
  امثله: 'مثال',
  ارقام: 'رقم',
  مفاهيم: 'مفهوم',
  مسائل: 'مساله',
  تجارب: 'تجربه',
  قواعد: 'قاعده',
  عناصر: 'عنصر',
  مصادر: 'مصدر',
  مراجع: 'مرجع',
  مراحل: 'مرحله',
  نتائج: 'نتيجه'
};
const AR_CANONICAL_SINGULARS = new Set(Object.values(AR_BROKEN_PLURALS));

/**
 * Deterministic lightweight Arabic stemmer applied only to pure Arabic tokens.
 * English and numeric tokens are returned unchanged.
 * @param {string} tok
 * @returns {string}
 */
export function stemArabicToken(tok) {
  if (!AR_ONLY_TOKEN_RE.test(tok)) return tok;
  if (Object.prototype.hasOwnProperty.call(AR_BROKEN_PLURALS, tok)) {
    return AR_BROKEN_PLURALS[tok];
  }
  if (AR_CANONICAL_SINGULARS.has(tok)) return tok;
  let stem = tok;
  for (const pre of AR_PROCLITICS) {
    if (stem.startsWith(pre) && stem.length - pre.length >= 3) {
      stem = stem.slice(pre.length);
      break;
    }
  }
  if (Object.prototype.hasOwnProperty.call(AR_BROKEN_PLURALS, stem)) {
    return AR_BROKEN_PLURALS[stem];
  }
  if (AR_CANONICAL_SINGULARS.has(stem)) return stem;
  for (const suf of AR_POSSESSIVE_SUFFIXES) {
    if (stem.endsWith(suf) && stem.length - suf.length >= 3) {
      stem = stem.slice(0, -suf.length);
      break;
    }
  }
  if (Object.prototype.hasOwnProperty.call(AR_BROKEN_PLURALS, stem)) {
    return AR_BROKEN_PLURALS[stem];
  }
  if (AR_CANONICAL_SINGULARS.has(stem)) return stem;
  for (const suf of AR_PLURAL_SUFFIXES) {
    if (stem.endsWith(suf) && stem.length - suf.length >= 3) {
      stem = stem.slice(0, -suf.length);
      break;
    }
  }
  if (Object.prototype.hasOwnProperty.call(AR_BROKEN_PLURALS, stem)) {
    return AR_BROKEN_PLURALS[stem];
  }
  return stem;
}

/**
 * Tokenizes Arabic & English text into folded alphanumeric terms with light Arabic stemming.
 * @param {unknown} str
 * @returns {string[]}
 */
export function tokenizeSearchText(str) {
  const norm = normalizeSearchText(str);
  const rawTokens = norm.match(TOKEN_RE) || [];
  return rawTokens.map(stemArabicToken);
}

/**
 * Parses HH:MM:SS(.mmm) or MM:SS timestamps into seconds.
 * @param {string} ts
 * @returns {number | null}
 */
function parseTimestampSeconds(ts) {
  const parts = String(ts || '').trim().split(':').map((p) => parseFloat(p.replace(',', '.')));
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return null;
}

const PAGE_MARKER_RE = /^(?:<!--\s*page\s*:\s*(\d+)\s*-->|\[\s*(?:page|p\.?|صفحة)\s*(\d+)\s*\]|={2,}\s*(?:page|صفحة)\s*(\d+)\s*={2,}|(?:page|صفحة)\s+(\d+)\s*)$/i;
const HEADING_RE = /^(#{1,6})\s+(.+?)\s*$/;
const TIMESTAMP_RE = /(?:^|\[|\s)(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)(?:\s*-->|\]|\s|$)/;

/**
 * Splits text into page/section/timestamp-aware overlapping chunks without dropping tail content.
 * @param {string} text
 * @param {{
 *   sourceId?: string,
 *   sourceIndex?: number,
 *   sourceTitle?: string,
 *   version?: string,
 *   chunkChars?: number,
 *   chunkOverlapChars?: number,
 *   estimatedCharsPerPage?: number,
 *   computeNormalized?: boolean
 * }} [options]
 * @returns {StudyChunk[]}
 */
export function splitTextIntoChunks(text, options = {}) {
  const raw = stripNul(text);
  if (!raw.trim()) return [];
  const computeNormalized = options.computeNormalized !== false;

  const sourceId = String(options.sourceId || 'src_0');
  const sourceIndex = Number.isInteger(options.sourceIndex) ? Number(options.sourceIndex) : 0;
  const sourceTitle = String(options.sourceTitle || 'Source');
  const version = String(options.version || 'v1');
  const chunkChars = Math.max(200, Math.floor(Number(options.chunkChars) || DEVICE_TIERS[1].chunkChars));
  const overlapRaw = Number(options.chunkOverlapChars);
  const overlap = Math.max(
    0,
    Math.min(
      Math.floor(chunkChars / 2),
      Math.floor(Number.isFinite(overlapRaw) ? overlapRaw : DEVICE_TIERS[1].chunkOverlapChars)
    )
  );
  const charsPerPage = Math.max(500, Math.floor(Number(options.estimatedCharsPerPage) || ESTIMATED_CHARS_PER_PAGE));

  // First annotate structural lines (page markers, headings, timestamps)
  /** @type {Array<{ start: number, end: number, page: number, pageEstimated: boolean, section: string, timestamp: string | null, timestampSec: number | null }>} */
  const segments = [];
  let explicitPage = false;
  let currentPage = 1;
  let currentSection = '';
  /** @type {string | null} */
  let currentTs = null;
  /** @type {number | null} */
  let currentTsSec = null;

  // Record explicit page boundary offsets so chunks break cleanly on page transitions
  /** @type {number[]} */
  const pageBreakOffsets = [];
  let cursor = 0;
  while (cursor < raw.length) {
    const ffIdx = raw.indexOf('\f', cursor);
    const nlIdx = raw.indexOf('\n', cursor);
    /** @type {number} */
    let lineEnd;
    let isFormFeed = false;
    if (ffIdx >= 0 && (nlIdx < 0 || ffIdx < nlIdx)) {
      lineEnd = ffIdx;
      isFormFeed = true;
    } else if (nlIdx >= 0) {
      lineEnd = nlIdx;
    } else {
      lineEnd = raw.length;
    }
    const line = raw.slice(cursor, lineEnd);
    const trimmed = line.trim();

    const pm = trimmed.match(PAGE_MARKER_RE);
    if (pm) {
      const pNum = Number(pm[1] || pm[2] || pm[3] || pm[4]);
      if (Number.isInteger(pNum) && pNum > 0) {
        explicitPage = true;
        currentPage = pNum;
        if (cursor > 0) pageBreakOffsets.push(cursor);
      }
    } else {
      const hm = trimmed.match(HEADING_RE);
      if (hm) currentSection = hm[2].trim().slice(0, 120);
      const tm = trimmed.match(TIMESTAMP_RE);
      if (tm) {
        currentTs = tm[1];
        currentTsSec = parseTimestampSeconds(tm[1]);
      }
    }

    const nextCursor = lineEnd < raw.length ? lineEnd + 1 : raw.length;
    segments.push({
      start: cursor,
      end: nextCursor,
      page: explicitPage ? currentPage : Math.floor(cursor / charsPerPage) + 1,
      pageEstimated: !explicitPage,
      section: currentSection,
      timestamp: currentTs,
      timestampSec: currentTsSec
    });

    if (isFormFeed) {
      explicitPage = true;
      currentPage += 1;
    }
    cursor = nextCursor;
  }

  // Group contiguous lines into chunks respecting chunkChars and overlap
  /** @type {StudyChunk[]} */
  const chunks = [];
  let start = 0;
  let segPtr = 0;
  let chunkIdx = 0;

  let pbPtr = 0;
  while (start < raw.length) {
    while (pbPtr < pageBreakOffsets.length && pageBreakOffsets[pbPtr] <= start) pbPtr++;
    let end = Math.min(raw.length, start + chunkChars);
    const nextPageBreak = pbPtr < pageBreakOffsets.length ? pageBreakOffsets[pbPtr] : -1;
    const hitPageBreak = nextPageBreak > start && nextPageBreak <= end;
    if (hitPageBreak) {
      end = nextPageBreak;
    } else if (end < raw.length) {
      // Prefer snapping end back to a paragraph/newline/space boundary when not at EOF
      const windowStart = Math.max(start + Math.floor(chunkChars * 0.55), start + 1);
      const sub = raw.slice(windowStart, end);
      const paraBreak = sub.lastIndexOf('\n\n');
      const lineBreak = paraBreak >= 0 ? paraBreak + 1 : sub.lastIndexOf('\n');
      const spaceBreak = lineBreak >= 0 ? lineBreak : sub.lastIndexOf(' ');
      if (spaceBreak >= 0) {
        end = windowStart + spaceBreak + 1;
      } else {
        // Avoid splitting surrogate pair
        const code = raw.charCodeAt(end - 1);
        if (code >= 0xd800 && code <= 0xdbff) end -= 1;
      }
    }

    if (end <= start) end = Math.min(raw.length, start + chunkChars);

    while (segPtr + 1 < segments.length && segments[segPtr].end <= start) segPtr++;
    const meta = segments[segPtr] || { page: 1, pageEstimated: true, section: '', timestamp: null, timestampSec: null };
    const chunkText = raw.slice(start, end);
    if (chunkText.trim()) {
      chunks.push({
        chunkId: `${sourceId}:c${chunkIdx}`,
        sourceId,
        sourceIndex,
        sourceTitle,
        version,
        index: chunkIdx,
        text: chunkText,
        normalizedText: computeNormalized ? normalizeSearchText(chunkText) : '',
        startOffset: start,
        endOffset: end,
        page: meta.page,
        pageEstimated: meta.pageEstimated,
        section: meta.section,
        timestamp: meta.timestamp,
        timestampSec: meta.timestampSec
      });
      chunkIdx++;
    }

    if (end >= raw.length) break;
    // Do not overlap back across an explicit page boundary
    let nextStart = hitPageBreak ? end : Math.max(start + 1, end - overlap);
    // Avoid starting inside a UTF-16 surrogate pair
    const nc = raw.charCodeAt(nextStart);
    if (nc >= 0xdc00 && nc <= 0xdfff && nextStart + 1 < raw.length) nextStart += 1;
    start = nextStart;
  }

  return chunks;
}

/**
 * Chunked text ingestion with device tier limits, checkpoint markers (2 MiB / 5 pages / 30s audio),
 * resume support, cancellation, and explicit truncation metadata (zero silent drops).
 * @param {string} rawText
 * @param {{
 *   sourceId?: string,
 *   sourceIndex?: number,
 *   sourceTitle?: string,
 *   version?: string,
 *   tier?: number,
 *   maxChars?: number,
 *   maxPages?: number,
 *   chunkChars?: number,
 *   chunkOverlapChars?: number,
 *   computeNormalized?: boolean,
 *   resumeFromCheckpoint?: CheckpointMarker | null,
 *   onProgress?: (info: { processedChunks: number, totalChunks: number, offsetChars: number, page: number }) => void,
 *   signal?: AbortSignal | null
 * }} [options]
 */
export function ingestTextInChunks(rawText, options = {}) {
  const tierCfg = getDeviceTierConfig(options.tier);
  const maxChars = Number.isFinite(Number(options.maxChars)) ? Math.floor(Number(options.maxChars)) : tierCfg.maxCharsPerSource;
  const maxPages = Number.isFinite(Number(options.maxPages)) ? Math.floor(Number(options.maxPages)) : tierCfg.maxPages;
  const chunkChars = Number.isFinite(Number(options.chunkChars)) ? Math.floor(Number(options.chunkChars)) : tierCfg.chunkChars;
  const chunkOverlapChars = Number.isFinite(Number(options.chunkOverlapChars)) ? Math.floor(Number(options.chunkOverlapChars)) : tierCfg.chunkOverlapChars;
  const sourceId = String(options.sourceId || 'src_0');
  const sourceIndex = Number.isInteger(options.sourceIndex) ? Number(options.sourceIndex) : 0;
  const sourceTitle = String(options.sourceTitle || 'Source');
  const version = String(options.version || 'v1');
  const resume = options.resumeFromCheckpoint || null;
  const resumeOffset = resume && Number.isFinite(Number(resume.offsetChars)) && Number(resume.offsetChars) > 0
    ? Math.floor(Number(resume.offsetChars))
    : 0;

  const truncatedInfo = truncateWithMeta(rawText, maxChars, { chunkChars, warningKey: 'study_text_truncated' });
  const workingText = resumeOffset > 0 && resumeOffset < truncatedInfo.text.length
    ? truncatedInfo.text.slice(resumeOffset)
    : truncatedInfo.text;

  const allChunks = splitTextIntoChunks(workingText, {
    sourceId,
    sourceIndex,
    sourceTitle,
    version,
    chunkChars,
    chunkOverlapChars,
    computeNormalized: options.computeNormalized
  });

  // Offset coordinates back into full document when resuming from checkpoint
  if (resumeOffset > 0) {
    const basePage = Math.max(1, Number(resume?.page) || 1);
    const baseChunkIndex = Math.max(0, Number(resume?.chunkCount) || 0);
    for (const ch of allChunks) {
      ch.startOffset += resumeOffset;
      ch.endOffset += resumeOffset;
      ch.index += baseChunkIndex;
      ch.chunkId = `${sourceId}:c${ch.index}`;
      if (ch.pageEstimated) ch.page = Math.max(basePage, Math.floor(ch.startOffset / ESTIMATED_CHARS_PER_PAGE) + 1);
    }
  }

  /** @type {StudyChunk[]} */
  const keptChunks = [];
  /** @type {CheckpointMarker[]} */
  const checkpoints = [];
  let aborted = false;
  let bytesSoFar = resume ? Math.max(0, Number(resume.byteOffset) || 0) : 0;
  let nextByteMark = bytesSoFar + tierCfg.checkpointBytes;
  let lastPageMark = resume ? Math.max(0, Number(resume.page) || 0) : 0;
  let lastAudioMark = resume ? Math.max(0, Number(resume.timestampSec) || 0) : 0;
  let pageLimited = false;
  let omittedChunks = truncatedInfo.omittedChunks;

  for (let i = 0; i < allChunks.length; i++) {
    if (options.signal?.aborted) {
      aborted = true;
      omittedChunks += allChunks.length - i;
      break;
    }
    const ch = allChunks[i];
    if (ch.page > maxPages) {
      pageLimited = true;
      omittedChunks += allChunks.length - i;
      break;
    }
    keptChunks.push(ch);
    bytesSoFar += byteLengthUtf8(ch.text);
    const curSec = ch.timestampSec ?? 0;

    if (bytesSoFar >= nextByteMark) {
      checkpoints.push({
        index: checkpoints.length,
        kind: 'bytes',
        offsetChars: ch.endOffset,
        byteOffset: bytesSoFar,
        page: ch.page,
        timestampSec: curSec,
        chunkCount: keptChunks.length
      });
      nextByteMark = bytesSoFar + tierCfg.checkpointBytes;
    } else if (ch.page - lastPageMark >= tierCfg.checkpointPages) {
      checkpoints.push({
        index: checkpoints.length,
        kind: 'pages',
        offsetChars: ch.endOffset,
        byteOffset: bytesSoFar,
        page: ch.page,
        timestampSec: curSec,
        chunkCount: keptChunks.length
      });
      lastPageMark = ch.page;
    } else if (curSec > 0 && curSec - lastAudioMark >= tierCfg.checkpointAudioSec) {
      checkpoints.push({
        index: checkpoints.length,
        kind: 'audio',
        offsetChars: ch.endOffset,
        byteOffset: bytesSoFar,
        page: ch.page,
        timestampSec: curSec,
        chunkCount: keptChunks.length
      });
      lastAudioMark = curSec;
    }

    if (typeof options.onProgress === 'function') {
      options.onProgress({
        processedChunks: keptChunks.length,
        totalChunks: allChunks.length,
        offsetChars: ch.endOffset,
        page: ch.page
      });
    }
  }

  const lastChunk = keptChunks[keptChunks.length - 1];
  const keptChars = (pageLimited || aborted) && lastChunk
    ? Math.min(truncatedInfo.keptChars, lastChunk.endOffset)
    : truncatedInfo.keptChars;
  const maxSeenPage = lastChunk ? lastChunk.page : (resume ? Number(resume.page) || 0 : 0);
  const estTotalPages = Math.max(maxSeenPage, Math.ceil(truncatedInfo.originalChars / ESTIMATED_CHARS_PER_PAGE) || (rawText.trim() ? 1 : 0));
  const truncated = truncatedInfo.truncated || pageLimited || aborted;
  const warningKey = aborted
    ? 'study_ingestion_aborted'
    : (pageLimited ? 'study_page_limit_reached' : truncatedInfo.warningKey);

  if (lastChunk) {
    checkpoints.push({
      index: checkpoints.length,
      kind: 'final',
      offsetChars: lastChunk.endOffset,
      byteOffset: bytesSoFar,
      page: lastChunk.page,
      timestampSec: lastChunk.timestampSec ?? 0,
      chunkCount: keptChunks.length
    });
  }

  return {
    sourceId,
    version,
    tier: tierCfg.tier,
    text: (pageLimited || aborted) && lastChunk ? truncatedInfo.text.slice(0, lastChunk.endOffset) : truncatedInfo.text,
    chunks: keptChunks,
    checkpoints,
    coverage: {
      extractedPages: maxSeenPage,
      totalPages: estTotalPages,
      missingPages: Math.max(0, estTotalPages - maxSeenPage),
      pct: estTotalPages > 0 ? Math.min(100, Math.round((maxSeenPage / estTotalPages) * 100)) : 100
    },
    truncated,
    originalChars: truncatedInfo.originalChars,
    keptChars,
    omittedChunks,
    warningKey,
    resumedFrom: resume,
    aborted
  };
}

/**
 * Streams a Blob/File/ReadableStream/Uint8Array/string in bounded memory chunks with
 * 2 MiB checkpoints and explicit truncation metadata — never loads giant files into sync JSON.
 * @param {any} input
 * @param {{
 *   sourceId?: string,
 *   sourceTitle?: string,
 *   tier?: number,
 *   maxBytes?: number,
 *   maxChars?: number,
 *   signal?: AbortSignal | null,
 *   onCheckpoint?: (cp: CheckpointMarker) => void
 * }} [options]
 */
export async function ingestStreamInChunks(input, options = {}) {
  const tierCfg = getDeviceTierConfig(options.tier);
  const maxBytes = Number.isFinite(Number(options.maxBytes)) ? Math.floor(Number(options.maxBytes)) : tierCfg.maxBytes;
  const maxChars = Number.isFinite(Number(options.maxChars)) ? Math.floor(Number(options.maxChars)) : tierCfg.maxCharsPerSource;
  const decoder = typeof TextDecoder === 'function' ? new TextDecoder('utf-8', { fatal: false }) : null;

  if (typeof input === 'string') {
    const res = ingestTextInChunks(input, { ...options, tier: tierCfg.tier, maxChars });
    if (typeof options.onCheckpoint === 'function') res.checkpoints.forEach(options.onCheckpoint);
    return { ...res, totalBytes: byteLengthUtf8(input), keptBytes: byteLengthUtf8(res.text) };
  }

  /** @type {string[]} */
  const textParts = [];
  /** @type {CheckpointMarker[]} */
  const checkpoints = [];
  let totalBytes = 0;
  let keptBytes = 0;
  let keptChars = 0;
  let byteLimitHit = false;
  let aborted = false;
  let nextMark = tierCfg.checkpointBytes;

  /**
   * @param {Uint8Array} bytes
   */
  const pushBytes = (bytes) => {
    if (!bytes || !bytes.byteLength) return;
    totalBytes += bytes.byteLength;
    if (byteLimitHit) return;
    let slice = bytes;
    if (keptBytes + bytes.byteLength > maxBytes) {
      slice = bytes.subarray(0, Math.max(0, maxBytes - keptBytes));
      byteLimitHit = true;
    }
    if (slice.byteLength > 0) {
      keptBytes += slice.byteLength;
      const buf = /** @type {BufferGlobal} */ (globalThis).Buffer;
      const decoded = decoder
        ? decoder.decode(slice, { stream: !byteLimitHit })
        : (typeof buf === 'function'
          ? buf.from(slice.buffer, slice.byteOffset, slice.byteLength).toString('utf8')
          : '');
      textParts.push(decoded);
      keptChars += decoded.length;
      if (keptBytes >= nextMark) {
        const cp = /** @type {CheckpointMarker} */ ({
          index: checkpoints.length,
          kind: 'bytes',
          offsetChars: keptChars,
          byteOffset: keptBytes,
          page: Math.max(1, Math.floor(keptChars / ESTIMATED_CHARS_PER_PAGE) + 1),
          timestampSec: 0,
          chunkCount: 0
        });
        checkpoints.push(cp);
        if (typeof options.onCheckpoint === 'function') options.onCheckpoint(cp);
        nextMark = keptBytes + tierCfg.checkpointBytes;
      }
    }
  };

  if (input && typeof input.stream === 'function') {
    const reader = input.stream().getReader();
    try {
      while (true) {
        if (options.signal?.aborted) {
          aborted = true;
          try { await reader.cancel(); } catch { /* ignore */ }
          break;
        }
        const { done, value } = await reader.read();
        if (done) break;
        pushBytes(value instanceof Uint8Array ? value : new Uint8Array(value));
      }
    } finally {
      try { reader.releaseLock(); } catch { /* ignore */ }
    }
  } else if (input && typeof input.getReader === 'function') {
    const reader = input.getReader();
    try {
      while (true) {
        if (options.signal?.aborted) {
          aborted = true;
          try { await reader.cancel(); } catch { /* ignore */ }
          break;
        }
        const { done, value } = await reader.read();
        if (done) break;
        pushBytes(value instanceof Uint8Array ? value : new Uint8Array(value));
      }
    } finally {
      try { reader.releaseLock(); } catch { /* ignore */ }
    }
  } else if (input && typeof input.slice === 'function' && Number.isFinite(Number(input.size))) {
    const size = Math.max(0, Math.floor(Number(input.size)));
    for (let pos = 0; pos < size; pos += tierCfg.checkpointBytes) {
      if (options.signal?.aborted) {
        aborted = true;
        break;
      }
      const end = Math.min(size, pos + tierCfg.checkpointBytes);
      const buf = await input.slice(pos, end).arrayBuffer();
      pushBytes(new Uint8Array(buf));
    }
  } else if (input instanceof Uint8Array) {
    for (let pos = 0; pos < input.byteLength; pos += tierCfg.checkpointBytes) {
      if (options.signal?.aborted) {
        aborted = true;
        break;
      }
      pushBytes(input.subarray(pos, Math.min(input.byteLength, pos + tierCfg.checkpointBytes)));
    }
  } else if (input instanceof ArrayBuffer) {
    const view = new Uint8Array(input);
    for (let pos = 0; pos < view.byteLength; pos += tierCfg.checkpointBytes) {
      if (options.signal?.aborted) {
        aborted = true;
        break;
      }
      pushBytes(view.subarray(pos, Math.min(view.byteLength, pos + tierCfg.checkpointBytes)));
    }
  } else {
    throw new TypeError('Unsupported stream input');
  }

  if (decoder && !byteLimitHit) {
    const tail = decoder.decode();
    if (tail) textParts.push(tail);
  }

  const combined = textParts.join('');
  const result = ingestTextInChunks(combined, { ...options, tier: tierCfg.tier, maxChars });
  const mergedCheckpoints = checkpoints.length ? [...checkpoints, ...result.checkpoints.filter((c) => c.kind === 'final')] : result.checkpoints;
  const omittedExtra = byteLimitHit ? Math.max(1, Math.ceil((totalBytes - keptBytes) / Math.max(1, tierCfg.chunkChars))) : 0;

  return {
    ...result,
    checkpoints: mergedCheckpoints,
    totalBytes,
    keptBytes,
    truncated: result.truncated || byteLimitHit || aborted,
    omittedChunks: result.omittedChunks + omittedExtra,
    warningKey: aborted
      ? 'study_ingestion_aborted'
      : (byteLimitHit ? 'study_size_limit_reached' : result.warningKey),
    aborted: result.aborted || aborted
  };
}

/**
 * Produces a strictly sync-safe source descriptor: NEVER includes dataBase64 or raw binary blobs,
 * preserves local binary metadata references, and always includes explicit truncation metadata.
 * @param {any} source
 * @param {{ previewChars?: number, ingestion?: any }} [options]
 */
export function buildSyncSafeSourceDescriptor(source, options = {}) {
  const previewLimit = Number.isFinite(Number(options.previewChars)) && Number(options.previewChars) >= 0
    ? Math.floor(Number(options.previewChars))
    : MAX_PREVIEW_CHARS_DEFAULT;
  const id = String(source?.id || '').trim().slice(0, 80) || `src_${Date.now().toString(36)}`;
  const title = String(source?.title || source?.name || 'Source').replace(/\u0000/g, '').replace(/\s+/g, ' ').trim().slice(0, 140) || 'Source';
  const mimeType = String(source?.mimeType || 'text/plain').trim().toLowerCase().slice(0, 100);
  const capInfo = getFormatCapability(mimeType || title);
  const kind = (source?.kind === 'pdf' || source?.kind === 'image' || source?.kind === 'text')
    ? source.kind
    : (mimeType === 'application/pdf' ? 'pdf' : capInfo.family === 'image' ? 'image' : 'text');
  const sizeBytes = Number.isFinite(Number(source?.sizeBytes)) && Number(source.sizeBytes) >= 0
    ? Math.round(Number(source.sizeBytes))
    : 0;
  const rawPreview = typeof source?.text === 'string' && source.text.trim()
    ? source.text
    : (typeof source?.textPreview === 'string' ? source.textPreview : '');
  const previewMeta = truncateWithMeta(rawPreview, previewLimit, {
    trim: true,
    warningKey: 'study_preview_truncated'
  });

  const ing = options.ingestion || source || {};
  const priorOriginal = Number.isFinite(Number(ing.originalChars)) ? Math.max(0, Math.floor(Number(ing.originalChars))) : 0;
  const originalChars = Math.max(previewMeta.originalChars, priorOriginal);
  const truncated = Boolean(previewMeta.truncated || ing.truncated);
  const omittedChunks = Math.max(previewMeta.omittedChunks, Number.isFinite(Number(ing.omittedChunks)) ? Math.floor(Number(ing.omittedChunks)) : 0);
  const warningKey = ing.warningKey || previewMeta.warningKey || null;
  const hasBinaryLocal = Boolean(source?.hasBinaryLocal || source?.dataBase64 || source?.binaryRef || kind === 'pdf' || kind === 'image');
  const binaryRef = typeof source?.binaryRef === 'string' && source.binaryRef.trim()
    ? source.binaryRef.trim().slice(0, 160)
    : (hasBinaryLocal ? `local://${id}` : null);

  return {
    id,
    title,
    kind,
    mimeType,
    sizeBytes,
    textPreview: previewMeta.text,
    truncated,
    originalChars,
    keptChars: previewMeta.keptChars,
    previewTruncated: previewMeta.truncated,
    omittedChunks,
    warningKey,
    hasBinaryLocal,
    binaryRef,
    capabilityMode: capInfo.mode
  };
}

/**
 * Finds the verbatim raw quote inside a chunk matching the query tokens,
 * mapping normalized offsets back to the exact original UTF-16 slice.
 * @param {StudyChunk} chunk
 * @param {Set<string>} queryTerms
 * @param {number} [maxQuoteChars=260]
 * @returns {{ quote: string, quoteStart: number, quoteEnd: number }}
 */
function extractBestVerbatimQuote(chunk, queryTerms, maxQuoteChars = 260) {
  const raw = String(chunk.text || '');
  if (!raw) return { quote: '', quoteStart: 0, quoteEnd: 0 };
  const { normalized, rawStarts, rawEnds } = normalizeWithOffsets(raw);

  let hitNormPos = -1;
  let hitNormEnd = -1;
  for (const term of queryTerms) {
    if (!term) continue;
    let from = 0;
    while (from < normalized.length) {
      const idx = normalized.indexOf(term, from);
      if (idx < 0) break;
      const beforeOk = idx === 0 || !/[\p{L}\p{N}]/u.test(normalized[idx - 1]);
      const afterIdx = idx + term.length;
      const afterOk = afterIdx >= normalized.length || !/[\p{L}\p{N}]/u.test(normalized[afterIdx]);
      if (beforeOk && afterOk) {
        hitNormPos = idx;
        hitNormEnd = afterIdx;
        break;
      }
      if (hitNormPos < 0) {
        hitNormPos = idx;
        hitNormEnd = afterIdx;
      }
      from = idx + 1;
    }
    if (hitNormPos >= 0) break;
  }

  if (hitNormPos < 0 || !rawStarts.length) {
    const end = Math.min(raw.length, maxQuoteChars);
    return { quote: raw.slice(0, end), quoteStart: 0, quoteEnd: end };
  }

  const rawHitStart = rawStarts[Math.min(hitNormPos, rawStarts.length - 1)] ?? 0;
  const rawHitEnd = rawEnds[Math.min(Math.max(0, hitNormEnd - 1), rawEnds.length - 1)] ?? raw.length;
  const halfPad = Math.max(40, Math.floor((maxQuoteChars - (rawHitEnd - rawHitStart)) / 2));
  let qStart = Math.max(0, rawHitStart - halfPad);
  let qEnd = Math.min(raw.length, rawHitEnd + halfPad);

  if (qStart > 0) {
    const sp = raw.lastIndexOf(' ', qStart + 20);
    if (sp >= 0 && sp <= rawHitStart) qStart = sp + 1;
  }
  if (qEnd < raw.length) {
    const sp = raw.indexOf(' ', qEnd - 20);
    if (sp >= rawHitEnd) qEnd = sp;
  }
  // Never split surrogate pairs
  if (qStart > 0) {
    const cc = raw.charCodeAt(qStart);
    if (cc >= 0xdc00 && cc <= 0xdfff) qStart += 1;
  }
  if (qEnd > qStart) {
    const cc = raw.charCodeAt(qEnd - 1);
    if (cc >= 0xd800 && cc <= 0xdbff) qEnd -= 1;
  }

  return { quote: raw.slice(qStart, qEnd), quoteStart: qStart, quoteEnd: qEnd };
}

/**
 * Builds an offline BM25 index over chunked Arabic & English study sources.
 * Deleted sources are excluded immediately so deletion yields zero retrievable hits.
 * @param {any[]} sources
 * @param {{ tier?: number, chunkChars?: number, chunkOverlapChars?: number, owner?: string, notebook?: string, session?: string }} [options]
 */
export function buildLocalBm25Index(sources, options = {}) {
  const list = Array.isArray(sources) ? sources : [];
  /** @type {Array<{ chunk: StudyChunk, tf: Map<string, number>, len: number, owner: string | null, notebook: string | null, session: string | null, sectionNorm: string, titleNorm: string }>} */
  const docs = [];
  /** @type {Map<string, number>} */
  const df = new Map();
  let totalLen = 0;

  for (let sIdx = 0; sIdx < list.length; sIdx++) {
    /** @type {Record<string, unknown> & { chunks?: StudyChunk[] }} */
    const src = list[sIdx];
    if (!src || typeof src !== 'object' || src.deleted === true) continue;

    const owner = typeof src.owner === 'string' ? src.owner : (options.owner || null);
    const notebook = typeof src.notebook === 'string' ? src.notebook : (options.notebook || null);
    const session = typeof src.session === 'string' ? src.session : (options.session || null);
    const sourceId = String(src.id || `src_${sIdx}`);
    const sourceTitle = String(src.title || src.name || `Source ${sIdx + 1}`);
    const version = String(src.version || 'v1');
    const sourceText = String(src.text || src.textPreview || '');

    /** @type {StudyChunk[]} */
    let chunks;
    if (Array.isArray(src.chunks) && src.chunks.length) {
      chunks = src.chunks.map((c, ci) => ({
        chunkId: String(c.chunkId || `${sourceId}:c${ci}`),
        sourceId,
        sourceIndex: sIdx,
        sourceTitle,
        version: String(c.version || version),
        index: Number.isInteger(c.index) ? c.index : ci,
        text: String(c.text || ''),
        normalizedText: (typeof c.normalizedText === 'string' && c.normalizedText) ? c.normalizedText : normalizeSearchText(c.text || ''),
        startOffset: Number.isFinite(Number(c.startOffset)) ? Number(c.startOffset) : 0,
        endOffset: Number.isFinite(Number(c.endOffset)) ? Number(c.endOffset) : String(c.text || '').length,
        page: Number.isInteger(c.page) && c.page > 0 ? c.page : 1,
        pageEstimated: Boolean(c.pageEstimated),
        section: String(c.section || ''),
        timestamp: typeof c.timestamp === 'string' ? c.timestamp : null,
        timestampSec: Number.isFinite(Number(c.timestampSec)) ? Number(c.timestampSec) : null
      })).filter((c) => c.text.trim());
    } else if (sourceText.trim()) {
      chunks = splitTextIntoChunks(sourceText, {
        sourceId,
        sourceIndex: sIdx,
        sourceTitle,
        version,
        chunkChars: options.chunkChars,
        chunkOverlapChars: options.chunkOverlapChars
      });
    } else {
      chunks = [];
    }

    const titleNorm = normalizeSearchText(sourceTitle);
    for (const chunk of chunks) {
      const tokens = tokenizeSearchText(`${chunk.section} ${chunk.text}`);
      /** @type {Map<string, number>} */
      const tf = new Map();
      for (const tok of tokens) {
        tf.set(tok, (tf.get(tok) || 0) + 1);
      }
      for (const term of tf.keys()) {
        df.set(term, (df.get(term) || 0) + 1);
      }
      totalLen += tokens.length;
      docs.push({
        chunk,
        tf,
        len: tokens.length,
        owner,
        notebook,
        session,
        sectionNorm: normalizeSearchText(chunk.section),
        titleNorm
      });
    }
  }

  const totalDocs = docs.length;
  const avgDocLen = totalDocs > 0 ? totalLen / totalDocs : 1;

  return {
    totalDocs,
    avgDocLen,
    df,
    docs,
    /**
     * Removes a source from the index in-place (zero stale hits after deletion).
     * @param {string} sourceId
     */
    removeSource(sourceId) {
      const target = String(sourceId || '');
      const remaining = docs.filter((d) => d.chunk.sourceId !== target);
      if (remaining.length === docs.length) return false;
      docs.length = 0;
      df.clear();
      let newTotalLen = 0;
      for (const d of remaining) {
        docs.push(d);
        newTotalLen += d.len;
        for (const term of d.tf.keys()) df.set(term, (df.get(term) || 0) + 1);
      }
      this.totalDocs = docs.length;
      this.avgDocLen = docs.length > 0 ? newTotalLen / docs.length : 1;
      return true;
    }
  };
}

/**
 * Offline BM25 search with heading/page/timestamp pointers and scope enforcement BEFORE scoring.
 * Accepts a raw sources array, a notebook `{ sources }`, or a pre-built index from `buildLocalBm25Index`.
 * @param {string} query
 * @param {any} sourcesOrNotebookOrIndex
 * @param {{
 *   topK?: number,
 *   k1?: number,
 *   b?: number,
 *   owner?: string,
 *   notebook?: string,
 *   session?: string,
 *   sourceIds?: string[],
 *   version?: string,
 *   diversityBySection?: boolean,
 *   maxQuoteChars?: number
 * }} [options]
 */
export function searchNotebookLocal(query, sourcesOrNotebookOrIndex, options = {}) {
  const qNorm = normalizeSearchText(query);
  const qTokens = tokenizeSearchText(query);
  if (!qTokens.length) return [];

  /** @type {ReturnType<typeof buildLocalBm25Index>} */
  const index = sourcesOrNotebookOrIndex && Array.isArray(sourcesOrNotebookOrIndex.docs) && sourcesOrNotebookOrIndex.df instanceof Map
    ? sourcesOrNotebookOrIndex
    : buildLocalBm25Index(
      Array.isArray(sourcesOrNotebookOrIndex)
        ? sourcesOrNotebookOrIndex
        : (Array.isArray(sourcesOrNotebookOrIndex?.sources) ? sourcesOrNotebookOrIndex.sources : []),
      options
    );

  // Scope filter BEFORE scoring (07-Study.md step 4)
  const allowedIds = Array.isArray(options.sourceIds) ? new Set(options.sourceIds.map(String)) : null;
  const scopedDocs = index.docs.filter((d) => {
    if (options.owner && d.owner !== options.owner) return false;
    if (options.notebook && d.notebook !== options.notebook) return false;
    if (options.session && d.session !== options.session) return false;
    if (options.version && d.chunk.version !== options.version) return false;
    if (allowedIds && !allowedIds.has(d.chunk.sourceId)) return false;
    return true;
  });
  if (!scopedDocs.length) return [];

  const N = scopedDocs.length;
  const avgLen = scopedDocs.reduce((sum, d) => sum + d.len, 0) / N || 1;
  /** @type {Map<string, number>} */
  const scopedDf = new Map();
  const uniqueQ = new Set(qTokens);
  for (const d of scopedDocs) {
    for (const term of uniqueQ) {
      if (d.tf.has(term)) scopedDf.set(term, (scopedDf.get(term) || 0) + 1);
    }
  }

  const k1 = Number.isFinite(Number(options.k1)) ? Number(options.k1) : 1.5;
  const b = Number.isFinite(Number(options.b)) ? Number(options.b) : 0.75;
  const topK = Math.max(1, Math.min(50, Math.floor(Number(options.topK) || 5)));
  const maxQuoteChars = Math.max(80, Math.floor(Number(options.maxQuoteChars) || 260));
  const wantDiversity = options.diversityBySection !== false;

  /** @type {Array<{ doc: typeof scopedDocs[number], bm25Score: number, score: number }>} */
  const scored = [];
  for (const d of scopedDocs) {
    let bm25 = 0;
    for (const term of uniqueQ) {
      const f = d.tf.get(term) || 0;
      if (!f) continue;
      const docFreq = scopedDf.get(term) || 0;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      const denom = f + k1 * (1 - b + b * (d.len / avgLen));
      bm25 += idf * ((f * (k1 + 1)) / denom);
    }
    if (bm25 <= 0) continue;

    let boost = 0;
    if (qNorm.length >= 4 && d.chunk.normalizedText.includes(qNorm)) boost += 1.5;
    if (d.sectionNorm && qTokens.some((t) => d.sectionNorm.includes(t))) boost += 0.35;
    if (d.titleNorm && qTokens.some((t) => d.titleNorm.includes(t))) boost += 0.15;

    scored.push({ doc: d, bm25Score: bm25, score: bm25 + boost });
  }

  scored.sort((a, bItem) => bItem.score - a.score || a.doc.chunk.sourceIndex - bItem.doc.chunk.sourceIndex || a.doc.chunk.index - bItem.doc.chunk.index);

  // Light section diversity pass before filling remaining slots
  const picked = [];
  if (wantDiversity) {
    const seenSections = new Set();
    const deferred = [];
    for (const item of scored) {
      const secKey = `${item.doc.chunk.sourceId}::${item.doc.chunk.section || `p${item.doc.chunk.page}`}`;
      if (!seenSections.has(secKey) && picked.length < topK) {
        seenSections.add(secKey);
        picked.push(item);
      } else {
        deferred.push(item);
      }
    }
    for (const item of deferred) {
      if (picked.length >= topK) break;
      picked.push(item);
    }
  } else {
    picked.push(...scored.slice(0, topK));
  }

  return picked.map((item) => {
    const c = item.doc.chunk;
    const quoteInfo = extractBestVerbatimQuote(c, uniqueQ, maxQuoteChars);
    return {
      score: Number(item.score.toFixed(6)),
      bm25Score: Number(item.bm25Score.toFixed(6)),
      sourceId: c.sourceId,
      sourceIndex: c.sourceIndex,
      sourceTitle: c.sourceTitle,
      version: c.version,
      chunkId: c.chunkId,
      page: c.page,
      pageEstimated: c.pageEstimated,
      section: c.section,
      timestamp: c.timestamp,
      timestampSec: c.timestampSec,
      quote: quoteInfo.quote,
      quoteStart: quoteInfo.quoteStart,
      quoteEnd: quoteInfo.quoteEnd,
      citation: `[${c.sourceIndex + 1}]`,
      text: c.text
    };
  });
}

/**
 * Converts Arabic-Indic digits inside citation tokens to ASCII digits.
 * @param {string} s
 * @returns {string}
 */
function asciiDigits(s) {
  return String(s || '')
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 0x06f0));
}

const CITATION_BRACKET_RE = /\[\s*([0-9\u0660-\u0669]+(?:\s*(?:[-–—]|,|،|;)\s*[0-9\u0660-\u0669]+)*)\s*\]/g;

/**
 * Parses a citation expression body like `"1, 2"` or `"1-3"` into valid/invalid integer entries.
 * Guards against absurd ranges (e.g. `[1-99999999]`) without large allocations.
 * @param {string} expr
 * @param {Set<number>} validSlotSet
 * @returns {{ valid: number[], invalid: string[] }}
 */
function parseCitationExpr(expr, validSlotSet) {
  /** @type {number[]} */
  const valid = [];
  /** @type {string[]} */
  const invalid = [];
  const normalized = asciiDigits(expr);
  const parts = normalized.split(/[,،;]/).map((p) => p.trim()).filter(Boolean);

  for (const part of parts) {
    const range = part.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || end - start > 50) {
        invalid.push(`[${start}-${end}]`);
        continue;
      }
      for (let n = start; n <= end; n++) {
        if (validSlotSet.has(n)) valid.push(n);
        else invalid.push(`[${n}]`);
      }
    } else if (/^\d+$/.test(part)) {
      const n = Number(part);
      if (Number.isSafeInteger(n) && validSlotSet.has(n)) valid.push(n);
      else invalid.push(`[${part}]`);
    }
  }

  return { valid, invalid };
}

/**
 * Strict citation range validator (X10).
 * Validates every `[N]`, `[N, M]`, and `[N-M]` citation against active `1..sources.length`,
 * strips invalid citations from the answer text, and returns `{ text, validCitations, invalidCitations, grounded }`.
 * Rejects fabricated citations 100% of the time.
 * @param {string} answer
 * @param {any[]} sources
 * @param {{ citations?: string[], strictReject?: boolean, lang?: 'ar' | 'en' }} [options]
 * @returns {CitationValidationResult}
 */
export function validateGroundedCitations(answer, sources, options = {}) {
  const sourceList = Array.isArray(sources) ? sources : [];
  /** @type {Set<number>} */
  const validSlotSet = new Set();
  for (let i = 0; i < sourceList.length; i++) {
    const s = sourceList[i];
    if (s && typeof s === 'object' && s.deleted !== true) {
      validSlotSet.add(i + 1);
    } else if (s && typeof s !== 'object') {
      validSlotSet.add(i + 1);
    }
  }

  /** @type {Set<number>} */
  const validNums = new Set();
  /** @type {Set<string>} */
  const invalidSet = new Set();

  const rawText = String(answer ?? '');
  const stripped = rawText.replace(CITATION_BRACKET_RE, (_full, expr) => {
    const parsed = parseCitationExpr(expr, validSlotSet);
    for (const v of parsed.valid) validNums.add(v);
    for (const inv of parsed.invalid) invalidSet.add(inv);
    if (!parsed.valid.length) return '';
    return `[${Array.from(new Set(parsed.valid)).join(', ')}]`;
  });

  // Also check explicit citations array if supplied alongside the answer text
  if (Array.isArray(options.citations)) {
    for (const c of options.citations) {
      const s = String(c ?? '').trim();
      if (!s) continue;
      let matched = false;
      s.replace(CITATION_BRACKET_RE, (_f, expr) => {
        matched = true;
        const parsed = parseCitationExpr(expr, validSlotSet);
        for (const v of parsed.valid) validNums.add(v);
        for (const inv of parsed.invalid) invalidSet.add(inv);
        return '';
      });
      if (!matched && /^\[?\d/.test(s)) {
        const bare = s.replace(/^\[|\]$/g, '');
        const parsed = parseCitationExpr(bare, validSlotSet);
        for (const v of parsed.valid) validNums.add(v);
        for (const inv of parsed.invalid) invalidSet.add(inv);
      }
    }
  }

  const validCitations = Array.from(validNums).sort((a, b) => a - b).map((n) => `[${n}]`);
  const invalidCitations = Array.from(invalidSet);
  const grounded = validSlotSet.size > 0 && validCitations.length > 0 && invalidCitations.length === 0;

  // Clean spacing left behind by stripped citations without collapsing newlines
  const cleanedText = stripped
    .replace(/[ \t]+([.,;:!?،؛؟])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .trim();

  if (options.strictReject && invalidCitations.length > 0) {
    const isAr = options.lang !== 'en';
    return {
      text: isAr
        ? 'المصادر المختارة ما فيهاش إجابة كافية بإحالة صحيحة.'
        : 'The selected sources do not contain enough evidence with valid citations.',
      validCitations,
      invalidCitations,
      grounded: false
    };
  }

  return {
    text: cleanedText,
    validCitations,
    invalidCitations,
    grounded
  };
}

/**
 * Verifies exact chunk/offset/scope grounding for a single structured claim reference.
 * Aligned with BloomDay's reference-model excerpt contract.
 * @param {any} ref
 * @param {any[]} providedChunks
 * @param {{ owner: string, notebook: string, session: string, version: string }} scope
 * @returns {boolean}
 */
export function excerptMatchesSource(ref, providedChunks, scope) {
  const nonEmpty = (/** @type {any} */ s) => typeof s === 'string' && s.trim().length > 0;
  const sameScope = (/** @type {any} */ r, /** @type {any} */ sc) => Boolean(
    r && sc
    && ['owner', 'notebook', 'session', 'version'].every((k) => nonEmpty(sc[k]) && r[k] === sc[k])
    && r.deleted === false
  );
  if (!sameScope(ref, scope) || !nonEmpty(ref.chunk) || !nonEmpty(ref.source) || !nonEmpty(ref.quote)) return false;
  if (!Array.isArray(providedChunks)) return false;
  const matches = providedChunks.filter((x) => sameScope(x, scope) && x.source === ref.source && x.chunk === ref.chunk);
  if (matches.length !== 1) return false;
  const d = matches[0];
  return Number.isSafeInteger(d.page) && d.page > 0 && d.page === ref.page
    && nonEmpty(d.text)
    && Number.isSafeInteger(ref.start) && Number.isSafeInteger(ref.end)
    && ref.start >= 0 && ref.start < ref.end && ref.end <= d.text.length
    && d.text.slice(ref.start, ref.end) === ref.quote;
}

/**
 * Validates YYYY-MM-DD against the real UTC Gregorian calendar (rejects 2025-02-30 etc.).
 * @param {string} dateStr
 * @returns {string | null}
 */
function parseStrictUtcDate(dateStr) {
  const m = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== mo || dt.getUTCDate() !== d) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/**
 * Adds integer days in UTC to a validated YYYY-MM-DD date.
 * @param {string} dateStr
 * @param {number} days
 * @returns {string}
 */
function addUtcDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + Math.round(days)));
  return dt.toISOString().slice(0, 10);
}

/**
 * Normalizes SM-2 rating (0..5 or 'again'|'hard'|'good'|'easy' or Arabic equivalents).
 * @param {number | string} quality
 * @returns {number}
 */
function normalizeSm2Quality(quality) {
  if (typeof quality === 'string') {
    const k = quality.trim().toLowerCase();
    if (k === 'again' || k === 'forgot' || k === 'نسيت') return 1;
    if (k === 'hard' || k === 'صعب') return 3;
    if (k === 'good' || k === 'جيد') return 4;
    if (k === 'easy' || k === 'سهل') return 5;
    const asNum = Number(k);
    if (Number.isFinite(asNum)) return Math.max(0, Math.min(5, Math.round(asNum)));
    return 0;
  }
  const n = Number(quality);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(5, Math.round(n)));
}

/**
 * SM-2 / Anki-style spaced-repetition scheduler.
 * Does not mutate input card; enforces easeFactor >= 1.3 and strict UTC calendar math.
 * @param {any} card
 * @param {number | string} quality
 * @param {string} [todayStr]
 * @returns {FlashcardReviewResult}
 */
export function scheduleCardReview(card, quality, todayStr) {
  const baseCard = card && typeof card === 'object' ? { ...card } : {};
  const q = normalizeSm2Quality(quality);
  const today = parseStrictUtcDate(todayStr || '') || new Date().toISOString().slice(0, 10);

  let repetitions = Number.isInteger(baseCard.repetitions) && baseCard.repetitions >= 0 ? baseCard.repetitions : 0;
  let intervalDays = Number.isFinite(baseCard.intervalDays) && baseCard.intervalDays >= 0 ? Math.round(baseCard.intervalDays) : 0;
  let easeFactor = Number.isFinite(baseCard.easeFactor) && baseCard.easeFactor >= 1.3 ? baseCard.easeFactor : 2.5;
  let lapses = Number.isInteger(baseCard.lapses) && baseCard.lapses >= 0 ? baseCard.lapses : 0;

  /** @type {'relearning' | 'review'} */
  let state = 'review';
  if (q < 3) {
    repetitions = 0;
    intervalDays = 1;
    lapses += 1;
    state = 'relearning';
  } else {
    if (repetitions === 0) intervalDays = 1;
    else if (repetitions === 1) intervalDays = 6;
    else intervalDays = Math.max(1, Math.round(intervalDays * easeFactor));
    repetitions += 1;
    state = 'review';
  }

  // Classic SM-2 ease factor update clamped to [1.3, ∞)
  const delta = 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02);
  easeFactor = Math.max(1.3, Number((easeFactor + delta).toFixed(4)));
  const dueDate = addUtcDays(today, intervalDays);

  return {
    ...baseCard,
    repetitions,
    intervalDays,
    easeFactor,
    lapses,
    lastQuality: q,
    lastReviewed: today,
    dueDate,
    state
  };
}

/**
 * Builds an opt-in habit proposal for daily spaced-repetition review.
 * Strictly requires explicit user consent — never auto-applies or mutates habits.
 * @param {any} notebook
 * @param {number} [dailyMins=15]
 */
export function buildStudyHabitProposal(notebook, dailyMins = 15) {
  const nb = notebook && typeof notebook === 'object' ? notebook : {};
  const nbId = String(nb.id || '').trim().slice(0, 80);
  const title = String(nb.title || 'Study Notebook').replace(/\u0000/g, '').trim().slice(0, 100) || 'Study Notebook';
  const rawMins = Number(dailyMins);
  const mins = Number.isFinite(rawMins) ? Math.max(5, Math.min(180, Math.round(rawMins))) : 15;
  const dueCardCount = Array.isArray(nb.analysis?.flashcards) ? nb.analysis.flashcards.length : 0;

  return {
    id: `habit_prop_${nbId || 'study'}`,
    kind: 'study_review',
    notebookId: nbId || null,
    title,
    dailyMins: mins,
    dueCardCount,
    requiresConsent: true,
    consentGranted: false,
    autoApply: false,
    applied: false,
    revocable: true,
    labelAr: `مراجعة بطاقات «${title}» (${mins} دقيقة يوميًا — بموافقتكِ فقط)`,
    labelEn: `Review "${title}" flashcards (${mins} min/day — opt-in only)`
  };
}
