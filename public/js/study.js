// BloomDay v5.0 Study Studio helpers:
// Pure-JS DOCX ZIP extractor, file source preparation, binary stripping for cloud sync,
// notebook sanitization, Google NotebookLM Markdown export & XSS-safe mind-map renderer.
// Zero external dependencies. 100% pure ESM & Node.js-safe (all browser globals guarded).

export const MAX_STUDY_BYTES = 6 * 1024 * 1024;
export const MAX_STUDY_SOURCES = 6;
export const MAX_TEXT_CHARS_PER_SOURCE = 12000;
export const ALLOWED_STUDY_MIMES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
];

const MAX_NOTEBOOKS = 12;
const MAX_PREVIEW_CHARS = 320;
const MAX_ZIP_ENTRIES = 512;
const MAX_UNCOMPRESSED_XML_BYTES = 20 * 1024 * 1024;
export const VALID_STUDY_DOMAINS = [
  'stem', 'medicine', 'cs_tech', 'languages', 'humanities',
  'business', 'law', 'islamic_studies', 'arts', 'general'
];
export const VALID_STUDY_DIFFICULTIES = ['beginner', 'intermediate', 'advanced'];
const DOMAIN_SET = new Set(VALID_STUDY_DOMAINS);
const DIFFICULTY_SET = new Set(VALID_STUDY_DIFFICULTIES);
const ALLOWED_MIME_SET = new Set(ALLOWED_STUDY_MIMES);
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const TEXT_MIMES = new Set(['text/plain', 'text/markdown', 'text/csv', 'application/json', DOCX_MIME]);
const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const EXT_TO_MIME = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  txt: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  docx: DOCX_MIME
};

const SIG_LOCAL_HEADER = 0x04034b50;
const SIG_CENTRAL_DIR = 0x02014b50;
const SIG_EOCD = 0x06054b50;

const MINDMAP_TINTS = [
  'rgba(241,182,168,.38)',
  'rgba(216,193,232,.42)',
  'rgba(184,196,154,.38)',
  'rgba(232,163,176,.32)',
  'rgba(186,214,235,.40)',
  'rgba(230,183,122,.34)'
];

const textDecoder = typeof TextDecoder === 'function' ? new TextDecoder('utf-8', { fatal: false }) : null;

function shortId() {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanText(value, maxLen = 400) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).replace(/\u0000/g, '').trim().slice(0, maxLen);
}

function cleanOneLine(value, maxLen = 200) {
  return cleanText(value, maxLen * 2).replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function decodeUtf8(bytes) {
  if (textDecoder) return textDecoder.decode(bytes);
  if (typeof globalThis.Buffer === 'function') {
    return globalThis.Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('utf8');
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
  return out;
}

function bytesToBase64(bytes) {
  if (typeof globalThis.Buffer === 'function') {
    return globalThis.Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  if (typeof globalThis.btoa === 'function') {
    const CHUNK = 0x8000;
    const parts = [];
    for (let i = 0; i < bytes.length; i += CHUNK) {
      parts.push(String.fromCharCode(...bytes.subarray(i, Math.min(i + CHUNK, bytes.length))));
    }
    return globalThis.btoa(parts.join(''));
  }
  throw new Error('Base64 encoder unavailable');
}

function normalizeBase64(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const stripped = s.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  if (!stripped || !/^[A-Za-z0-9+/=_-]+$/.test(stripped)) return '';
  return stripped;
}

function estimateBase64Bytes(b64) {
  if (!b64) return 0;
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - pad);
}

function toUint8Array(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  return null;
}

function readU16(view, offset) {
  return view.getUint16(offset, true);
}

function readU32(view, offset) {
  return view.getUint32(offset, true);
}

function isTargetDocxXml(entryName) {
  const norm = String(entryName || '').replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
  return norm === 'word/document.xml';
}

function findEntryViaLocalHeaders(bytes, view) {
  let pos = 0;
  let entries = 0;
  while (pos + 30 <= bytes.length) {
    if (readU32(view, pos) !== SIG_LOCAL_HEADER) return null;
    entries++;
    if (entries > MAX_ZIP_ENTRIES) {
      throw new Error('DOCX archive exceeds safe entry limit');
    }
    const flags = readU16(view, pos + 6);
    const method = readU16(view, pos + 8);
    const compSize = readU32(view, pos + 18);
    const uncompSize = readU32(view, pos + 22);
    const nameLen = readU16(view, pos + 26);
    const extraLen = readU16(view, pos + 28);
    const nameStart = pos + 30;
    const dataStart = nameStart + nameLen + extraLen;
    if (dataStart > bytes.length) return null;

    const name = decodeUtf8(bytes.subarray(nameStart, nameStart + nameLen));
    const hasDataDescriptor = (flags & 0x08) !== 0;

    if (isTargetDocxXml(name) && (!hasDataDescriptor || compSize > 0)) {
      if (uncompSize > MAX_UNCOMPRESSED_XML_BYTES) {
        throw new Error('DOCX XML exceeds safe size limit');
      }
      if (dataStart + compSize > bytes.length) return null;
      return {
        method,
        uncompSize,
        compressed: bytes.subarray(dataStart, dataStart + compSize)
      };
    }

    if (hasDataDescriptor && compSize === 0) {
      // Cannot skip reliably without central directory sizes
      return null;
    }
    const nextPos = dataStart + compSize;
    if (nextPos <= pos || nextPos > bytes.length) return null;
    pos = nextPos;
  }
  return null;
}

function findEocdOffset(bytes, view) {
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (readU32(view, i) === SIG_EOCD) return i;
  }
  return -1;
}

function readLocalEntryData(bytes, view, localOffset, compSize, method, uncompSize) {
  if (localOffset < 0 || localOffset + 30 > bytes.length) return null;
  if (readU32(view, localOffset) !== SIG_LOCAL_HEADER) return null;
  const lNameLen = readU16(view, localOffset + 26);
  const lExtraLen = readU16(view, localOffset + 28);
  const dataStart = localOffset + 30 + lNameLen + lExtraLen;
  if (dataStart + compSize > bytes.length) return null;
  return {
    method,
    uncompSize,
    compressed: bytes.subarray(dataStart, dataStart + compSize)
  };
}

function findEntryViaCentralDirectory(bytes, view) {
  let pos = -1;
  let end = bytes.length;
  const eocd = findEocdOffset(bytes, view);
  if (eocd >= 0 && eocd + 22 <= bytes.length) {
    const cdSize = readU32(view, eocd + 12);
    const cdOffset = readU32(view, eocd + 16);
    if (cdOffset + cdSize <= bytes.length && cdOffset < bytes.length) {
      pos = cdOffset;
      end = Math.min(bytes.length, cdOffset + cdSize);
    }
  }
  if (pos < 0) {
    // Fallback linear scan for central directory signature if EOCD is absent
    for (let i = 0; i + 46 <= bytes.length; i++) {
      if (readU32(view, i) === SIG_CENTRAL_DIR) {
        pos = i;
        break;
      }
    }
  }
  if (pos < 0) return null;

  let entries = 0;
  while (pos + 46 <= end && readU32(view, pos) === SIG_CENTRAL_DIR) {
    entries++;
    if (entries > MAX_ZIP_ENTRIES) {
      throw new Error('DOCX archive exceeds safe entry limit');
    }
    const method = readU16(view, pos + 10);
    const compSize = readU32(view, pos + 20);
    const uncompSize = readU32(view, pos + 24);
    const nameLen = readU16(view, pos + 28);
    const extraLen = readU16(view, pos + 30);
    const commentLen = readU16(view, pos + 32);
    const localOffset = readU32(view, pos + 42);
    const nameStart = pos + 46;
    const nextPos = nameStart + nameLen + extraLen + commentLen;
    if (nameStart + nameLen > bytes.length || nextPos <= pos) break;

    const name = decodeUtf8(bytes.subarray(nameStart, nameStart + nameLen));
    if (isTargetDocxXml(name)) {
      if (uncompSize > MAX_UNCOMPRESSED_XML_BYTES) {
        throw new Error('DOCX XML exceeds safe size limit');
      }
      return readLocalEntryData(bytes, view, localOffset, compSize, method, uncompSize);
    }
    pos = nextPos;
  }
  return null;
}

async function inflateRawBytes(compressed) {
  if (typeof globalThis.DecompressionStream === 'function') {
    let cancelled = false;
    try {
      const ds = new globalThis.DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      const reader = ds.readable.getReader();

      const writeTask = writer.write(compressed).then(() => writer.close());
      const readTask = (async () => {
        const chunks = [];
        let total = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength) {
            total += value.byteLength;
            if (total > MAX_UNCOMPRESSED_XML_BYTES) {
              cancelled = true;
              try { await reader.cancel(); } catch { /* ignore */ }
              try { await writer.abort(new Error('DOCX XML exceeds safe size limit')); } catch { /* ignore */ }
              throw new Error('DOCX XML exceeds safe size limit');
            }
            chunks.push(value);
          }
        }
        const out = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
          out.set(chunk, offset);
          offset += chunk.byteLength;
        }
        return out;
      })();

      const [readRes] = await Promise.allSettled([readTask, writeTask]);
      if (readRes.status === 'fulfilled') return readRes.value;
      if (cancelled) throw readRes.reason;
      throw readRes.reason;
    } catch (err) {
      if (err && /safe size limit/i.test(String(err.message))) throw err;
      // Fall through to Node zlib fallback if runtime lacks deflate-raw support
    }
  }

  if (typeof process !== 'undefined' && process?.versions?.node) {
    const nodeZlib = 'node:zlib';
    const zlib = await import(/* @vite-ignore */ nodeZlib);
    if (typeof zlib.inflateRawSync === 'function') {
      const buf = zlib.inflateRawSync(compressed, { maxOutputLength: MAX_UNCOMPRESSED_XML_BYTES });
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    }
  }

  throw new Error('DOCX deflate-raw decompression is unavailable in this environment');
}

function decodeXmlEntities(str) {
  return String(str || '').replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|quot|apos|amp);/g, (full, ent) => {
    if (ent === 'lt') return '<';
    if (ent === 'gt') return '>';
    if (ent === 'quot') return '"';
    if (ent === 'apos') return "'";
    if (ent === 'amp') return '&';
    if (ent.startsWith('#x')) {
      const cp = parseInt(ent.slice(2), 16);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    }
    if (ent.startsWith('#')) {
      const cp = parseInt(ent.slice(1), 10);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    }
    return full;
  });
}

function xmlToPlainText(xml) {
  const withBreaks = String(xml || '')
    .replace(/<w:tab\b[^>]*\/>/gi, '\t')
    .replace(/<w:(?:br|cr)\b[^>]*\/>/gi, '\n')
    .replace(/<\/w:tc\s*>/gi, ' | ')
    .replace(/<\/w:(?:p|tr)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  return decodeXmlEntities(withBreaks)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\|/g, ' |')
    .replace(/\|\s*\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractDocxXmlText(arrayBuffer) {
  const bytes = toUint8Array(arrayBuffer);
  if (!bytes || bytes.length < 30) {
    throw new Error('Invalid or empty DOCX archive');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Scan local file headers first, then fall back to central directory
  let entry = findEntryViaLocalHeaders(bytes, view);
  if (!entry) {
    entry = findEntryViaCentralDirectory(bytes, view);
  }
  if (!entry) {
    throw new Error('Could not find word/document.xml inside DOCX archive');
  }
  if (entry.uncompSize > MAX_UNCOMPRESSED_XML_BYTES) {
    throw new Error('DOCX XML exceeds safe size limit');
  }

  let xmlBytes = null;
  if (entry.method === 0) {
    if (entry.compressed.byteLength > MAX_UNCOMPRESSED_XML_BYTES) {
      throw new Error('DOCX XML exceeds safe size limit');
    }
    xmlBytes = entry.compressed;
  } else if (entry.method === 8) {
    xmlBytes = await inflateRawBytes(entry.compressed);
  } else {
    throw new Error(`Unsupported DOCX compression method: ${entry.method}`);
  }

  return xmlToPlainText(decodeUtf8(xmlBytes));
}

function inferMimeFromFile(file) {
  const rawType = String(file?.type || '').trim().toLowerCase().split(';')[0];
  if (rawType === 'image/jpg') return 'image/jpeg';
  if (rawType && ALLOWED_MIME_SET.has(rawType)) return rawType;
  const name = String(file?.name || '').trim().toLowerCase();
  const dot = name.lastIndexOf('.');
  if (dot >= 0 && dot < name.length - 1) {
    const ext = name.slice(dot + 1);
    if (EXT_TO_MIME[ext]) return EXT_TO_MIME[ext];
  }
  return rawType || '';
}

function readFileWithReader(file, mode) {
  return new Promise((resolve, reject) => {
    if (typeof globalThis.FileReader !== 'function') {
      return reject(new Error('FileReader unavailable in this environment'));
    }
    try {
      const reader = new globalThis.FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
      if (mode === 'text') reader.readAsText(file, 'utf-8');
      else reader.readAsArrayBuffer(file);
    } catch (err) {
      reject(err);
    }
  });
}

async function readFileAsArrayBuffer(file) {
  if (file && typeof file.arrayBuffer === 'function') {
    return await file.arrayBuffer();
  }
  return await readFileWithReader(file, 'buffer');
}

async function readFileAsText(file) {
  if (file && typeof file.text === 'function') {
    return await file.text();
  }
  if (file && typeof file.arrayBuffer === 'function') {
    const buf = await file.arrayBuffer();
    return decodeUtf8(new Uint8Array(buf));
  }
  return String(await readFileWithReader(file, 'text') || '');
}

export function normalizeStudySource(raw) {
  if (!raw || typeof raw !== 'object') return null;

  let mimeType = String(raw.mimeType || '').trim().toLowerCase().split(';')[0];
  if (!mimeType) {
    if (raw.kind === 'pdf') mimeType = 'application/pdf';
    else if (raw.kind === 'image') return null;
    else if (raw.kind === 'text' || (typeof raw.text === 'string' && raw.text.trim())) mimeType = 'text/plain';
    else return null;
  }
  if (!ALLOWED_MIME_SET.has(mimeType)) return null;

  let kind = raw.kind;
  if (kind !== 'text' && kind !== 'pdf' && kind !== 'image') {
    if (mimeType === 'application/pdf') kind = 'pdf';
    else if (IMAGE_MIMES.has(mimeType)) kind = 'image';
    else kind = 'text';
  }

  // Enforce kind/MIME compatibility
  if (mimeType === 'application/pdf' && kind !== 'pdf' && !(kind === 'text' && raw.text)) return null;
  if (IMAGE_MIMES.has(mimeType) && kind !== 'image') return null;
  if (TEXT_MIMES.has(mimeType) && kind !== 'text') kind = 'text';

  const id = cleanOneLine(raw.id, 80) || `src_${shortId()}`;
  const title = cleanOneLine(raw.title || raw.name, 140) || (kind === 'pdf' ? 'Document.pdf' : kind === 'image' ? 'Image' : 'Notes');
  const text = kind === 'text' || raw.text ? cleanText(raw.text, MAX_TEXT_CHARS_PER_SOURCE) : '';
  const dataBase64 = (kind === 'pdf' || kind === 'image') ? normalizeBase64(raw.dataBase64) : '';

  if (kind === 'text' && !text) return null;
  if ((kind === 'pdf' || kind === 'image') && !dataBase64 && !(kind === 'pdf' && text)) return null;

  const computedBytes = kind === 'text'
    ? new TextEncoder().encode(text).byteLength
    : (dataBase64 ? estimateBase64Bytes(dataBase64) : 0);
  const rawSize = Number(raw.sizeBytes);
  const sizeBytes = Number.isFinite(rawSize) && rawSize > 0 ? Math.round(rawSize) : computedBytes;

  if ((kind === 'pdf' || kind === 'image') && sizeBytes > MAX_STUDY_BYTES) return null;
  if (dataBase64 && estimateBase64Bytes(dataBase64) > MAX_STUDY_BYTES) return null;

  return {
    id,
    title,
    kind,
    text,
    mimeType,
    dataBase64,
    sizeBytes
  };
}

export async function prepareStudySourceFromFile(file) {
  try {
    if (!file || typeof file !== 'object') {
      return { ok: false, error: 'Missing file' };
    }
    const mimeType = inferMimeFromFile(file);
    if (!mimeType || !ALLOWED_MIME_SET.has(mimeType)) {
      return { ok: false, error: `Unsupported file type: ${mimeType || file.name || 'unknown'}` };
    }
    const fileSize = Number(file.size || 0);
    if (fileSize > MAX_STUDY_BYTES) {
      return { ok: false, error: `File exceeds maximum size of ${Math.round(MAX_STUDY_BYTES / (1024 * 1024))} MB` };
    }

    const title = cleanOneLine(file.name, 140) || 'Study source';

    if (mimeType === 'application/pdf' || IMAGE_MIMES.has(mimeType)) {
      const buf = await readFileAsArrayBuffer(file);
      const bytes = toUint8Array(buf);
      if (!bytes || !bytes.byteLength) {
        return { ok: false, error: 'File is empty' };
      }
      if (bytes.byteLength > MAX_STUDY_BYTES) {
        return { ok: false, error: `File exceeds maximum size of ${Math.round(MAX_STUDY_BYTES / (1024 * 1024))} MB` };
      }
      const source = normalizeStudySource({
        id: `src_${shortId()}`,
        title,
        kind: mimeType === 'application/pdf' ? 'pdf' : 'image',
        mimeType,
        text: '',
        dataBase64: bytesToBase64(bytes),
        sizeBytes: bytes.byteLength
      });
      if (!source) return { ok: false, error: 'Could not normalize binary source' };
      return { ok: true, source };
    }

    if (mimeType === DOCX_MIME) {
      const buf = await readFileAsArrayBuffer(file);
      const extracted = await extractDocxXmlText(buf);
      if (!extracted || !extracted.trim()) {
        return { ok: false, error: 'No readable text found inside DOCX file' };
      }
      const source = normalizeStudySource({
        id: `src_${shortId()}`,
        title,
        kind: 'text',
        mimeType: DOCX_MIME,
        text: extracted,
        dataBase64: '',
        sizeBytes: fileSize || new TextEncoder().encode(extracted).byteLength
      });
      if (!source) return { ok: false, error: 'Could not normalize DOCX source' };
      return { ok: true, source };
    }

    const content = await readFileAsText(file);
    if (!content || !content.trim()) {
      return { ok: false, error: 'Text file is empty' };
    }
    const source = normalizeStudySource({
      id: `src_${shortId()}`,
      title,
      kind: 'text',
      mimeType,
      text: content,
      dataBase64: '',
      sizeBytes: fileSize || new TextEncoder().encode(content).byteLength
    });
    if (!source) return { ok: false, error: 'Could not normalize text source' };
    return { ok: true, source };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to prepare study file' };
  }
}

export function stripBinaryFromSources(sources) {
  if (!Array.isArray(sources)) return [];
  const out = [];
  for (const s of sources.slice(0, MAX_STUDY_SOURCES)) {
    if (!s || typeof s !== 'object') continue;
    const id = cleanOneLine(s.id, 80) || `src_${shortId()}`;
    const title = cleanOneLine(s.title || s.name, 140) || 'Source';
    const mimeType = String(s.mimeType || 'text/plain').trim().toLowerCase().slice(0, 100);
    const kind = (s.kind === 'pdf' || s.kind === 'image' || s.kind === 'text')
      ? s.kind
      : (mimeType === 'application/pdf' ? 'pdf' : IMAGE_MIMES.has(mimeType) ? 'image' : 'text');
    const sizeBytes = Number.isFinite(Number(s.sizeBytes)) && Number(s.sizeBytes) >= 0 ? Math.round(Number(s.sizeBytes)) : 0;
    const rawPreview = typeof s.text === 'string' && s.text.trim()
      ? s.text
      : (typeof s.textPreview === 'string' ? s.textPreview : '');
    const textPreview = cleanText(rawPreview, MAX_PREVIEW_CHARS);
    out.push({ id, title, kind, mimeType, sizeBytes, textPreview });
  }
  return out;
}

function sanitizeMindMap(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const root = cleanOneLine(raw.root || raw.title || raw.topic, 120);
  const rawBranches = Array.isArray(raw.branches)
    ? raw.branches
    : (Array.isArray(raw.nodes) ? raw.nodes : (Array.isArray(raw.children) ? raw.children : []));

  const branches = rawBranches
    .slice(0, 8)
    .map((b) => {
      if (typeof b === 'string') {
        const label = cleanOneLine(b, 80);
        return label ? { label, children: [] } : null;
      }
      if (!b || typeof b !== 'object') return null;
      const label = cleanOneLine(b.label || b.title || b.name || b.topic, 90);
      if (!label) return null;
      const rawKids = Array.isArray(b.children) ? b.children : (Array.isArray(b.items) ? b.items : []);
      const children = rawKids
        .slice(0, 8)
        .map((c) => cleanOneLine(typeof c === 'string' ? c : (c?.label || c?.text || c?.title), 80))
        .filter(Boolean);
      return { label, children };
    })
    .filter(Boolean);

  if (!root && !branches.length) return null;
  return { root: root || 'Study Map', branches };
}

function sanitizeAnalysis(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      summary: '',
      citations: [],
      keyPoints: [],
      topics: [],
      flashcards: [],
      quiz: [],
      audioScript: '',
      mindMap: null,
      studyPlan: []
    };
  }
  const summary = cleanText(raw.summary, 3000);
  const citations = (Array.isArray(raw.citations) ? raw.citations : [])
    .slice(0, 12)
    .map((c) => {
      if (typeof c === 'string') return cleanOneLine(c, 200);
      if (c && typeof c === 'object') return cleanOneLine(c.label || c.title || c.source || c.quote, 200);
      return '';
    })
    .filter(Boolean);

  const keyPoints = (Array.isArray(raw.keyPoints) ? raw.keyPoints : [])
    .slice(0, 16)
    .map((kp) => cleanOneLine(typeof kp === 'string' ? kp : (kp?.text || kp?.point), 300))
    .filter(Boolean);

  const topics = (Array.isArray(raw.topics) && raw.topics.length ? raw.topics : keyPoints)
    .slice(0, 8)
    .map((tp) => cleanOneLine(tp, 90))
    .filter(Boolean);

  const flashcards = (Array.isArray(raw.flashcards) ? raw.flashcards : [])
    .slice(0, 24)
    .map((card) => {
      if (!card || typeof card !== 'object') return null;
      const front = cleanText(card.front ?? card.q ?? card.question, 300);
      const back = cleanText(card.back ?? card.a ?? card.answer, 600);
      if (!front || !back) return null;
      return { front, back };
    })
    .filter(Boolean);

  const quiz = (Array.isArray(raw.quiz) ? raw.quiz : [])
    .slice(0, 15)
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const question = cleanText(item.question ?? item.q, 320);
      if (!question) return null;
      const options = (Array.isArray(item.options) ? item.options : [])
        .slice(0, 6)
        .map((o) => cleanOneLine(o, 160))
        .filter(Boolean);
      const rawIdx = Number(item.answerIndex);
      const answerIndex = Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < options.length ? rawIdx : 0;
      const answer = cleanText(item.answer ?? options[answerIndex] ?? '', 240);
      const explanation = cleanText(item.explanation, 400);
      return { question, options, answerIndex, answer, explanation };
    })
    .filter(Boolean);

  const audioScript = cleanText(raw.audioScript || raw.podcastScript, 4500);
  const mindMap = sanitizeMindMap(raw.mindMap);

  const studyPlan = (Array.isArray(raw.studyPlan) ? raw.studyPlan : [])
    .slice(0, 14)
    .map((step) => {
      if (typeof step === 'string') {
        const title = cleanOneLine(step, 180);
        return title ? { title, durationMin: 25, tip: '', dayOffset: 0, cat: 'study' } : null;
      }
      if (!step || typeof step !== 'object') return null;
      const title = cleanOneLine(step.title || step.task || step.t, 180);
      if (!title) return null;
      const dur = Number(step.durationMin ?? step.minutes ?? 25);
      const durationMin = Number.isFinite(dur) ? Math.max(5, Math.min(240, Math.round(dur))) : 25;
      const tip = cleanOneLine(step.tip || step.note, 220);
      const dayOff = Number(step.dayOffset ?? 0);
      const dayOffset = Number.isFinite(dayOff) ? Math.max(0, Math.min(30, Math.round(dayOff))) : 0;
      const cat = cleanOneLine(step.cat || 'study', 24) || 'study';
      return { title, durationMin, tip, dayOffset, cat };
    })
    .filter(Boolean);

  return { summary, citations, keyPoints, topics, flashcards, quiz, audioScript, mindMap, studyPlan };
}

function sanitizeQaHistory(history) {
  if (!Array.isArray(history)) return [];
  return history
    .slice(-16)
    .map((m) => {
      if (!m || typeof m !== 'object') return null;
      const role = m.role === 'assistant' ? 'assistant' : 'user';
      const text = cleanText(m.text, 1500);
      if (!text) return null;
      const ts = Number.isFinite(Number(m.ts)) ? Number(m.ts) : 0;
      return { role, text, ts };
    })
    .filter(Boolean);
}

export function sanitizeClassification(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const rawDomain = String(raw.domain || '').trim().toLowerCase();
  const domain = DOMAIN_SET.has(rawDomain) ? rawDomain : 'general';
  const subject = cleanOneLine(raw.subject, 80);
  const rawDiff = String(raw.difficulty || '').trim().toLowerCase();
  const difficulty = DIFFICULTY_SET.has(rawDiff) ? rawDiff : 'intermediate';
  const rawTags = Array.isArray(raw.tags) ? raw.tags : [];
  const seen = new Set();
  const tags = [];
  for (const tg of rawTags) {
    const cleaned = cleanOneLine(typeof tg === 'string' ? tg : '', 40);
    const key = cleaned.toLowerCase();
    if (!cleaned || seen.has(key)) continue;
    seen.add(key);
    tags.push(cleaned);
    if (tags.length >= 5) break;
  }
  const rawMins = Number(raw.estimatedStudyMins);
  const estimatedStudyMins = Number.isFinite(rawMins)
    ? Math.max(15, Math.min(180, Math.round(rawMins)))
    : 30;
  return { domain, subject, difficulty, tags, estimatedStudyMins };
}

export function createStudyNotebook({ id, title, goal, sources, analysis, classification, qaHistory, createdAt, updatedAt } = {}) {
  const now = Date.now();
  const safeSources = stripBinaryFromSources(sources);
  const fallbackTitle = safeSources[0]?.title || 'Study Notebook';
  const safeClassification = sanitizeClassification(classification ?? analysis?.classification);
  return {
    id: cleanOneLine(id, 80) || `nb_${shortId()}`,
    title: cleanOneLine(title, 140) || fallbackTitle,
    goal: cleanText(goal, 300),
    sources: safeSources,
    analysis: sanitizeAnalysis(analysis),
    ...(safeClassification ? { classification: safeClassification } : {}),
    qaHistory: sanitizeQaHistory(qaHistory),
    createdAt: Number.isFinite(Number(createdAt)) && Number(createdAt) > 0 ? Number(createdAt) : now,
    updatedAt: Number.isFinite(Number(updatedAt)) && Number(updatedAt) > 0 ? Number(updatedAt) : now
  };
}

export function sanitizeStudyNotebooks(list) {
  if (!Array.isArray(list)) return [];
  const byId = new Map();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const nb = createStudyNotebook(item);
    const prev = byId.get(nb.id);
    if (!prev || nb.updatedAt >= prev.updatedAt) {
      byId.set(nb.id, nb);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0))
    .slice(0, MAX_NOTEBOOKS);
}

function escapeMdCell(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

export function buildNotebookLmExportMarkdown(notebook, lang = 'ar') {
  const isAr = lang !== 'en';
  const nb = createStudyNotebook(notebook || {});
  const a = nb.analysis;
  const dateIso = new Date(nb.updatedAt || Date.now()).toISOString().slice(0, 10);

  const lines = [
    `# ${nb.title}`,
    '',
    isAr
      ? `> مُعدّ تلقائيًا بواسطة BloomDay Study Studio للرفع المباشر إلى [Google NotebookLM](https://notebooklm.google.com/)`
      : `> Prepared by BloomDay Study Studio for direct upload to [Google NotebookLM](https://notebooklm.google.com/)`,
    '',
    `- **${isAr ? 'التاريخ' : 'Date'}:** ${dateIso}`,
    ...(nb.goal ? [`- **${isAr ? 'هدف المذاكرة' : 'Study Goal'}:** ${nb.goal}`] : []),
    ...(nb.classification ? [
      `- **${isAr ? 'المجال' : 'Domain'}:** ${nb.classification.domain}`,
      ...(nb.classification.subject ? [`- **${isAr ? 'المادة' : 'Subject'}:** ${nb.classification.subject}`] : []),
      `- **${isAr ? 'المستوى' : 'Difficulty'}:** ${nb.classification.difficulty}`,
      `- **${isAr ? 'الوقت التقديري للمذاكرة' : 'Estimated Study Minutes'}:** ${nb.classification.estimatedStudyMins}`,
      ...(nb.classification.tags.length ? [`- **${isAr ? 'الوسوم' : 'Tags'}:** ${nb.classification.tags.join(', ')}`] : [])
    ] : []),
    `- **${isAr ? 'عدد المصادر' : 'Sources'}:** ${nb.sources.length}`,
    ''
  ];

  // Sources & extracted excerpts
  lines.push(`## ${isAr ? '1. المصادر ومقتطفات النصوص' : '1. Sources & Extracted Excerpts'}`);
  if (nb.sources.length) {
    nb.sources.forEach((src, i) => {
      const sizeKb = src.sizeBytes ? `${Math.max(1, Math.round(src.sizeBytes / 1024))} KB` : '';
      const meta = [src.kind.toUpperCase(), src.mimeType, sizeKb].filter(Boolean).join(' · ');
      lines.push(`### ${i + 1}. ${src.title} (${meta})`);
      const body = String(notebook?.sources?.[i]?.text || src.textPreview || '')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
        .trim();
      if (body) {
        lines.push('', body.slice(0, MAX_TEXT_CHARS_PER_SOURCE), '');
      } else {
        lines.push('', isAr ? '_ملف مرفق — تم تحليله وإخفاء البيانات الثنائية لتصدير Markdown خفيف._' : '_Attached binary file — analyzed; raw bytes omitted for clean Markdown export._', '');
      }
    });
  } else {
    lines.push('', isAr ? '_لا توجد مصادر مرفقة._' : '_No sources attached._', '');
  }

  // Cited Summary
  lines.push(`## ${isAr ? '2. الملخّص الموثّق' : '2. Cited Summary'}`);
  lines.push('', a.summary || (isAr ? '_لم يُنشأ ملخّص بعد._' : '_No summary generated yet._'), '');
  if (a.citations.length) {
    lines.push(`### ${isAr ? 'الإشارات والمراجع' : 'Citations & References'}`);
    a.citations.forEach((c, i) => lines.push(`${i + 1}. ${c}`));
    lines.push('');
  }

  // Key Points
  if (a.keyPoints.length) {
    lines.push(`## ${isAr ? '3. النقاط الأساسية' : '3. Key Points'}`);
    a.keyPoints.forEach((kp) => lines.push(`- ${kp}`));
    lines.push('');
  }

  // Mind Map Outline
  if (a.mindMap && (a.mindMap.root || a.mindMap.branches.length)) {
    lines.push(`## ${isAr ? '4. هيكل الخريطة الذهنية' : '4. Mind Map Outline'}`);
    lines.push(`- **${a.mindMap.root}**`);
    a.mindMap.branches.forEach((br) => {
      lines.push(`  - **${br.label}**`);
      br.children.forEach((ch) => lines.push(`    - ${ch}`));
    });
    lines.push('');
  }

  // Flashcards Table
  if (a.flashcards.length) {
    lines.push(`## ${isAr ? '5. البطاقات التعليمية (Flashcards)' : '5. Flashcards'}`);
    lines.push(`| ${isAr ? 'السؤال / المصطلح' : 'Front / Prompt'} | ${isAr ? 'الإجابة / الشرح' : 'Back / Answer'} |`);
    lines.push('| --- | --- |');
    a.flashcards.forEach((card) => {
      lines.push(`| ${escapeMdCell(card.front)} | ${escapeMdCell(card.back)} |`);
    });
    lines.push('');
  }

  // Quiz with Answers
  if (a.quiz.length) {
    lines.push(`## ${isAr ? '6. اختبار المراجعة مع الإجابات' : '6. Practice Quiz & Answers'}`);
    a.quiz.forEach((item, i) => {
      lines.push(`### ${isAr ? `س${i + 1}` : `Q${i + 1}`}: ${item.question}`);
      if (item.options.length) {
        item.options.forEach((opt, j) => {
          lines.push(`- ${String.fromCharCode(65 + j)}. ${opt}`);
        });
      }
      if (item.answer) {
        lines.push(`- **${isAr ? 'الإجابة الصحيحة' : 'Answer'}:** ${item.answer}`);
      }
      if (item.explanation) {
        lines.push(`- **${isAr ? 'الشرح' : 'Explanation'}:** ${item.explanation}`);
      }
      lines.push('');
    });
  }

  // Audio Overview Script
  if (a.audioScript) {
    lines.push(`## ${isAr ? '7. نص الملخّص الصوتي (Audio Overview)' : '7. Audio Overview Script'}`);
    lines.push('', a.audioScript, '');
  }

  // Personalized Study Plan
  if (a.studyPlan.length) {
    lines.push(`## ${isAr ? '8. خطة المذاكرة المخصّصة' : '8. Personalized Study Plan'}`);
    a.studyPlan.forEach((step) => {
      const dayTag = step.dayOffset > 0
        ? (isAr ? ` · اليوم +${step.dayOffset}` : ` · Day +${step.dayOffset}`)
        : (isAr ? ' · اليوم' : ' · Today');
      const tipPart = step.tip ? ` — ${step.tip}` : '';
      lines.push(`- [ ] **${step.title}** (${step.durationMin} ${isAr ? 'د' : 'min'}${dayTag})${tipPart}`);
    });
    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}

export function renderMindMapHTML(mindMap, lang = 'ar') {
  const safe = sanitizeMindMap(mindMap);
  if (!safe) return '';
  const dir = lang === 'en' ? 'ltr' : 'rtl';
  const branchItems = safe.branches
    .map((branch, idx) => {
      const tint = MINDMAP_TINTS[idx % MINDMAP_TINTS.length];
      const kids = branch.children
        .map((child) => `<li class="mm-pill">${esc(child)}</li>`)
        .join('');
      return `<section class="mm-branch" style="--mm-tint:${tint}">
        <div class="mm-branch-label">${esc(branch.label)}</div>
        ${kids ? `<ul class="mm-children">${kids}</ul>` : ''}
      </section>`;
    })
    .join('');

  return `<div class="mm-tree" dir="${dir}">
    <div class="mm-root-wrap">
      <div class="mm-root">${esc(safe.root)}</div>
    </div>
    ${branchItems ? `<div class="mm-branches">${branchItems}</div>` : ''}
  </div>`;
}
