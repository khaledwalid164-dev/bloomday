// @ts-check
// BloomDay Roadmap Module — F03 Time Capsule & F04 Vision Board (Wave 36 split from public/js/roadmap-modules.js).
// Zero circular imports: depends only on ./roadmap-core.js.
import { ROADMAP_SCHEMA_VERSION, CAPSULE_CLOCK_DISCLAIMER, makeId, cleanText, isPlainObject, isValidTimeZone, toEpochMs, capsuleAlgorithms, encodeBytes, decodeBytes, checkIterations, readEnvelope, sealedCapsule } from './roadmap-core.js';
export { CAPSULE_CLOCK_DISCLAIMER };

/* =========================== F03 • Time Capsule ========================== */


/**
 * F03: Seal a private local message. Fails closed (saves NO plaintext) if protectionKeyAvailable !== true.
 * @param {{
 *   id?: string,
 *   message: string,
 *   openAt: string | Date | number,
 *   zone?: string,
 *   notificationId?: string | null,
 *   protectionKeyAvailable?: boolean,
 *   encrypt?: (plaintext: string) => string,
 *   createdAt?: string | Date | number
 * }} input
 */
export function createCapsule(input) {
  if (!isPlainObject(input)) {
    return {
      ok: false,
      sealed: false,
      savedPlaintext: false,
      reason: 'invalid_input',
      message: { ar: 'بيانات الكبسولة غير صالحة.', en: 'Invalid capsule input.' }
    };
  }
  if (input.protectionKeyAvailable !== true || typeof input.encrypt !== 'function') {
    return {
      ok: false,
      sealed: false,
      savedPlaintext: false,
      reason: input.protectionKeyAvailable !== true ? 'protection_key_unavailable' : 'encrypt_function_required',
      clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER,
      message: {
        ar: 'مفتاح الحماية أو دالة التشفير المحلية غير متاحة؛ لم يُحفظ أي نص مكشوف.',
        en: 'Local protection key or encrypt function is unavailable; plaintext was NOT saved.'
      }
    };
  }

  const plaintext = cleanText(input.message, 8000);
  if (!plaintext) {
    return {
      ok: false,
      sealed: false,
      savedPlaintext: false,
      reason: 'empty_message',
      message: { ar: 'لا يمكن إغلاق رسالة فارغة.', en: 'Cannot seal an empty message.' }
    };
  }
  const openMs = toEpochMs(input.openAt);
  if (openMs === null) {
    return {
      ok: false,
      sealed: false,
      savedPlaintext: false,
      reason: 'invalid_open_at',
      message: { ar: 'موعد الفتح غير صالح.', en: 'Invalid openAt timestamp.' }
    };
  }
  const createdMs = toEpochMs(input.createdAt) ?? Date.now();
  const zone = isValidTimeZone(input.zone || '') ? String(input.zone) : 'UTC';
  let sealedEnvelope;
  try {
    sealedEnvelope = input.encrypt(plaintext);
  } catch {
    sealedEnvelope = '';
  }
  if (typeof sealedEnvelope !== 'string' || !sealedEnvelope) {
    return {
      ok: false,
      sealed: false,
      savedPlaintext: false,
      reason: 'encryption_failed',
      clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER,
      message: {
        ar: 'تعذر تشفير الكبسولة محليًا؛ لم يُحفظ أي نص مكشوف.',
        en: 'Failed to encrypt capsule locally; plaintext was NOT saved.'
      }
    };
  }

  return sealedCapsule(input, openMs, createdMs, zone, sealedEnvelope);
}


/**
 * F03: Check whether a capsule is due to open, including honest device-clock rollback check.
 * @param {any} capsule
 * @param {string | Date | number | { now?: string | Date | number, lastSeenUtc?: string | Date | number }} [nowOrOpts]
 */
export function canOpenCapsule(capsule, nowOrOpts) {
  if (!isPlainObject(capsule) || capsule.status === 'deleted') {
    return { canOpen: false, isDue: false, remainingMs: 0, clockTamperSuspected: false, earlyOpenRequiresConfirmation: false, status: 'deleted', clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER };
  }
  const nowVal = isPlainObject(nowOrOpts) && 'now' in nowOrOpts ? nowOrOpts.now : nowOrOpts;
  const lastSeenVal = isPlainObject(nowOrOpts) && 'lastSeenUtc' in nowOrOpts ? nowOrOpts.lastSeenUtc : capsule.lastSeenUtc;
  const nowMs = toEpochMs(nowVal) ?? Date.now();
  const openMs = toEpochMs(capsule.openAt);
  const lastSeenMs = toEpochMs(lastSeenVal);
  if (openMs === null) {
    return { canOpen: false, isDue: false, remainingMs: 0, clockTamperSuspected: false, earlyOpenRequiresConfirmation: false, status: 'invalid', clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER };
  }
  const clockTamperSuspected = lastSeenMs !== null && nowMs < lastSeenMs;
  const remainingMs = Math.max(0, openMs - nowMs);
  const isDue = nowMs >= openMs && !clockTamperSuspected;
  return {
    canOpen: isDue,
    isDue,
    remainingMs,
    clockTamperSuspected,
    earlyOpenRequiresConfirmation: !isDue,
    status: capsule.status,
    clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER
  };
}

/**
 * F03: Open (when due or early-open confirmed) or permanently delete a capsule. Fail-closed without key.
 * @param {any} capsule
 * @param {{
 *   now?: string | Date | number,
 *   confirmEarlyOpen?: boolean,
 *   protectionKeyAvailable?: boolean,
 *   decrypt?: (envelope: string) => string,
 *   deleteNow?: boolean,
 *   confirmDelete?: boolean
 * }} [opts]
 */
export function openCapsule(capsule, opts = {}) {
  if (!isPlainObject(capsule)) {
    return { ok: false, reason: 'invalid_capsule', content: null, clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER };
  }
  if (opts.deleteNow === true) {
    if (opts.confirmDelete !== true) {
      return {
        ok: false,
        reason: 'delete_confirmation_required',
        requiresConfirmation: true,
        content: null,
        clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER
      };
    }
    return {
      ok: true,
      status: 'deleted',
      content: null,
      notificationIdToCancel: capsule.notificationId || null,
      capsule: { ...capsule, contentRef: null, status: 'deleted' },
      clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER
    };
  }
  if (capsule.status === 'deleted') {
    return { ok: false, reason: 'capsule_deleted', content: null, clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER };
  }
  if (opts.protectionKeyAvailable !== true || typeof opts.decrypt !== 'function') {
    return {
      ok: false,
      reason: opts.protectionKeyAvailable !== true ? 'protection_key_unavailable' : 'decrypt_function_required',
      content: null,
      clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER,
      message: {
        ar: 'مفتاح الحماية أو دالة فك التشفير المحلية غير متاحة؛ يتعذر فك القفل.',
        en: 'Local protection key or decrypt function is unavailable; cannot unlock capsule.'
      }
    };
  }
  const check = canOpenCapsule(capsule, opts.now);
  if (!check.isDue && opts.confirmEarlyOpen !== true) {
    return {
      ok: false,
      locked: true,
      reason: check.clockTamperSuspected ? 'clock_rollback_detected' : 'sealed_until_open_at',
      requiresConfirmation: true,
      openAt: capsule.openAt,
      remainingMs: check.remainingMs,
      clockTamperSuspected: check.clockTamperSuspected,
      content: null,
      clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER
    };
  }
  const ref = String(capsule.contentRef || '');
  if (!ref) {
    return { ok: false, reason: 'unreadable_envelope', content: null, clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER };
  }
  /** @type {string} */
  let content;
  try {
    content = opts.decrypt(ref);
  } catch {
    return { ok: false, reason: 'decryption_failed', content: null, clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER };
  }
  const status = check.isDue ? 'opened' : 'opened_early';
  return {
    ok: true,
    status,
    openedEarly: !check.isDue,
    content,
    capsule: { ...capsule, status },
    clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER
  };
}


/** @param {string} passphrase */
export function createWebCryptoCapsuleCipher(passphrase, { iterations = 210000 } = {}) {
  if (typeof passphrase !== 'string' || !passphrase.trim()) throw new Error('passphrase_required');
  const crypto = globalThis.crypto;
  if (!crypto?.subtle) throw new Error('crypto_unavailable');
  checkIterations(iterations);
  const encoder = new TextEncoder();
  /** @param {Uint8Array<ArrayBuffer>} salt
   * @param {number} count
   * @param {'encrypt' | 'decrypt'} usage */
  async function derive(salt, count, usage) {
    const base = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', iterations: count, salt },
      base, { name: 'AES-GCM', length: 256 }, false, [usage]);
  }
  return {
    ...capsuleAlgorithms, iterations,
    /** @param {string} plaintext */
    async encrypt(plaintext) {
      if (typeof plaintext !== 'string' || plaintext.length > 8000) throw new Error('invalid_message');
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await derive(salt, iterations, 'encrypt');
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(plaintext));
      return JSON.stringify({ ...capsuleAlgorithms, iterations, saltB64: encodeBytes(salt),
        ivB64: encodeBytes(iv), ctB64: encodeBytes(new Uint8Array(ct)) });
    },
    /** @param {string} value */
    async decrypt(value) {
      const { salt, iv, ct, iterations: count } = readEnvelope(value);
      const key = await derive(salt, count, 'decrypt');
      const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    }
  };
}

/** @param {string} reason */
function capsuleFailure(reason) {
  return { ok: false, sealed: false, savedPlaintext: false, content: null, reason, clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER };
}

/** @param {{ id?: string, message: string, openAt: string | number | Date, createdAt?: string | number | Date, zone?: string }} input
 * @param {string} passphrase
 * @param {{ iterations?: number }} [opts] */
export async function createEncryptedCapsuleAsync(input, passphrase, opts = {}) {
  if (!isPlainObject(input)) return capsuleFailure('invalid_input');
  const { message, openAt, createdAt, zone, id } = input;
  if (typeof message !== 'string' || !message.trim()) return capsuleFailure('empty_message');
  if (message.length > 8000) return capsuleFailure('invalid_message');
  const open = toEpochMs(openAt), created = toEpochMs(createdAt ?? Date.now());
  if (open === null || !Number.isFinite(new Date(open).getTime())) return capsuleFailure('invalid_open_at');
  if (created === null || !Number.isFinite(new Date(created).getTime())) return capsuleFailure('invalid_input');
  try {
    const ref = await createWebCryptoCapsuleCipher(passphrase, opts).encrypt(message);
    return sealedCapsule({ id }, open, created, isValidTimeZone(zone || '') ? /** @type {string} */ (zone) : 'UTC', ref, 'webcrypto');
  } catch (error) {
    return capsuleFailure(['passphrase_required', 'crypto_unavailable'].includes(/** @type {Error} */ (error).message) ? /** @type {Error} */ (error).message : 'encryption_failed');
  }
}

/** @param {{ status: string, contentRef: string, openAt: string, lastSeenUtc?: string }} capsule
 * @param {string} passphrase
 * @param {{ now?: string | number | Date, earlyOpenConfirmed?: boolean }} [opts] */
export async function openEncryptedCapsuleAsync(capsule, passphrase, opts = {}) {
  if (!isPlainObject(capsule)) return capsuleFailure('invalid_capsule');
  if (capsule.status === 'deleted') return capsuleFailure('capsule_deleted');
  const check = canOpenCapsule(capsule, opts.now);
  if (check.status === 'invalid') return capsuleFailure('invalid_open_at');
  if (!check.isDue && opts.earlyOpenConfirmed !== true) {
    return { ...capsuleFailure(check.clockTamperSuspected ? 'clock_rollback_detected' : 'sealed_until_open_at'),
      locked: true, requiresConfirmation: true };
  }
  try {
    const content = await createWebCryptoCapsuleCipher(passphrase).decrypt(capsule.contentRef);
    return { ok: true, content, openedEarly: !check.isDue, clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER };
  } catch (error) {
    return capsuleFailure(['passphrase_required', 'crypto_unavailable'].includes(/** @type {Error} */ (error).message)
      ? /** @type {Error} */ (error).message : 'wrong_passphrase_or_corrupted');
  }
}

/* =========================== F04 • Vision Board ========================== */

/**
 * F04: Create a local Vision Board with zero body/personality/appearance inference.
 * @param {{
 *   id?: string,
 *   title?: string,
 *   theme?: string,
 *   direction?: 'rtl' | 'ltr',
 *   cards?: Array<{ id?: string, imageId?: string, goalId?: string | null, habitId?: string | null, caption?: string, order?: number, privacy?: 'private' | 'shareable', missingImage?: boolean, sizeWarning?: boolean }>
 * }} [input]
 */
export function createBoard(input = {}) {
  const seenKeys = new Set();
  /** @type {string[]} */
  const duplicateWarnings = [];
  const rawCards = Array.isArray(input.cards) ? input.cards : [];
  const cards = rawCards.map((c, idx) => {
    const imageId = cleanText(c?.imageId, 80);
    const goalId = c?.goalId ? cleanText(c.goalId, 80) : null;
    const dupKey = `${imageId}|${goalId || ''}`;
    if (imageId && seenKeys.has(dupKey)) duplicateWarnings.push(dupKey);
    seenKeys.add(dupKey);
    return {
      id: makeId(`card${idx + 1}`, c?.id),
      imageId: imageId || null,
      goalId,
      habitId: c?.habitId ? cleanText(c.habitId, 80) : null,
      caption: cleanText(c?.caption, 300),
      order: idx,
      privacy: /** @type {'private' | 'shareable'} */ (c?.privacy === 'shareable' ? 'shareable' : 'private'),
      missingImage: Boolean(c?.missingImage || !imageId),
      sizeWarning: Boolean(c?.sizeWarning),
      fallbackLabel: !imageId || c?.missingImage ? { ar: 'صورة غير متاحة محليًا', en: 'Image unavailable locally' } : null
    };
  });

  return {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    moduleId: 'F04',
    id: makeId('board', input.id),
    title: cleanText(input.title, 120) || 'My Vision Board',
    theme: cleanText(input.theme, 60) || 'calm',
    direction: input.direction === 'ltr' ? 'ltr' : 'rtl',
    cards,
    duplicateWarnings,
    inferencePolicy: Object.freeze({
      bodyInference: false,
      personalityInference: false,
      appearanceInference: false
    }),
    lastReorderMethod: /** @type {string | null} */ (null)
  };
}

/**
 * F04: Reorder cards via keyboard buttons, drag-and-drop indices, or ordered ID text alternative.
 * @param {ReturnType<typeof createBoard>} board
 * @param {{ cardId?: string, direction?: 'up' | 'down' | 'prev' | 'next' | 'top' | 'bottom', fromIndex?: number, toIndex?: number, orderedIds?: string[] }} moveSpec
 */
export function reorderBoardCards(board, moveSpec) {
  const cards = board.cards.map((c) => ({ ...c }));
  let method = 'none';

  if (Array.isArray(moveSpec?.orderedIds)) {
    const byId = new Map(cards.map((c) => [c.id, c]));
    /** @type {typeof cards} */
    const next = [];
    for (const id of moveSpec.orderedIds) {
      const card = byId.get(id);
      if (card) {
        next.push(card);
        byId.delete(id);
      }
    }
    for (const rem of byId.values()) next.push(rem);
    method = 'text_order';
    return {
      ...board,
      cards: next.map((c, idx) => ({ ...c, order: idx })),
      lastReorderMethod: method
    };
  }

  if (typeof moveSpec?.fromIndex === 'number' && typeof moveSpec?.toIndex === 'number') {
    const from = Math.max(0, Math.min(cards.length - 1, Math.trunc(moveSpec.fromIndex)));
    const to = Math.max(0, Math.min(cards.length - 1, Math.trunc(moveSpec.toIndex)));
    if (cards.length > 0 && from !== to) {
      const [item] = cards.splice(from, 1);
      cards.splice(to, 0, item);
    }
    method = 'drag';
  } else if (typeof moveSpec?.cardId === 'string' && moveSpec?.direction) {
    const idx = cards.findIndex((c) => c.id === moveSpec.cardId);
    if (idx >= 0) {
      let target = idx;
      if (moveSpec.direction === 'up' || moveSpec.direction === 'prev') target = Math.max(0, idx - 1);
      else if (moveSpec.direction === 'down' || moveSpec.direction === 'next') target = Math.min(cards.length - 1, idx + 1);
      else if (moveSpec.direction === 'top') target = 0;
      else if (moveSpec.direction === 'bottom') target = cards.length - 1;
      const [item] = cards.splice(idx, 1);
      cards.splice(target, 0, item);
    }
    method = 'keyboard';
  }

  return {
    ...board,
    cards: cards.map((c, idx) => ({ ...c, order: idx })),
    lastReorderMethod: method
  };
}

/**
 * F04: Unlink a goal from a card WITHOUT deleting the underlying habit.
 * @param {ReturnType<typeof createBoard>} board
 * @param {string} cardId
 * @param {{ removeCard?: boolean }} [opts]
 */
export function unlinkGoalFromCard(board, cardId, opts = {}) {
  const target = board.cards.find((c) => c.id === cardId);
  if (!target) {
    return { board, found: false, unlinkedGoalId: null, preservedHabitId: null, habitDeleted: false };
  }
  const nextCards = opts.removeCard
    ? board.cards.filter((c) => c.id !== cardId).map((c, idx) => ({ ...c, order: idx }))
    : board.cards.map((c) => (c.id === cardId ? { ...c, goalId: null } : { ...c }));
  return {
    board: { ...board, cards: nextCards },
    found: true,
    unlinkedGoalId: target.goalId,
    preservedHabitId: target.habitId,
    habitDeleted: false,
    message: {
      ar: 'تم فك ربط الهدف من البطاقة مع إبقاء العادة محفوظة كما هي.',
      en: 'Goal unlinked from card while keeping the underlying habit intact.'
    }
  };
}

/**
 * F04: Export a flat, metadata-scrubbed board excluding private cards & private captions.
 * @param {ReturnType<typeof createBoard>} board
 * @param {{ includeShareableCaptions?: boolean, exportedAt?: string }} [opts]
 */
export function exportScrubbedBoard(board, opts = {}) {
  const shareableCards = board.cards
    .filter((c) => c.privacy === 'shareable')
    .sort((a, b) => a.order - b.order)
    .map((c, idx) => ({
      id: c.id,
      order: idx,
      imageId: c.imageId,
      privacy: /** @type {'shareable'} */ ('shareable'),
      caption: opts.includeShareableCaptions === true ? c.caption : ''
    }));
  return {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    moduleId: 'F04',
    title: board.title,
    direction: board.direction,
    scrubbed: true,
    metadataStripped: true,
    privateCardsExcluded: board.cards.length - shareableCards.length,
    inferencePerformed: false,
    exportedAt: opts.exportedAt || new Date().toISOString(),
    cards: shareableCards
  };
}
