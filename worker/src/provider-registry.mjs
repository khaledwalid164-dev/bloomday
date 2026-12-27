// @ts-check
// BloomDay v5.2+ Provider Eligibility, Plan A->Z Matrix, Smart Error Policy & Circuit Breaker.
// Pure Web-Standard ESM (works identically in Cloudflare Workers and Node.js v26+).
// Encodes the 34-provider policy catalog (04-Providers.md / providers.csv) and
// the 28-capability Plan A -> B -> C -> D -> ... -> Z fallback matrix (05-Fallbacks.md).

/** @typedef {'local' | 'public_cloud' | 'blocked'} ExecutionMode */
/** @typedef {'public' | 'private'} DataClass */
/** @typedef {'adult_18_plus' | 'minor_or_unknown'} AudienceAge */
/** @typedef {'public_store' | 'owner_lab' | 'internal_dev'} DistributionMode */

export const POLICY_FLAG_DEFAULTS = Object.freeze({
  BLOOM_LOCAL_ONLY: true,
  BLOOM_AI_CLOUD: false,
  BLOOM_BRIDGE_DISPATCH: false,
  BLOOM_SYNC_REMOTE: false,
  BLOOM_EXTERNAL_MEDIA: false,
  BLOOM_PUSH_REMOTE: false,
  BLOOM_ALLOW_BILLING: false,
  BLOOM_MAX_USD: 0,
  BLOOM_PROFILE_MEMORY: 'opt_in',
  BLOOM_SENSITIVE_SYNC: false
});

export const RETRY_POLICY = Object.freeze({
  maxExternalAttempts: 2,
  firstTokenTimeoutMs: 8000,
  interactiveTimeoutMs: 20000,
  circuitFailureThreshold: 3,
  circuitWindowMs: 120_000,
  circuitCooldownMs: 60_000,
  maxRetryAfterMs: 30_000,
  baseBackoffMs: 150,
  maxJitterMs: 120
});

/**
 * 34-provider metadata catalog synchronized with 04-Providers.md & providers.csv.
 */
export const PROVIDERS = Object.freeze({
  google_gemini: Object.freeze({
    id: 'google_gemini',
    aliases: ['gemini'],
    name: 'Google Gemini',
    kind: 'ai_cloud',
    task: 'text, multimodal, study, audio',
    envKeys: ['GEMINI_API_KEY'],
    docsUrl: 'https://ai.google.dev/gemini-api/terms',
    publicApisLine: '2248',
    requiresKey: true,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: false,
    blockedForMinorOrUnknown: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    retentionPolicy: 'free_tier_may_improve_models',
    finalRecipient: 'Google LLC',
    notes: 'Blocked globally when audienceAge is minor_or_unknown (<18) OR dataClass !== public.'
  }),
  groq: Object.freeze({
    id: 'groq',
    aliases: [],
    name: 'Groq',
    kind: 'ai_cloud',
    task: 'text and speech transcription',
    envKeys: ['GROQ_API_KEY'],
    docsUrl: 'https://console.groq.com/docs/rate-limits',
    publicApisLine: '2249',
    requiresKey: true,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    retentionPolicy: 'provider_terms_check_required',
    finalRecipient: 'Groq Inc.',
    notes: 'Public non-personal queries with vendor consent only; rate-limited per model/org.'
  }),
  openrouter: Object.freeze({
    id: 'openrouter',
    aliases: [],
    name: 'OpenRouter',
    kind: 'ai_cloud',
    task: 'optional text chat (:free)',
    envKeys: ['OPENROUTER_API_KEY'],
    docsUrl: 'https://openrouter.ai/docs/api-reference/limits',
    publicApisLine: '2274',
    requiresKey: true,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    maxPerMinFree: 20,
    maxPerDayFree: 50,
    retentionPolicy: 'pin_final_model_no_paid_fallback',
    finalRecipient: 'OpenRouter upstream free route',
    notes: '20 RPM / 50 RPD on :free models with zero purchases; block paid routing.'
  }),
  cohere: Object.freeze({
    id: 'cohere',
    aliases: [],
    name: 'Cohere',
    kind: 'ai_cloud',
    task: 'rerank and retrieval trial',
    envKeys: ['COHERE_API_KEY'],
    docsUrl: 'https://docs.cohere.com/docs/rate-limits',
    publicApisLine: '2235',
    requiresKey: true,
    zeroCostVerified: false,
    publicStoreAllowed: false,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: false,
    ownerLabOnly: true,
    maxPerMonthTrial: 1000,
    retentionPolicy: 'trial_key_only',
    finalRecipient: 'Cohere Inc.',
    notes: 'Trial key 1000 calls/month; do not rely on it for free production.'
  }),
  mistral: Object.freeze({
    id: 'mistral',
    aliases: [],
    name: 'Mistral AI',
    kind: 'ai_cloud',
    task: 'public summarization comparison',
    envKeys: ['MISTRAL_API_KEY'],
    docsUrl: 'https://docs.mistral.ai/deployment/ai-studio/tier',
    publicApisLine: '2266',
    requiresKey: true,
    zeroCostVerified: false,
    publicStoreAllowed: false,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: false,
    ownerLabOnly: true,
    retentionPolicy: 'account_tier_dependent',
    finalRecipient: 'Mistral AI',
    notes: 'Lab option only; disable unless model zero-cost eligibility is verified.'
  }),
  huggingface: Object.freeze({
    id: 'huggingface',
    aliases: ['hf'],
    name: 'Hugging Face',
    kind: 'local_weights',
    task: 'local model weights download only',
    envKeys: ['HF_TOKEN'],
    docsUrl: 'https://huggingface.co/docs/inference-providers/pricing',
    publicApisLine: '2251',
    requiresKey: false,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    retentionPolicy: 'weights_only_no_paid_inference',
    finalRecipient: 'Hugging Face Hub',
    notes: 'Local weights only; inspect license, language, size, and RAM before bundling.'
  }),
  fooddata_central: Object.freeze({
    id: 'fooddata_central',
    aliases: ['fdc', 'usda_fdc'],
    name: 'FoodData Central',
    kind: 'public_api',
    task: 'food and nutrients',
    envKeys: ['FDC_API_KEY'],
    docsUrl: 'https://fdc.nal.usda.gov/api-guide/',
    publicApisLine: '2121',
    requiresKey: false,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    maxPerHourFree: 1000,
    license: 'CC0',
    finalRecipient: 'USDA FoodData Central',
    notes: 'Local snapshot first; API allows 1000 req/h per IP; record fdcId and cooking state.'
  }),
  open_food_facts: Object.freeze({
    id: 'open_food_facts',
    aliases: ['off'],
    name: 'Open Food Facts',
    kind: 'public_api',
    task: 'user-initiated barcode lookup',
    envKeys: [],
    docsUrl: 'https://openfoodfacts.github.io/openfoodfacts-server/api/',
    publicApisLine: '1622',
    requiresKey: false,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    license: 'ODbL',
    finalRecipient: 'Open Food Facts',
    notes: 'Barcode digits only with identifying User-Agent; separate from USDA data.'
  }),
  themealdb: Object.freeze({
    id: 'themealdb',
    aliases: [],
    name: 'TheMealDB',
    kind: 'public_api',
    task: 'general recipe ideas',
    envKeys: [],
    docsUrl: 'https://www.themealdb.com/api.php',
    publicApisLine: '1635',
    requiresKey: false,
    zeroCostVerified: false,
    publicStoreAllowed: false,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: false,
    ownerLabOnly: true,
    notes: 'Blocked for public store distribution: requires supporter membership for store apps.'
  }),
  edamam_recipes: Object.freeze({
    id: 'edamam_recipes',
    aliases: ['edamam'],
    name: 'Edamam recipes',
    kind: 'public_api',
    task: 'recipe licensing evaluation',
    envKeys: ['EDAMAM_APP_ID', 'EDAMAM_APP_KEY'],
    docsUrl: 'https://www.edamam.com/terms/api/',
    publicApisLine: '1608',
    requiresKey: true,
    zeroCostVerified: false,
    publicStoreAllowed: false,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: false,
    ownerLabOnly: true,
    notes: 'Blocked for public store / zero-cost route until retention and redistribution terms verified.'
  }),
  edamam_nutrition: Object.freeze({
    id: 'edamam_nutrition',
    aliases: [],
    name: 'Edamam nutrition',
    kind: 'public_api',
    task: 'experimental recipe analysis',
    envKeys: ['EDAMAM_APP_ID', 'EDAMAM_APP_KEY'],
    docsUrl: 'https://developer.edamam.com/edamam-docs-nutrition-api',
    publicApisLine: '1607',
    requiresKey: true,
    zeroCostVerified: false,
    publicStoreAllowed: false,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: false,
    ownerLabOnly: true,
    notes: 'Blocked by default; use local documented calculation instead of sending food logs.'
  }),
  spoonacular: Object.freeze({
    id: 'spoonacular',
    aliases: [],
    name: 'Spoonacular',
    kind: 'public_api',
    task: 'suggested recipes',
    envKeys: ['SPOONACULAR_API_KEY'],
    docsUrl: 'https://spoonacular.com/food-api/pricing',
    publicApisLine: '1629',
    requiresKey: true,
    zeroCostVerified: false,
    publicStoreAllowed: false,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: false,
    ownerLabOnly: true,
    notes: 'Disabled; points and storage terms vary by plan. Never call as FDC fallback.'
  }),
  open_meteo: Object.freeze({
    id: 'open_meteo',
    aliases: ['openmeteo'],
    name: 'Open-Meteo',
    kind: 'public_api',
    task: 'optional city-level weather',
    envKeys: [],
    docsUrl: 'https://open-meteo.com/en/terms',
    publicApisLine: '1407,3463',
    requiresKey: false,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: false,
    ownerLabOnly: false,
    maxPerDayFree: 10000,
    license: 'Attribution required; non-commercial free tier',
    finalRecipient: 'Open-Meteo',
    notes: 'Up to 10k req/day non-commercial; cache at city level with attribution.'
  }),
  nager_date: Object.freeze({
    id: 'nager_date',
    aliases: ['nager'],
    name: 'Nager.Date',
    kind: 'public_api',
    task: 'public holidays',
    envKeys: [],
    docsUrl: 'https://date.nager.at/Api',
    publicApisLine: '611',
    requiresKey: false,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    finalRecipient: 'Nager.Date',
    notes: 'Country code and year only; mark movable holidays for verification.'
  }),
  crossref: Object.freeze({
    id: 'crossref',
    aliases: [],
    name: 'Crossref Metadata Search',
    kind: 'public_api',
    task: 'DOI and paper metadata',
    envKeys: ['CROSSREF_MAILTO'],
    docsUrl: 'https://www.crossref.org/documentation/retrieve-metadata/rest-api/',
    publicApisLine: '470',
    requiresKey: false,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    finalRecipient: 'Crossref',
    notes: 'Use service contact email only; metadata does not imply full-text rights.'
  }),
  openalex: Object.freeze({
    id: 'openalex',
    aliases: [],
    name: 'OpenAlex',
    kind: 'public_api',
    task: 'research graph and citations',
    envKeys: ['OPENALEX_API_KEY'],
    docsUrl: 'https://help.openalex.org/',
    publicApisLine: '2722',
    requiresKey: false,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    finalRecipient: 'OpenAlex',
    notes: 'Monitor per-route cost; Crossref fallback only with zero-cost budget.'
  }),
  europe_pmc: Object.freeze({
    id: 'europe_pmc',
    aliases: ['europepmc'],
    name: 'Europe PMC',
    kind: 'public_api',
    task: 'life sciences literature search',
    envKeys: [],
    docsUrl: 'https://europepmc.org/RestfulWebService',
    publicApisLine: '2692',
    requiresKey: false,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    finalRecipient: 'EMBL-EBI Europe PMC',
    notes: 'Show pub date, type, and retraction status; no medical advice.'
  }),
  arxiv: Object.freeze({
    id: 'arxiv',
    aliases: [],
    name: 'arXiv',
    kind: 'public_api',
    task: 'preprint research papers',
    envKeys: [],
    docsUrl: 'https://info.arxiv.org/help/api/tou.html',
    publicApisLine: '2680',
    requiresKey: false,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    finalRecipient: 'arXiv.org',
    notes: 'Display preprint badge and version; respect spacing limits.'
  }),
  semantic_scholar: Object.freeze({
    id: 'semantic_scholar',
    aliases: ['s2'],
    name: 'Semantic Scholar',
    kind: 'public_api',
    task: 'references and citations',
    envKeys: ['SEMANTIC_SCHOLAR_API_KEY'],
    docsUrl: 'https://www.semanticscholar.org/product/api',
    publicApisLine: '2730',
    requiresKey: true,
    zeroCostVerified: false,
    publicStoreAllowed: false,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: false,
    ownerLabOnly: true,
    notes: 'Limited route; verify license and quota before enabling.'
  }),
  open_library: Object.freeze({
    id: 'open_library',
    aliases: ['openlibrary'],
    name: 'Open Library',
    kind: 'public_api',
    task: 'book catalog and ISBN',
    envKeys: [],
    docsUrl: 'https://openlibrary.org/developers/api',
    publicApisLine: '481',
    requiresKey: false,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    finalRecipient: 'Internet Archive Open Library',
    notes: 'Low-volume cached lookups with identifying User-Agent.'
  }),
  gutendex: Object.freeze({
    id: 'gutendex',
    aliases: [],
    name: 'Gutendex',
    kind: 'public_api',
    task: 'classic public-domain books',
    envKeys: [],
    docsUrl: 'https://gutendex.com/',
    publicApisLine: '478',
    requiresKey: false,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    finalRecipient: 'Gutendex',
    notes: 'Verify public-domain status in user jurisdiction before redistribution.'
  }),
  wikipedia: Object.freeze({
    id: 'wikipedia',
    aliases: [],
    name: 'Wikipedia',
    kind: 'public_api',
    task: 'topic overview with links',
    envKeys: [],
    docsUrl: 'https://www.mediawiki.org/wiki/API:Main_page',
    publicApisLine: '2515',
    requiresKey: false,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    license: 'CC BY-SA',
    finalRecipient: 'Wikimedia Foundation',
    notes: 'Rate-limit and attribute source; verify scientific claims against primary sources.'
  }),
  wikidata: Object.freeze({
    id: 'wikidata',
    aliases: [],
    name: 'Wikidata',
    kind: 'public_api',
    task: 'Arabic topic entity normalization',
    envKeys: [],
    docsUrl: 'https://www.wikidata.org/wiki/Wikidata:Data_access',
    publicApisLine: '2514',
    requiresKey: false,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    license: 'CC0',
    finalRecipient: 'Wikimedia Foundation',
    notes: 'Public entities only; never link user identity.'
  }),
  artic: Object.freeze({
    id: 'artic',
    aliases: ['art_institute_chicago'],
    name: 'Art Institute of Chicago',
    kind: 'external_media',
    task: 'public-domain art and color challenges',
    envKeys: [],
    docsUrl: 'https://api.artic.edu/docs/',
    publicApisLine: '364',
    requiresKey: false,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    license: 'CC0 (is_public_domain only)',
    finalRecipient: 'Art Institute of Chicago',
    notes: 'Filter strictly to is_public_domain === true and verify image rights.'
  }),
  met_museum: Object.freeze({
    id: 'met_museum',
    aliases: ['met', 'metropolitan_museum'],
    name: 'Metropolitan Museum of Art',
    kind: 'external_media',
    task: 'discover public-domain artworks',
    envKeys: [],
    docsUrl: 'https://metmuseum.github.io/',
    publicApisLine: '387',
    requiresKey: false,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    license: 'CC0 (isPublicDomain only)',
    finalRecipient: 'The Metropolitan Museum of Art',
    notes: 'Filter strictly to isPublicDomain === true with open image.'
  }),
  nasa: Object.freeze({
    id: 'nasa',
    aliases: [],
    name: 'NASA',
    kind: 'external_media',
    task: 'space discovery',
    envKeys: ['NASA_API_KEY'],
    docsUrl: 'https://api.nasa.gov/',
    publicApisLine: '2710',
    requiresKey: true,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    notes: 'Not all APOD images are public domain; check copyright per item.'
  }),
  youtube: Object.freeze({
    id: 'youtube',
    aliases: [],
    name: 'YouTube',
    kind: 'external_media',
    task: 'public video metadata',
    envKeys: ['YOUTUBE_API_KEY'],
    docsUrl: 'https://developers.google.com/youtube/v3/getting-started',
    publicApisLine: '3426',
    requiresKey: true,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    notes: 'Metadata/embed only; never download video or unauthorized transcripts.'
  }),
  libretranslate: Object.freeze({
    id: 'libretranslate',
    aliases: [],
    name: 'LibreTranslate',
    kind: 'local_service',
    task: 'educational translation',
    envKeys: ['LIBRETRANSLATE_URL'],
    docsUrl: 'https://docs.libretranslate.com/',
    publicApisLine: '3139',
    requiresKey: false,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    notes: 'Use local licensed instance only; never send private docs to unknown hosts.'
  }),
  cloudflare_workers_ai: Object.freeze({
    id: 'cloudflare_workers_ai',
    aliases: ['workers_ai'],
    name: 'Cloudflare Workers AI',
    kind: 'ai_cloud',
    task: 'selected server-side models',
    envKeys: ['AI'],
    docsUrl: 'https://developers.cloudflare.com/workers-ai/platform/pricing/',
    publicApisLine: 'extra',
    requiresKey: false,
    zeroCostVerified: false,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    maxNeuronsPerDayFree: 10000,
    finalRecipient: 'Cloudflare Inc.',
    notes: 'Shared 10,000 Neurons/day free ceiling; block if remaining quota or price unknown.'
  }),
  cloudflare_d1: Object.freeze({
    id: 'cloudflare_d1',
    aliases: ['d1'],
    name: 'Cloudflare D1',
    kind: 'sync_infra',
    task: 'optional remote sync database',
    envKeys: ['DB'],
    docsUrl: 'https://developers.cloudflare.com/d1/platform/pricing/',
    publicApisLine: 'extra',
    requiresKey: false,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: true,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    maxReadsPerDayFree: 5_000_000,
    maxWritesPerDayFree: 100_000,
    finalRecipient: 'Cloudflare Inc.',
    notes: 'Free ceiling: 5M rows read, 100k rows written/day; stop before safety margin.'
  }),
  cloudflare_workers: Object.freeze({
    id: 'cloudflare_workers',
    aliases: ['workers'],
    name: 'Workers',
    kind: 'sync_infra',
    task: 'lightweight API proxy',
    envKeys: [],
    docsUrl: 'https://developers.cloudflare.com/workers/platform/limits/',
    publicApisLine: 'extra',
    requiresKey: false,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: true,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    maxPerDayFree: 100_000,
    finalRecipient: 'Cloudflare Inc.',
    notes: '100k req/day Free shared across account; no client secrets.'
  }),
  freellmapi: Object.freeze({
    id: 'freellmapi',
    aliases: [],
    name: 'FreeLLMAPI',
    kind: 'ai_cloud',
    task: 'owner local lab gateway',
    envKeys: ['FREELLMAPI_URL', 'FREELLMAPI_KEY', 'FREELLMAPI_UNIFIED_KEY'],
    docsUrl: 'https://github.com/khaledwalid164-dev/AI-Agent-Bridge',
    publicApisLine: 'extra',
    requiresKey: true,
    zeroCostVerified: false,
    publicStoreAllowed: false,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: false,
    ownerLabOnly: true,
    finalRecipient: 'Owner loopback 127.0.0.1:3131',
    notes: 'Owner lab only; never expose publicly or ship as Worker localhost route.'
  }),
  zai: Object.freeze({
    id: 'zai',
    aliases: ['z_ai'],
    name: 'ZAI',
    kind: 'ai_cloud',
    task: 'legacy code route (suspended)',
    envKeys: ['ZAI_API_KEY'],
    docsUrl: 'https://github.com/khaledwalid164-dev/bloomday/blob/52131c385c8278eae7c34260d76d038181c2f20e/worker/src/ai-engine.mjs#L1268',
    publicApisLine: 'extra',
    requiresKey: true,
    zeroCostVerified: false,
    publicStoreAllowed: false,
    allowsPrivateData: false,
    minorSafe: false,
    commercialAllowed: false,
    ownerLabOnly: true,
    notes: 'Suspended until zero-cost pricing, terms, and retention are verified.'
  }),
  web_push: Object.freeze({
    id: 'web_push',
    aliases: ['webpush'],
    name: 'Web Push',
    kind: 'push_remote',
    task: 'optional browser reminders',
    envKeys: ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'],
    docsUrl: 'https://developer.mozilla.org/en-US/docs/Web/API/Push_API',
    publicApisLine: 'extra',
    requiresKey: true,
    zeroCostVerified: true,
    publicStoreAllowed: true,
    allowsPrivateData: false,
    minorSafe: true,
    commercialAllowed: true,
    ownerLabOnly: false,
    finalRecipient: 'Browser push service (neutral payload only)',
    notes: 'Neutral lock-screen payload only; revoke on permission withdrawal.'
  })
});

export const PROVIDER_COUNT = Object.keys(PROVIDERS).length;

const ALIAS_TO_ID = (() => {
  /** @type {Record<string, string>} */
  const map = {};
  for (const [id, spec] of Object.entries(PROVIDERS)) {
    map[id] = id;
    for (const a of spec.aliases) map[a] = id;
  }
  return Object.freeze(map);
})();

/**
 * 28-capability Plan A -> B -> C -> D (-> ... -> Z) matrix matching 05-Fallbacks.md.
 */
export const CAPABILITY_MATRIX = Object.freeze({
  habit_input: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_rules_ar_en', label: 'AR/EN deterministic parser rules' },
    { plan: 'B', mode: 'local', provider: 'local_previous_unit', label: 'Previous unit suggestion with opt-in' },
    { plan: 'C', mode: 'local', provider: 'local_preview_edit', label: 'Editable quantity/unit preview' },
    { plan: 'D', mode: 'local', provider: 'local_manual_form', label: 'Manual form entry' }
  ]),
  daily_recommendation: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_energy_rules', label: 'Declared energy rules' },
    { plan: 'B', mode: 'local', provider: 'local_preferences', label: 'Approved user preferences' },
    { plan: 'C', mode: 'local', provider: 'local_template', label: 'Local static template' },
    { plan: 'D', mode: 'local', provider: 'local_today_only', label: 'Show today tasks only' }
  ]),
  private_chat: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_on_device_model', label: 'On-device model with session memory' },
    { plan: 'B', mode: 'local', provider: 'local_retrieval', label: 'Local retrieval over selected items' },
    { plan: 'C', mode: 'local', provider: 'local_app_instructions', label: 'Deterministic app guidance' },
    { plan: 'D', mode: 'local', provider: 'local_draft_or_search', label: 'Draft or manual search' }
  ]),
  public_question: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_licensed_model', label: 'Local licensed small model' },
    { plan: 'B', mode: 'public_cloud', provider: 'cloudflare_workers_ai', label: 'Workers AI with verified independent quota' },
    { plan: 'C', mode: 'public_cloud', provider: 'groq', label: 'Eligible Groq with explicit consent' },
    { plan: 'D', mode: 'public_cloud', provider: 'openrouter', label: 'OpenRouter :free pinned route' },
    { plan: 'E', mode: 'public_cloud', provider: 'google_gemini', label: 'Google Gemini (adult_18_plus + public only)' },
    { plan: 'Z', mode: 'local', provider: 'local_snippets_or_wait', label: 'Cached snippets or wait option' }
  ]),
  app_support: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_feature_registry', label: 'Feature & UI element registry' },
    { plan: 'B', mode: 'local', provider: 'local_release_guide', label: 'Release guide search' },
    { plan: 'C', mode: 'local', provider: 'local_step_by_step', label: 'Step-by-step walkthrough' },
    { plan: 'D', mode: 'local', provider: 'local_redacted_issue', label: 'Copy redacted issue summary' }
  ]),
  read_pdf: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_pdfjs_text', label: 'PDF.js text layer' },
    { plan: 'B', mode: 'local', provider: 'local_ocr', label: 'Local OCR for weak pages' },
    { plan: 'C', mode: 'local', provider: 'local_page_range', label: 'Select page range or alternate file' },
    { plan: 'D', mode: 'local', provider: 'local_paste_snippet', label: 'Paste snippet with reference' }
  ]),
  office_docs: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_format_parser', label: 'Local typed format parser' },
    { plan: 'B', mode: 'local', provider: 'local_safe_convert', label: 'Safe local copy conversion' },
    { plan: 'C', mode: 'local', provider: 'local_export_pdf_csv', label: 'Optional PDF/CSV export' },
    { plan: 'D', mode: 'local', provider: 'local_keep_original', label: 'Keep original and mark unsupported' }
  ]),
  images_diagrams: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_ocr', label: 'Local OCR' },
    { plan: 'B', mode: 'local', provider: 'local_vision_model', label: 'Local vision model when feasible' },
    { plan: 'C', mode: 'local', provider: 'local_manual_caption', label: 'Manual caption edit' },
    { plan: 'D', mode: 'local', provider: 'local_attach_only', label: 'Attach image without interpretation' }
  ]),
  user_video: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_subtitles', label: 'Subtitle track extraction' },
    { plan: 'B', mode: 'local', provider: 'local_audio_transcribe', label: 'Local audio transcription' },
    { plan: 'C', mode: 'local', provider: 'local_frame_samples', label: 'Timestamped frame sampling' },
    { plan: 'D', mode: 'local', provider: 'local_title_index', label: 'Title-only index with notice' }
  ]),
  web_link: Object.freeze([
    { plan: 'A', mode: 'public_cloud', provider: 'public_link_preview', label: 'Approved public text after preview' },
    { plan: 'B', mode: 'public_cloud', provider: 'public_official_metadata', label: 'Official metadata only' },
    { plan: 'C', mode: 'local', provider: 'local_user_file', label: 'User-provided copy' },
    { plan: 'D', mode: 'local', provider: 'local_bookmark_only', label: 'Save link without claiming read' }
  ]),
  notebook_search: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_hybrid_search', label: 'Local lexical + semantic search' },
    { plan: 'B', mode: 'local', provider: 'local_lexical_search', label: 'Local lexical search' },
    { plan: 'C', mode: 'local', provider: 'local_exact_page_search', label: 'Exact literal page search' },
    { plan: 'D', mode: 'local', provider: 'local_no_evidence', label: 'Honest no-evidence notice' }
  ]),
  grounded_answer: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_constrained_gen', label: 'Local passage-constrained answer' },
    { plan: 'B', mode: 'local', provider: 'local_direct_extract', label: 'Direct passage extraction' },
    { plan: 'C', mode: 'local', provider: 'local_match_highlights', label: 'Highlight matching spans' },
    { plan: 'D', mode: 'local', provider: 'local_ungrounded_refusal', label: 'No verified answer notice' }
  ]),
  research_papers: Object.freeze([
    { plan: 'A', mode: 'public_cloud', provider: 'crossref', label: 'Crossref metadata search' },
    { plan: 'B', mode: 'public_cloud', provider: 'openalex', label: 'OpenAlex metadata search' },
    { plan: 'C', mode: 'public_cloud', provider: 'europe_pmc', label: 'Europe PMC life sciences' },
    { plan: 'D', mode: 'public_cloud', provider: 'arxiv', label: 'arXiv preprints' },
    { plan: 'Z', mode: 'local', provider: 'local_references', label: 'Local reference library' }
  ]),
  books_titles: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_book_index', label: 'Local document/book index' },
    { plan: 'B', mode: 'public_cloud', provider: 'open_library', label: 'Open Library catalog' },
    { plan: 'C', mode: 'public_cloud', provider: 'gutendex', label: 'Gutendex public-domain classics' },
    { plan: 'D', mode: 'local', provider: 'local_manual_isbn', label: 'Manual ISBN/title entry' }
  ]),
  general_search: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_cached_content', label: 'Local saved content' },
    { plan: 'B', mode: 'public_cloud', provider: 'wikipedia', label: 'Wikipedia summary API' },
    { plan: 'C', mode: 'public_cloud', provider: 'wikidata', label: 'Wikidata entity normalization' },
    { plan: 'Z', mode: 'local', provider: 'local_pause_no_hallucination', label: 'Pause search without inventing links' }
  ]),
  translate_snippet: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_language_pack', label: 'Local language pack' },
    { plan: 'B', mode: 'local', provider: 'libretranslate', label: 'Local LibreTranslate instance' },
    { plan: 'C', mode: 'local', provider: 'local_dictionary', label: 'Local glossary/dictionary' },
    { plan: 'D', mode: 'local', provider: 'local_keep_original', label: 'Keep original text' }
  ]),
  speech_to_text: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_offline_stt', label: 'Offline installed STT' },
    { plan: 'B', mode: 'local', provider: 'local_whisper_cpp', label: 'Local whisper.cpp' },
    { plan: 'C', mode: 'local', provider: 'local_sherpa_onnx', label: 'Local sherpa-onnx' },
    { plan: 'D', mode: 'public_cloud', provider: 'groq', label: 'Groq Whisper (public/opt-in only)' },
    { plan: 'Z', mode: 'local', provider: 'local_editable_text', label: 'Editable manual text input' }
  ]),
  text_to_speech: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_ar_tts', label: 'Offline installed Arabic voice' },
    { plan: 'B', mode: 'local', provider: 'local_licensed_tts', label: 'Local licensed TTS model' },
    { plan: 'C', mode: 'local', provider: 'local_alt_voice', label: 'User-tested fallback local voice' },
    { plan: 'D', mode: 'local', provider: 'local_large_text_copy', label: 'Large readable text with copy button' }
  ]),
  calories_nutrients: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_usda_snapshot', label: 'Local USDA snapshot' },
    { plan: 'B', mode: 'local', provider: 'local_manual_label', label: 'Manually verified package label' },
    { plan: 'C', mode: 'public_cloud', provider: 'fooddata_central', label: 'FDC API generic public food name' },
    { plan: 'D', mode: 'local', provider: 'local_unknown_nutrition', label: 'Explicit unknown value' }
  ]),
  barcode_lookup: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_private_barcode', label: 'Local private product log' },
    { plan: 'B', mode: 'public_cloud', provider: 'open_food_facts', label: 'Open Food Facts barcode digits only' },
    { plan: 'C', mode: 'local', provider: 'local_manual_label', label: 'Manual label input' },
    { plan: 'D', mode: 'local', provider: 'local_save_uncounted', label: 'Save meal without account' }
  ]),
  recipe_suggestions: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_reviewed_recipes', label: 'Locally reviewed recipes' },
    { plan: 'B', mode: 'local', provider: 'local_favorites', label: 'Compatible local favorites' },
    { plan: 'C', mode: 'local', provider: 'local_ingredient_filter', label: 'Filter by available ingredients' },
    { plan: 'D', mode: 'local', provider: 'local_blank_recipe', label: 'Blank recipe editor' }
  ]),
  art_hobbies: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_bundled_gallery', label: 'Bundled rights-cleared gallery' },
    { plan: 'B', mode: 'public_cloud', provider: 'artic', label: 'Art Institute of Chicago (CC0 only)' },
    { plan: 'C', mode: 'public_cloud', provider: 'met_museum', label: 'The Met (isPublicDomain only)' },
    { plan: 'D', mode: 'local', provider: 'local_offline_activity', label: 'Offline original activity' }
  ]),
  public_holidays: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_user_schedule', label: 'User-defined schedule' },
    { plan: 'B', mode: 'public_cloud', provider: 'nager_date', label: 'Nager.Date country + year only' },
    { plan: 'C', mode: 'local', provider: 'local_imported_ics', label: 'Imported local ICS calendar' },
    { plan: 'D', mode: 'local', provider: 'local_manual_date', label: 'Manual date entry' }
  ]),
  optional_weather: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_weather_cache', label: 'Valid cached city forecast' },
    { plan: 'B', mode: 'public_cloud', provider: 'open_meteo', label: 'Open-Meteo non-commercial city-level' },
    { plan: 'C', mode: 'local', provider: 'local_user_weather', label: 'User-described weather' },
    { plan: 'D', mode: 'local', provider: 'local_hide_weather_card', label: 'Hide weather card cleanly' }
  ]),
  regular_reminder: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_device_alarm', label: 'Device local notification' },
    { plan: 'B', mode: 'public_cloud', provider: 'web_push', label: 'Web Push neutral payload fallback' },
    { plan: 'C', mode: 'local', provider: 'local_ics_export', label: 'Optional ICS calendar export' },
    { plan: 'D', mode: 'local', provider: 'local_in_app_schedule', label: 'In-app schedule list' }
  ]),
  sync_state: Object.freeze([
    { plan: 'A', mode: 'public_cloud', provider: 'cloudflare_d1', label: 'Small idempotent op-log with ACK' },
    { plan: 'B', mode: 'local', provider: 'local_outbox_retry', label: 'Local outbox queue & safe retry' },
    { plan: 'C', mode: 'local', provider: 'local_encrypted_export', label: 'Optional protected file transfer' },
    { plan: 'D', mode: 'local', provider: 'local_device_only', label: 'Keep on device with clear status' }
  ]),
  app_update: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_verified_update', label: 'Store update or signed PWA release' },
    { plan: 'B', mode: 'local', provider: 'local_last_good_cache', label: 'Reopen last verified good cache' },
    { plan: 'C', mode: 'local', provider: 'local_readonly_export', label: 'Read-only + export mode' },
    { plan: 'D', mode: 'local', provider: 'local_halt_migration', label: 'Halt migration & preserve source' }
  ]),
  missing_image: Object.freeze([
    { plan: 'A', mode: 'local', provider: 'local_alt_asset', label: 'Matching local bundled asset' },
    { plan: 'B', mode: 'local', provider: 'local_licensed_alt', label: 'Licensed substitute asset' },
    { plan: 'C', mode: 'local', provider: 'local_brand_icon', label: 'Brand icon placeholder' },
    { plan: 'D', mode: 'local', provider: 'local_text_alt', label: 'Descriptive text fallback' }
  ])
});

export const CAPABILITY_COUNT = Object.keys(CAPABILITY_MATRIX).length;

/**
 * Normalize provider alias to canonical registry key.
 * @param {string} provider
 * @returns {string}
 */
export function normalizeProviderId(provider) {
  const key = String(provider || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (key.startsWith('local_')) return key;
  return ALIAS_TO_ID[key] || key;
}

/**
 * Fail-closed boolean parser: malformed or missing values always return fallback.
 * @param {unknown} value
 * @param {boolean} fallback
 * @returns {boolean}
 */
export function parseStrictBoolean(value, fallback) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const norm = value.trim().toLowerCase();
    if (norm === 'true' || norm === '1' || norm === 'yes') return true;
    if (norm === 'false' || norm === '0' || norm === 'no') return false;
  }
  return Boolean(fallback);
}

/**
 * Fail-closed numeric parser: malformed/negative/missing values always return fallback.
 * @param {unknown} value
 * @param {number} fallback
 * @returns {number}
 */
export function parseStrictNumber(value, fallback) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

/**
 * Unknown or missing dataClass strictly defaults to 'private'.
 * @param {unknown} dataClass
 * @returns {DataClass}
 */
export function normalizeDataClass(dataClass) {
  return String(dataClass || '').trim().toLowerCase() === 'public' ? 'public' : 'private';
}

/**
 * Unknown, missing, mixed, or <18 audienceAge strictly defaults to 'minor_or_unknown'.
 * @param {unknown} audienceAge
 * @returns {AudienceAge}
 */
export function normalizeAudienceAge(audienceAge) {
  if (typeof audienceAge === 'number') {
    return Number.isFinite(audienceAge) && audienceAge >= 18 ? 'adult_18_plus' : 'minor_or_unknown';
  }
  const s = String(audienceAge || '').trim().toLowerCase();
  if (s === 'adult_18_plus' || s === 'adult' || s === '18+' || s === '18_plus' || s === 'verified_18_plus') {
    return 'adult_18_plus';
  }
  if (/^\d{1,3}$/.test(s) && Number(s) >= 18) return 'adult_18_plus';
  return 'minor_or_unknown';
}

/**
 * Merge runtime env + explicit flags under fail-closed defaults from 05-Fallbacks.md.
 * @param {Record<string, any>} [env]
 * @param {Record<string, any>} [flags]
 */
export function resolvePolicyFlags(env = {}, flags = {}) {
  const src = { ...(env || {}), ...(flags || {}) };
  const allowBilling = parseStrictBoolean(src.BLOOM_ALLOW_BILLING, POLICY_FLAG_DEFAULTS.BLOOM_ALLOW_BILLING);
  return {
    BLOOM_LOCAL_ONLY: parseStrictBoolean(src.BLOOM_LOCAL_ONLY, POLICY_FLAG_DEFAULTS.BLOOM_LOCAL_ONLY),
    BLOOM_AI_CLOUD: parseStrictBoolean(src.BLOOM_AI_CLOUD, POLICY_FLAG_DEFAULTS.BLOOM_AI_CLOUD),
    BLOOM_BRIDGE_DISPATCH: parseStrictBoolean(src.BLOOM_BRIDGE_DISPATCH, POLICY_FLAG_DEFAULTS.BLOOM_BRIDGE_DISPATCH),
    BLOOM_SYNC_REMOTE: parseStrictBoolean(src.BLOOM_SYNC_REMOTE, POLICY_FLAG_DEFAULTS.BLOOM_SYNC_REMOTE),
    BLOOM_EXTERNAL_MEDIA: parseStrictBoolean(src.BLOOM_EXTERNAL_MEDIA, POLICY_FLAG_DEFAULTS.BLOOM_EXTERNAL_MEDIA),
    BLOOM_PUSH_REMOTE: parseStrictBoolean(src.BLOOM_PUSH_REMOTE, POLICY_FLAG_DEFAULTS.BLOOM_PUSH_REMOTE),
    BLOOM_ALLOW_BILLING: allowBilling,
    BLOOM_MAX_USD: allowBilling ? Math.max(0, parseStrictNumber(src.BLOOM_MAX_USD, POLICY_FLAG_DEFAULTS.BLOOM_MAX_USD)) : 0,
    BLOOM_SENSITIVE_SYNC: parseStrictBoolean(src.BLOOM_SENSITIVE_SYNC, POLICY_FLAG_DEFAULTS.BLOOM_SENSITIVE_SYNC),
    BLOOM_PROFILE_MEMORY: String(src.BLOOM_PROFILE_MEMORY || POLICY_FLAG_DEFAULTS.BLOOM_PROFILE_MEMORY).trim().toLowerCase() === 'off'
      ? 'off'
      : 'opt_in'
  };
}

const SENSITIVE_SYNC_DOMAINS = new Set(['faith', 'religion', 'cycle', 'wellness', 'finance', 'private_chat']);
const SAFE_SYNC_DOMAINS = new Set(['study', 'recipes', 'planning', 'hobbies', 'habits', 'tasks', 'notes', 'public']);

/** @param {string} rawUrl */
function isLoopbackServiceUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '[::1]' || host === '::1';
  } catch {
    return false;
  }
}

/**
 * BD-06 strict Age, Privacy, Store-Distribution & Zero-Billing Eligibility Gate.
 * @param {{
 *   provider: string,
 *   dataClass?: unknown,
 *   audienceAge?: unknown,
 *   flags?: Record<string, any>,
 *   env?: Record<string, any>,
 *   distributionMode?: DistributionMode,
 *   commercial?: boolean,
 *   domain?: string,
 *   syncDomain?: string,
 *   consent?: Record<string, any> | null
 * }} input
 */
export function checkProviderEligibility({
  provider,
  dataClass,
  audienceAge,
  flags = {},
  env = {},
  distributionMode = 'public_store',
  commercial = false,
  domain,
  syncDomain,
  consent
}) {
  const id = normalizeProviderId(provider);
  const effectiveDataClass = normalizeDataClass(dataClass ?? flags?.dataClass ?? env?.BLOOM_DATA_CLASS);
  const effectiveAudienceAge = normalizeAudienceAge(audienceAge ?? flags?.audienceAge ?? env?.BLOOM_AUDIENCE_AGE);
  const effectiveFlags = resolvePolicyFlags(env, flags);
  /** @type {string[]} */
  const reasons = [];

  // Pure local capabilities are always allowed regardless of network/key flags.
  if (id.startsWith('local_')) {
    return {
      allowed: true,
      provider: id,
      mode: /** @type {ExecutionMode} */ ('local'),
      reasons: [],
      effectiveDataClass,
      effectiveAudienceAge,
      zeroCostVerified: true,
      flags: effectiveFlags
    };
  }

  const spec = /** @type {Record<string, any>} */ (PROVIDERS)[id];
  if (!spec) {
    return {
      allowed: false,
      provider: id,
      mode: /** @type {ExecutionMode} */ ('blocked'),
      reasons: ['unknown_provider'],
      effectiveDataClass,
      effectiveAudienceAge,
      zeroCostVerified: false,
      flags: effectiveFlags
    };
  }

  // Local service (e.g. local LibreTranslate) requires explicit verification + loopback URL.
  if (spec.kind === 'local_service') {
    const localReasons = [];
    if (flags?.localInstanceVerified !== true) {
      localReasons.push('unverified_local_translation_instance');
    }
    const localUrl = flags?.localInstanceUrl ?? flags?.LIBRETRANSLATE_URL ?? env?.LIBRETRANSLATE_URL ?? '';
    if (!isLoopbackServiceUrl(localUrl)) {
      localReasons.push('non_loopback_local_service_url');
    }
    const allowedLocal = localReasons.length === 0;
    return {
      allowed: allowedLocal,
      provider: id,
      mode: /** @type {ExecutionMode} */ (allowedLocal ? 'local' : 'blocked'),
      reasons: localReasons,
      effectiveDataClass,
      effectiveAudienceAge,
      zeroCostVerified: true,
      flags: effectiveFlags
    };
  }

  // Hard rule: Google Gemini blocked globally for minor/unknown audience OR non-public data.
  if (id === 'google_gemini') {
    if (effectiveAudienceAge !== 'adult_18_plus') reasons.push('gemini_blocked_minor_or_unknown_audience');
    if (effectiveDataClass !== 'public') reasons.push('gemini_blocked_non_public_data');
  }

  // Hard rule: suspended/paid/membership-gated providers blocked in public store distribution.
  if (distributionMode === 'public_store' && !spec.publicStoreAllowed) {
    reasons.push('blocked_public_store_unverified_terms');
  }
  if (id === 'zai' || id === 'themealdb' || id === 'edamam_recipes' || id === 'edamam_nutrition' || id === 'spoonacular') {
    if (!spec.zeroCostVerified && distributionMode !== 'internal_dev') {
      reasons.push('provider_terms_or_zero_cost_unverified');
    }
  }
  if (spec.ownerLabOnly && distributionMode !== 'owner_lab' && distributionMode !== 'internal_dev') {
    reasons.push('owner_lab_only_provider');
  }
  if (commercial && !spec.commercialAllowed) {
    reasons.push('non_commercial_free_tier_only');
  }

  // Master local-only kill switch blocks ALL external network providers.
  if (effectiveFlags.BLOOM_LOCAL_ONLY) {
    reasons.push('bloom_local_only_enabled');
  }

  // Per-surface kill switches.
  if (spec.kind === 'ai_cloud' && !effectiveFlags.BLOOM_AI_CLOUD) {
    reasons.push('bloom_ai_cloud_disabled');
  }
  if ((spec.kind === 'external_media' || id === 'open_meteo') && !effectiveFlags.BLOOM_EXTERNAL_MEDIA) {
    reasons.push('bloom_external_media_disabled');
  }
  const effectiveConsent = consent ?? flags?.consent ?? null;
  if (id === 'open_meteo') {
    const hasWeatherConsent = Boolean(
      effectiveConsent &&
      typeof effectiveConsent === 'object' &&
      (effectiveConsent.publicResearch === true || effectiveConsent.weather === true || effectiveConsent.externalMedia === true)
    );
    if (!hasWeatherConsent) {
      reasons.push('explicit_weather_consent_required');
    }
  }
  if (spec.kind === 'push_remote' && !effectiveFlags.BLOOM_PUSH_REMOTE) {
    reasons.push('bloom_push_remote_disabled');
  }
  if (spec.kind === 'sync_infra') {
    if (!effectiveFlags.BLOOM_SYNC_REMOTE) {
      reasons.push('bloom_sync_remote_disabled');
    }
    const rawDomain = domain ?? syncDomain ?? flags?.domain ?? flags?.syncDomain ?? flags?.category ?? '';
    const reqDomain = String(rawDomain || '').trim().toLowerCase().replace(/-/g, '_');
    if (reqDomain === 'faith' || reqDomain === 'religion') {
      reasons.push('faith_never_outbound');
    } else if (SENSITIVE_SYNC_DOMAINS.has(reqDomain)) {
      if (!effectiveFlags.BLOOM_SENSITIVE_SYNC) {
        reasons.push('bloom_sensitive_sync_disabled');
      }
      const permittedScopes = Array.isArray(flags?.allowedSyncDomains)
        ? flags.allowedSyncDomains.map(d => String(d).trim().toLowerCase().replace(/-/g, '_'))
        : Array.isArray(effectiveConsent?.syncDomains)
          ? effectiveConsent.syncDomains.map(/** @param {unknown} d */ d => String(d).trim().toLowerCase().replace(/-/g, '_'))
          : [];
      const hasDomainConsent =
        permittedScopes.includes(reqDomain) ||
        (reqDomain === 'cycle' && (effectiveConsent?.shareCycle === true || effectiveConsent?.cycle === true)) ||
        (reqDomain === 'wellness' && (effectiveConsent?.shareCycle === true || effectiveConsent?.wellness === true)) ||
        (reqDomain === 'finance' && (effectiveConsent?.finance === true || effectiveConsent?.shareFinance === true)) ||
        (reqDomain === 'private_chat' && (effectiveConsent?.shareChat === true || effectiveConsent?.privateChat === true));
      if (!hasDomainConsent) {
        reasons.push(`sensitive_domain_not_permitted:${reqDomain}`);
      }
    } else if (effectiveDataClass !== 'public' && !SAFE_SYNC_DOMAINS.has(reqDomain) && !effectiveFlags.BLOOM_SENSITIVE_SYNC) {
      reasons.push('bloom_sensitive_sync_disabled');
    }
  }

  // Non-public data cannot go to free external providers unless explicitly marked allowsPrivateData.
  if (effectiveDataClass !== 'public' && !spec.allowsPrivateData) {
    reasons.push('non_public_data_blocked_for_provider');
  }

  // Zero-billing ceiling gate.
  if ((!effectiveFlags.BLOOM_ALLOW_BILLING || effectiveFlags.BLOOM_MAX_USD <= 0) && !spec.zeroCostVerified) {
    reasons.push('no_verified_zero_billing_route');
  }
  if (effectiveFlags.BLOOM_ALLOW_BILLING && effectiveFlags.BLOOM_MAX_USD <= 0) {
    reasons.push('billing_enabled_with_zero_max_usd');
  }

  const dedupedReasons = [...new Set(reasons)];
  return {
    allowed: dedupedReasons.length === 0,
    provider: id,
    mode: /** @type {ExecutionMode} */ (dedupedReasons.length === 0 ? 'public_cloud' : 'blocked'),
    reasons: dedupedReasons,
    effectiveDataClass,
    effectiveAudienceAge,
    zeroCostVerified: Boolean(spec.zeroCostVerified),
    flags: effectiveFlags
  };
}

/**
 * Generate a redacted eligibility audit report across all 34 providers (zero user data).
 * @param {{ dataClass?: unknown, audienceAge?: unknown, flags?: Record<string, any>, env?: Record<string, any>, distributionMode?: DistributionMode }} [opts]
 */
export function buildEligibilityReport(opts = {}) {
  const allowed = [];
  const blocked = [];
  for (const id of Object.keys(PROVIDERS)) {
    const decision = checkProviderEligibility({ ...opts, provider: id });
    if (decision.allowed) allowed.push({ provider: id, mode: decision.mode, zeroCostVerified: decision.zeroCostVerified });
    else blocked.push({ provider: id, reasons: decision.reasons });
  }
  return {
    providerCount: PROVIDER_COUNT,
    capabilityCount: CAPABILITY_COUNT,
    allowed,
    blocked
  };
}

/**
 * Parse Retry-After header (seconds or HTTP-date) bounded to maxRetryAfterMs.
 * @param {any} headers
 * @param {number} [nowMs]
 * @param {number} [maxMs]
 * @returns {number}
 */
export function parseRetryAfterMs(headers, nowMs = Date.now(), maxMs = RETRY_POLICY.maxRetryAfterMs) {
  if (!headers) return 0;
  let raw = '';
  if (typeof headers.get === 'function') raw = String(headers.get('retry-after') || headers.get('Retry-After') || '');
  else if (typeof headers === 'object') raw = String(headers['retry-after'] || headers['Retry-After'] || '');
  raw = raw.trim();
  if (!raw) return 0;
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    return Math.min(maxMs, Math.max(0, Math.round(Number(raw) * 1000)));
  }
  const ts = Date.parse(raw);
  if (Number.isFinite(ts)) {
    return Math.min(maxMs, Math.max(0, ts - nowMs));
  }
  return 0;
}

/**
 * X11 HTTP status classification.
 * - 401/403: auth_halt -> 0 retries on that provider, mark degraded immediately.
 * - 429: rate_limit -> respect bounded Retry-After, move to next eligible plan.
 * - 5xx: transient_5xx -> bounded exponential backoff + jitter, breaker after 3 failures in 2 min.
 * @param {number} status
 * @param {any} [headers]
 * @param {number} [nowMs]
 */
export function classifyHttpError(status, headers = null, nowMs = Date.now()) {
  const code = Number(status || 0);
  if (code >= 200 && code < 300) {
    return { kind: 'ok', status: code, retryableSameProvider: false, tryNextPlan: false, retryAfterMs: 0, markDegraded: false };
  }
  if (code === 401 || code === 403) {
    return { kind: 'auth_halt', status: code, retryableSameProvider: false, tryNextPlan: true, retryAfterMs: 0, markDegraded: true };
  }
  if (code === 429) {
    const retryAfterMs = parseRetryAfterMs(headers, nowMs) || 5000;
    return { kind: 'rate_limit', status: code, retryableSameProvider: false, tryNextPlan: true, retryAfterMs, markDegraded: false };
  }
  if (code === 400 || code === 413 || code === 422) {
    return { kind: 'client_error', status: code, retryableSameProvider: false, tryNextPlan: false, retryAfterMs: 0, markDegraded: false };
  }
  if (code >= 500 || code === 0) {
    return { kind: 'transient_5xx', status: code, retryableSameProvider: true, tryNextPlan: true, retryAfterMs: 0, markDegraded: false };
  }
  return { kind: 'other_error', status: code, retryableSameProvider: false, tryNextPlan: true, retryAfterMs: 0, markDegraded: false };
}

/**
 * Per-provider circuit breaker with 401/403 immediate halt, 429 Retry-After cooldown,
 * and 3-failures-in-2-minutes 5xx breaker + single cooldown probe.
 * @param {Partial<typeof RETRY_POLICY>} [opts]
 */
export function createCircuitBreaker(opts = {}) {
  const threshold = opts.circuitFailureThreshold ?? RETRY_POLICY.circuitFailureThreshold;
  const windowMs = opts.circuitWindowMs ?? RETRY_POLICY.circuitWindowMs;
  const cooldownMs = opts.circuitCooldownMs ?? RETRY_POLICY.circuitCooldownMs;
  /** @type {Map<string, { halted: boolean, degradedReason: string, cooldownUntil: number, openUntil: number, halfOpenProbeInFlight: boolean, failures: number[] }>} */
  const state = new Map();

  /** @param {string} provider */
  const ensure = (provider) => {
    const id = normalizeProviderId(provider);
    let rec = state.get(id);
    if (!rec) {
      rec = { halted: false, degradedReason: '', cooldownUntil: 0, openUntil: 0, halfOpenProbeInFlight: false, failures: [] };
      state.set(id, rec);
    }
    return { id, rec };
  };

  return {
    /** @param {string} provider */
    canAttempt(provider, nowMs = Date.now()) {
      const { rec } = ensure(provider);
      if (rec.halted) return { ok: false, reason: `halted:${rec.degradedReason || 'auth'}` };
      if (rec.cooldownUntil > nowMs) return { ok: false, reason: `rate_limit_cooldown:${rec.cooldownUntil - nowMs}ms` };
      if (rec.openUntil > nowMs) return { ok: false, reason: `circuit_open:${rec.openUntil - nowMs}ms` };
      if (rec.openUntil > 0 && rec.openUntil <= nowMs) {
        if (rec.halfOpenProbeInFlight) return { ok: false, reason: 'circuit_probe_in_flight' };
        rec.halfOpenProbeInFlight = true;
        return { ok: true, probe: true, reason: '' };
      }
      return { ok: true, probe: false, reason: '' };
    },
    /** @param {string} provider
     * @param {number} status */
    recordAuthFailure(provider, status) {
      const { rec } = ensure(provider);
      rec.halted = true;
      rec.degradedReason = `http_${status}`;
      rec.halfOpenProbeInFlight = false;
    },
    /** @param {string} provider
     * @param {number} retryAfterMs */
    recordRateLimit(provider, retryAfterMs, nowMs = Date.now()) {
      const { rec } = ensure(provider);
      const bounded = Math.min(RETRY_POLICY.maxRetryAfterMs, Math.max(0, Number(retryAfterMs) || 5000));
      rec.cooldownUntil = Math.max(rec.cooldownUntil, nowMs + bounded);
      rec.halfOpenProbeInFlight = false;
    },
    /** @param {string} provider */
    recordFailure(provider, nowMs = Date.now()) {
      const { rec } = ensure(provider);
      rec.halfOpenProbeInFlight = false;
      rec.failures = rec.failures.filter(ts => nowMs - ts <= windowMs);
      rec.failures.push(nowMs);
      if (rec.failures.length >= threshold) {
        rec.openUntil = nowMs + cooldownMs;
        return { opened: true, failuresInWindow: rec.failures.length, openUntil: rec.openUntil };
      }
      return { opened: false, failuresInWindow: rec.failures.length, openUntil: rec.openUntil };
    },
    /** @param {string} provider */
    recordSuccess(provider) {
      const { rec } = ensure(provider);
      rec.failures = [];
      rec.openUntil = 0;
      rec.cooldownUntil = 0;
      rec.halfOpenProbeInFlight = false;
    },
    /** @param {string} provider */
    isDegraded(provider) {
      const { rec } = ensure(provider);
      return rec.halted || rec.openUntil > 0;
    },
    snapshot() {
      /** @type {Record<string, any>} */
      const out = {};
      for (const [id, rec] of state.entries()) {
        out[id] = {
          halted: rec.halted,
          degradedReason: rec.degradedReason,
          cooldownUntil: rec.cooldownUntil,
          openUntil: rec.openUntil,
          recentFailures: rec.failures.length
        };
      }
      return out;
    }
  };
}

/**
 * Atomic worst-case budget guard (05-Fallbacks.md decision #4).
 * Reserves estimated worst-case cost BEFORE any external call is dispatched.
 * @param {{ maxUsd?: number, allowBilling?: boolean, maxDailyRequests?: number }} [opts]
 */
export function createBudgetGuard({ maxUsd = 0, allowBilling = false, maxDailyRequests = 1000 } = {}) {
  const safeAllowBilling = parseStrictBoolean(allowBilling, false);
  const safeMaxUsd = safeAllowBilling ? Math.max(0, parseStrictNumber(maxUsd, 0)) : 0;
  const safeMaxDaily = Math.max(0, Math.floor(parseStrictNumber(maxDailyRequests, 1000)));
  let spentUsd = 0;
  let reservedUsd = 0;
  /** @type {Map<string, number>} */
  const dailyCounts = new Map();
  let seq = 0;
  /** @type {Map<string, { dayKey: string, amountUsd: number, units: number, settled: boolean }>} */
  const active = new Map();

  return {
    /** @param {{ provider: string, estimatedWorstCaseUsd?: number, units?: number, dayKey?: string }} request */
    reserve({ provider, estimatedWorstCaseUsd = 0, units = 1, dayKey = new Date().toISOString().slice(0, 10) }) {
      const cost = Math.max(0, parseStrictNumber(estimatedWorstCaseUsd, 0));
      const reqUnits = Math.max(1, Math.floor(parseStrictNumber(units, 1)));
      const id = normalizeProviderId(provider);
      const spec = /** @type {Record<string, any>} */ (PROVIDERS)[id];
      const usedToday = dailyCounts.get(dayKey) || 0;

      if (usedToday + reqUnits > safeMaxDaily) {
        return { ok: false, token: '', reason: 'daily_request_ceiling_reached' };
      }
      if (!safeAllowBilling && cost > 0) {
        return { ok: false, token: '', reason: 'billing_disabled_nonzero_cost' };
      }
      if (spentUsd + reservedUsd + cost > safeMaxUsd) {
        return { ok: false, token: '', reason: 'max_usd_ceiling_exceeded' };
      }
      if ((!safeAllowBilling || safeMaxUsd <= 0) && spec && !spec.zeroCostVerified) {
        return { ok: false, token: '', reason: 'unverified_zero_cost_provider' };
      }

      const token = `bud_${++seq}`;
      reservedUsd += cost;
      dailyCounts.set(dayKey, usedToday + reqUnits);
      active.set(token, { dayKey, amountUsd: cost, units: reqUnits, settled: false });
      return { ok: true, token, reason: '' };
    },
    /** @param {string} token
     * @param {number} [actualUsd] */
    commit(token, actualUsd) {
      const rec = active.get(token);
      if (!rec || rec.settled) return;
      rec.settled = true;
      reservedUsd = Math.max(0, reservedUsd - rec.amountUsd);
      spentUsd += actualUsd == null ? rec.amountUsd : Math.max(0, parseStrictNumber(actualUsd, 0));
      active.delete(token);
    },
    /** @param {string} token */
    release(token) {
      const rec = active.get(token);
      if (!rec || rec.settled) return;
      rec.settled = true;
      reservedUsd = Math.max(0, reservedUsd - rec.amountUsd);
      const prev = dailyCounts.get(rec.dayKey) || 0;
      dailyCounts.set(rec.dayKey, Math.max(0, prev - rec.units));
      active.delete(token);
    },
    stats() {
      return { spentUsd, reservedUsd, maxUsd: safeMaxUsd, allowBilling: safeAllowBilling, maxDailyRequests: safeMaxDaily, dailyCounts: Object.fromEntries(dailyCounts) };
    }
  };
}

/** @param {number} attemptIndex */
function boundedBackoffWithJitter(attemptIndex, baseMs = RETRY_POLICY.baseBackoffMs, maxJitterMs = RETRY_POLICY.maxJitterMs) {
  const exp = Math.min(2000, baseMs * Math.pow(2, attemptIndex));
  const jitter = Math.floor(Math.random() * maxJitterMs);
  return exp + jitter;
}

/**
 * Execute a capability through its Plan A -> B -> C -> D -> ... -> Z matrix with
 * strict BD-06 eligibility gates, atomic budget reservation, X11 error policy,
 * circuit breaker, and transparent provenance metadata.
 * @param {{
 *   capability: string,
 *   payload?: any,
 *   plans?: Array<{ plan: string, mode: 'local'|'public_cloud', provider: string, label?: string }>,
 *   dataClass?: unknown,
 *   audienceAge?: unknown,
 *   flags?: Record<string, any>,
 *   env?: Record<string, any>,
 *   distributionMode?: DistributionMode,
 *   commercial?: boolean,
 *   domain?: string,
 *   syncDomain?: string,
 *   consent?: Record<string, any> | null,
 *   transport?: (step: { plan: string, mode: 'local'|'public_cloud', provider: string, payload: any, timeoutMs: number, signal?: AbortSignal }) => Promise<any>,
 *   budget?: ReturnType<typeof createBudgetGuard>,
 *   circuitBreaker?: ReturnType<typeof createCircuitBreaker>,
 *   estimatedWorstCaseUsd?: number,
 *   maxExternalAttempts?: number,
 *   interactive?: boolean,
 *   now?: () => number,
 *   sleepFn?: (ms: number) => Promise<void>
 * }} input
 */
export async function executeWithPlanAZ({
  capability,
  payload = {},
  plans = undefined,
  dataClass,
  audienceAge,
  flags = {},
  env = {},
  distributionMode = 'public_store',
  commercial = false,
  domain,
  syncDomain,
  consent,
  transport,
  budget,
  circuitBreaker,
  estimatedWorstCaseUsd = 0,
  maxExternalAttempts = RETRY_POLICY.maxExternalAttempts,
  interactive = true,
  now = () => Date.now(),
  sleepFn = (ms) => new Promise(resolve => setTimeout(resolve, Math.min(ms, 250)))
}) {
  const startMs = now();
  const matrix = plans || /** @type {Record<string, any>} */ (CAPABILITY_MATRIX)[capability];
  if (!Array.isArray(matrix) || matrix.length === 0) {
    return {
      ok: false,
      result: null,
      planUsed: null,
      provider: null,
      mode: /** @type {ExecutionMode} */ ('local'),
      howPrepared: 'unknown_capability',
      elapsedMs: Math.max(0, now() - startMs),
      attempts: 0,
      blockedReasons: [{ capability, reasons: ['unknown_capability'] }],
      degradedProviders: [],
      error: `Unknown capability: ${capability}`
    };
  }

  const breaker = circuitBreaker || createCircuitBreaker();
  const effectiveFlags = resolvePolicyFlags(env, flags);
  const budgetGuard = budget || createBudgetGuard({
    maxUsd: effectiveFlags.BLOOM_MAX_USD,
    allowBilling: effectiveFlags.BLOOM_ALLOW_BILLING
  });
  const timeoutMs = interactive ? RETRY_POLICY.interactiveTimeoutMs : RETRY_POLICY.firstTokenTimeoutMs;
  const maxExt = Math.max(0, Math.min(RETRY_POLICY.maxExternalAttempts, Math.floor(maxExternalAttempts)));
  const dayKey = new Date(startMs).toISOString().slice(0, 10);

  /** @type {Array<{ provider: string, plan: string, reasons: string[] }>} */
  const blockedReasons = [];
  /** @type {Array<{ provider: string, plan: string, status?: number, error?: string, kind?: string }>} */
  const degradedProviders = [];
  let externalAttempts = 0;
  let lastError = '';

  for (const step of matrix) {
    const providerId = normalizeProviderId(step.provider);
    const isLocal = step.mode === 'local' || providerId.startsWith('local_');
    const eligibility = checkProviderEligibility({
      provider: providerId,
      dataClass,
      audienceAge,
      flags,
      env,
      distributionMode,
      commercial,
      domain,
      syncDomain,
      consent
    });

    if (!eligibility.allowed) {
      blockedReasons.push({ provider: providerId, plan: step.plan, reasons: eligibility.reasons });
      continue;
    }

    if (!isLocal) {
      if (externalAttempts >= maxExt) {
        blockedReasons.push({ provider: providerId, plan: step.plan, reasons: ['max_external_attempts_reached'] });
        continue;
      }
      const gate = breaker.canAttempt(providerId, now());
      if (!gate.ok) {
        blockedReasons.push({ provider: providerId, plan: step.plan, reasons: [gate.reason] });
        continue;
      }
    }

    if (typeof transport !== 'function') {
      if (isLocal) {
        return {
          ok: true,
          result: null,
          planUsed: step.plan,
          provider: providerId,
          mode: /** @type {ExecutionMode} */ ('local'),
          howPrepared: `plan_${step.plan}:local:${step.label || providerId}`,
          elapsedMs: Math.max(0, now() - startMs),
          attempts: externalAttempts,
          blockedReasons,
          degradedProviders,
          error: null
        };
      }
      blockedReasons.push({ provider: providerId, plan: step.plan, reasons: ['no_transport_provided'] });
      continue;
    }

    let token = '';
    if (!isLocal) {
      const resv = budgetGuard.reserve({ provider: providerId, estimatedWorstCaseUsd, units: 1, dayKey });
      if (!resv.ok) {
        blockedReasons.push({ provider: providerId, plan: step.plan, reasons: [resv.reason] });
        continue;
      }
      token = resv.token;
    }

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      if (!isLocal) externalAttempts++;
      const response = await transport({
        plan: step.plan,
        mode: isLocal ? 'local' : 'public_cloud',
        provider: providerId,
        payload,
        timeoutMs,
        signal: controller?.signal
      });

      const httpStatus = response && typeof response === 'object' && typeof response.status === 'number'
        ? response.status
        : 200;
      const isOk = response && typeof response === 'object' && 'ok' in response
        ? Boolean(response.ok)
        : (httpStatus >= 200 && httpStatus < 300);

      if (!isOk) {
        const cls = classifyHttpError(httpStatus, response?.headers, now());
        lastError = `${providerId} HTTP ${httpStatus}`;
        if (!isLocal) {
          budgetGuard.commit(token, 0);
          if (cls.kind === 'auth_halt') {
            // 401/403 -> halt that provider immediately with ZERO retries.
            breaker.recordAuthFailure(providerId, httpStatus);
            degradedProviders.push({ provider: providerId, plan: step.plan, status: httpStatus, kind: cls.kind });
            continue;
          }
          if (cls.kind === 'rate_limit') {
            breaker.recordRateLimit(providerId, cls.retryAfterMs, now());
            degradedProviders.push({ provider: providerId, plan: step.plan, status: httpStatus, kind: cls.kind });
            continue;
          }
          if (cls.kind === 'transient_5xx') {
            const tripped = breaker.recordFailure(providerId, now());
            degradedProviders.push({ provider: providerId, plan: step.plan, status: httpStatus, kind: tripped.opened ? 'circuit_open' : cls.kind });
            if (externalAttempts < maxExt && typeof sleepFn === 'function') {
              await sleepFn(boundedBackoffWithJitter(externalAttempts - 1));
            }
            continue;
          }
          if (!cls.tryNextPlan) {
            return {
              ok: false,
              result: null,
              planUsed: step.plan,
              provider: providerId,
              mode: /** @type {ExecutionMode} */ ('public_cloud'),
              howPrepared: `plan_${step.plan}:rejected:${cls.kind}`,
              elapsedMs: Math.max(0, now() - startMs),
              attempts: externalAttempts,
              blockedReasons,
              degradedProviders,
              error: lastError
            };
          }
        }
        continue;
      }

      if (!isLocal) {
        breaker.recordSuccess(providerId);
        budgetGuard.commit(token, response?.actualUsd ?? 0);
      }

      const data = response && typeof response === 'object' && 'data' in response ? response.data : response;
      return {
        ok: true,
        result: data,
        planUsed: step.plan,
        provider: providerId,
        mode: /** @type {ExecutionMode} */ (isLocal ? 'local' : 'public_cloud'),
        howPrepared: `plan_${step.plan}:${isLocal ? 'local' : 'public_cloud'}:${step.label || providerId}`,
        elapsedMs: Math.max(0, now() - startMs),
        attempts: externalAttempts,
        blockedReasons,
        degradedProviders,
        error: null
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err || 'transport_error');
      if (!isLocal) {
        budgetGuard.release(token);
        const tripped = breaker.recordFailure(providerId, now());
        degradedProviders.push({ provider: providerId, plan: step.plan, error: lastError, kind: tripped.opened ? 'circuit_open' : 'network_error' });
        if (externalAttempts < maxExt && typeof sleepFn === 'function') {
          await sleepFn(boundedBackoffWithJitter(externalAttempts - 1));
        }
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  return {
    ok: false,
    result: null,
    planUsed: null,
    provider: null,
    mode: /** @type {ExecutionMode} */ ('local'),
    howPrepared: 'all_plans_exhausted_or_blocked',
    elapsedMs: Math.max(0, now() - startMs),
    attempts: externalAttempts,
    blockedReasons,
    degradedProviders,
    error: lastError || 'No eligible plan succeeded'
  };
}
