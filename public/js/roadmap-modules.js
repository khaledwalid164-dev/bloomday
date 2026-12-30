// @ts-check
// BloomDay Roadmap Modules (F01..F10) — Wave 36 modular barrel facade.
// Original 3,312L file split cleanly into 5 zero-cycle domain modules.
export {
  ROADMAP_SCHEMA_VERSION,
  ROADMAP_MODULE_IDS,
  SENSITIVE_DOMAINS,
  CURRENCY_MINOR_DECIMALS,
  ROADMAP_MODULE_CATALOG,
  CAPSULE_CLOCK_DISCLAIMER,
  createRoadmapState,
  isModuleEnabled,
  setModuleKillSwitch,
  pinModuleToToday,
  runRoadmapModule,
  getRoadmapIndex
} from './roadmap-core.js';
export {
  createExamPlan,
  rescheduleFutureExamSessions,
  getExamProgress,
  createTrip,
  resolveHabitTimeForTrip,
  buildTripReturnCleanup
} from './roadmap-plan.js';
export {
  createCapsule,
  canOpenCapsule,
  openCapsule,
  createWebCryptoCapsuleCipher,
  createEncryptedCapsuleAsync,
  openEncryptedCapsuleAsync,
  createBoard,
  reorderBoardCards,
  unlinkGoalFromCard,
  exportScrubbedBoard
} from './roadmap-vault-vision.js';
export {
  DEFAULT_EXCLUDED_WRAPPED_SECTIONS,
  buildYearReview,
  createSoloStudyRoom,
  createMockDuoInvite,
  joinMockDuoRoom,
  createSkillTrack,
  recordExerciseEvidence,
  proposeSkillHabit
} from './roadmap-review-study.js';
export {
  addGarment,
  composeOutfit,
  toggleGarmentAvailability,
  createWallet,
  addSavingsEntry,
  reverseSavingsEntry,
  getSavingsSummary,
  STARTER_ROUTINE_TEMPLATES,
  importRoutineTemplate
} from './roadmap-lifestyle.js';
