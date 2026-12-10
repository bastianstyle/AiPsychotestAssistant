const { app, safeStorage } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const DEFAULT_PSYCHOTEST_BOUNDS = {
  width: 980,
  height: 760,
}

const DEFAULT_TELEPROMPTER_WIDTH = 680
const DEFAULT_TELEPROMPTER_HEIGHT = 210
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'

const PROVIDER_DEFINITIONS = {
  gemini: {
    secretField: 'geminiEncrypted',
    envKey: 'GOOGLE_API_KEY',
    envModel: 'GOOGLE_MODEL',
    defaultModel: DEFAULT_GEMINI_MODEL,
  },
  groq: {
    secretField: 'groqEncrypted',
    envKey: 'GROQ_API_KEY',
    envModel: 'GROQ_MODEL',
    defaultModel: 'meta-llama/llama-4-scout-17b-16e-instruct',
  },
  openai: {
    secretField: 'openaiEncrypted',
    envKey: 'OPENAI_API_KEY',
    envModel: 'OPENAI_MODEL',
    defaultModel: 'gpt-4.1-mini',
  },
  openrouter: {
    secretField: 'openrouterEncrypted',
    envKey: 'OPENROUTER_API_KEY',
    envModel: 'OPENROUTER_MODEL',
    defaultModel: 'google/gemini-2.5-flash',
  },
  anthropic: {
    secretField: 'anthropicEncrypted',
    envKey: 'ANTHROPIC_API_KEY',
    envModel: 'ANTHROPIC_MODEL',
    defaultModel: 'claude-3-5-haiku-latest',
  },
}

const PROVIDER_IDS = Object.keys(PROVIDER_DEFINITIONS)

function normalizeProviderId(provider, fallback = 'gemini') {
  const raw = typeof provider === 'string' ? provider.trim().toLowerCase() : ''
  if (raw === 'google-gemini') return 'gemini'
  if (Object.prototype.hasOwnProperty.call(PROVIDER_DEFINITIONS, raw)) {
    return raw
  }
  return fallback
}

function getDefaultProviderModels() {
  const models = {}
  for (const id of PROVIDER_IDS) {
    models[id] = PROVIDER_DEFINITIONS[id].defaultModel
  }
  return models
}

const DEFAULT_SCRIPT = {
  id: 'welcome-script',
  title: 'Panduan Mode Terpadu',
  updatedAt: Date.now(),
  content: `# AI Psychotest & ClearCue Teleprompter

Gunakan **Ctrl+Shift+M** (atau tombol **Teleprompter / Psychotest** di toolbar) untuk berpindah mode kapan saja dalam satu jendela.

- **Privacy Shield** aktif secara default — jendela disembunyikan dari tangkap layar (Zoom, Meet, Teams, OBS).
- **Ctrl+Shift+L** untuk mengaktifkan *Presenter Mode (Click-Through)* di mode Teleprompter.
- **Ctrl+Shift+Space** untuk *Play / Pause* auto-scroll skrip.
- **Ctrl+Shift+A** untuk **Push-to-Listen AI Q&A** — rekam audio sistem atau mikrofon, transkrip dengan Groq Whisper, dan jawab dengan penyedia AI pilihan Anda.
- **Ctrl+Shift+Plus / -** untuk mengatur kecepatan gulir secara langsung.`,
}

const DEFAULT_AI_CONFIG = {
  audioSource: process.platform === 'win32' ? 'system' : 'microphone',
  llmProvider: 'gemini',
  llmModel: DEFAULT_GEMINI_MODEL,
  providerModels: getDefaultProviderModels(),
  language: 'auto',
  taskMode: 'answer',
  userContext: '',
  geminiModel: DEFAULT_GEMINI_MODEL,
}

const DEFAULT_SETTINGS = {
  appMode: 'psychotest',
  scrollSpeed: 42,
  fontSize: 22,
  marginX: 28,
  opacity: 0.92,
  privacyShield: true,
  isLocked: false,
  activeScriptId: DEFAULT_SCRIPT.id,
  scripts: [DEFAULT_SCRIPT],
  psychotestBounds: { ...DEFAULT_PSYCHOTEST_BOUNDS },
  teleprompterBounds: {
    width: DEFAULT_TELEPROMPTER_WIDTH,
    height: DEFAULT_TELEPROMPTER_HEIGHT,
  },
  ai: {
    ...DEFAULT_AI_CONFIG,
    providerModels: { ...DEFAULT_AI_CONFIG.providerModels },
  },
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function getStorePaths() {
  const userDataDir = app.getPath('userData')
  return {
    settingsPath: path.join(userDataDir, 'clearcue-settings.json'),
    secretsPath: path.join(userDataDir, 'clearcue-secrets.json'),
  }
}

function readJsonFile(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback
    const raw = fs.readFileSync(filePath, 'utf8')
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object') {
      return parsed
    }
  } catch {
    // Fallback to defaults when file is missing or malformed
  }
  return fallback
}

function writeJsonFile(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

function normalizeBounds(bounds, fallback, minW, maxW, minH, maxH) {
  const raw = bounds && typeof bounds === 'object' ? bounds : {}
  return {
    ...(typeof raw.x === 'number' && Number.isFinite(raw.x)
      ? { x: Math.round(raw.x) }
      : {}),
    ...(typeof raw.y === 'number' && Number.isFinite(raw.y)
      ? { y: Math.round(raw.y) }
      : {}),
    width: clamp(
      typeof raw.width === 'number' && Number.isFinite(raw.width)
        ? Math.round(raw.width)
        : fallback.width,
      minW,
      maxW,
    ),
    height: clamp(
      typeof raw.height === 'number' && Number.isFinite(raw.height)
        ? Math.round(raw.height)
        : fallback.height,
      minH,
      maxH,
    ),
  }
}

function sanitizeScripts(rawScripts) {
  if (!Array.isArray(rawScripts) || rawScripts.length === 0) {
    return [DEFAULT_SCRIPT]
  }
  const valid = rawScripts.filter(
    (s) =>
      s &&
      typeof s === 'object' &&
      typeof s.id === 'string' &&
      s.id.trim().length > 0 &&
      typeof s.content === 'string',
  )
  return valid.length > 0
    ? valid.map((s) => ({
        id: s.id,
        title: typeof s.title === 'string' ? s.title : 'Untitled',
        content: s.content,
        updatedAt:
          typeof s.updatedAt === 'number' && Number.isFinite(s.updatedAt)
            ? s.updatedAt
            : Date.now(),
      }))
    : [DEFAULT_SCRIPT]
}

function normalizeSettings(raw) {
  const current = raw && typeof raw === 'object' ? raw : {}
  const scripts = sanitizeScripts(current.scripts)
  const activeScriptId = scripts.some((s) => s.id === current.activeScriptId)
    ? current.activeScriptId
    : scripts[0].id

  const rawAi = current.ai && typeof current.ai === 'object' ? current.ai : {}
  const llmProvider = normalizeProviderId(
    rawAi.llmProvider,
    DEFAULT_AI_CONFIG.llmProvider,
  )

  const providerModels = getDefaultProviderModels()
  if (rawAi.providerModels && typeof rawAi.providerModels === 'object') {
    for (const id of PROVIDER_IDS) {
      const candidate = rawAi.providerModels[id]
      if (typeof candidate === 'string' && candidate.trim()) {
        providerModels[id] = candidate.trim().slice(0, 128)
      }
    }
  }

  if (
    typeof rawAi.geminiModel === 'string' &&
    rawAi.geminiModel.trim() &&
    (!rawAi.providerModels || !rawAi.providerModels.gemini)
  ) {
    providerModels.gemini = rawAi.geminiModel.trim().slice(0, 128)
  }

  const llmModel =
    typeof rawAi.llmModel === 'string' && rawAi.llmModel.trim()
      ? rawAi.llmModel.trim().slice(0, 128)
      : providerModels[llmProvider]

  providerModels[llmProvider] = llmModel
  const geminiModel = providerModels.gemini || DEFAULT_GEMINI_MODEL

  return {
    appMode:
      current.appMode === 'teleprompter' || current.appMode === 'psychotest'
        ? current.appMode
        : DEFAULT_SETTINGS.appMode,
    scrollSpeed: clamp(
      typeof current.scrollSpeed === 'number' &&
        Number.isFinite(current.scrollSpeed)
        ? current.scrollSpeed
        : DEFAULT_SETTINGS.scrollSpeed,
      10,
      200,
    ),
    fontSize: clamp(
      typeof current.fontSize === 'number' && Number.isFinite(current.fontSize)
        ? current.fontSize
        : DEFAULT_SETTINGS.fontSize,
      14,
      36,
    ),
    marginX: clamp(
      typeof current.marginX === 'number' && Number.isFinite(current.marginX)
        ? current.marginX
        : DEFAULT_SETTINGS.marginX,
      12,
      120,
    ),
    opacity: clamp(
      typeof current.opacity === 'number' && Number.isFinite(current.opacity)
        ? current.opacity
        : DEFAULT_SETTINGS.opacity,
      0.25,
      1,
    ),
    privacyShield:
      typeof current.privacyShield === 'boolean'
        ? current.privacyShield
        : DEFAULT_SETTINGS.privacyShield,
    isLocked:
      typeof current.isLocked === 'boolean'
        ? current.isLocked
        : DEFAULT_SETTINGS.isLocked,
    activeScriptId,
    scripts,
    psychotestBounds: normalizeBounds(
      current.psychotestBounds,
      DEFAULT_PSYCHOTEST_BOUNDS,
      760,
      3840,
      580,
      2160,
    ),
    teleprompterBounds: normalizeBounds(
      current.teleprompterBounds ?? current.windowBounds,
      {
        width: DEFAULT_TELEPROMPTER_WIDTH,
        height: DEFAULT_TELEPROMPTER_HEIGHT,
      },
      360,
      1600,
      130,
      900,
    ),
    ai: {
      audioSource:
        rawAi.audioSource === 'microphone' || rawAi.audioSource === 'system'
          ? rawAi.audioSource
          : DEFAULT_AI_CONFIG.audioSource,
      llmProvider,
      llmModel,
      providerModels,
      language:
        rawAi.language === 'id' ||
        rawAi.language === 'en' ||
        rawAi.language === 'auto'
          ? rawAi.language
          : DEFAULT_AI_CONFIG.language,
      taskMode:
        rawAi.taskMode === 'summarize' || rawAi.taskMode === 'answer'
          ? rawAi.taskMode
          : DEFAULT_AI_CONFIG.taskMode,
      userContext:
        typeof rawAi.userContext === 'string'
          ? rawAi.userContext.slice(0, 6000)
          : '',
      geminiModel,
    },
  }
}

function getStoredSettings() {
  const { settingsPath } = getStorePaths()
  const raw = readJsonFile(settingsPath, {})
  return normalizeSettings(raw)
}

function updateStoredSettings(partial) {
  const current = getStoredSettings()
  const patch = partial && typeof partial === 'object' ? partial : {}

  let nextAi = current.ai
  if (patch.ai && typeof patch.ai === 'object') {
    const nextProvider =
      patch.ai.llmProvider !== undefined
        ? normalizeProviderId(patch.ai.llmProvider, current.ai.llmProvider)
        : current.ai.llmProvider
    const mergedProviderModels = {
      ...(current.ai.providerModels || getDefaultProviderModels()),
      ...(patch.ai.providerModels && typeof patch.ai.providerModels === 'object'
        ? patch.ai.providerModels
        : {}),
    }
    if (
      typeof patch.ai.geminiModel === 'string' &&
      patch.ai.geminiModel.trim()
    ) {
      mergedProviderModels.gemini = patch.ai.geminiModel.trim().slice(0, 128)
    }

    let resolvedModel = mergedProviderModels[nextProvider]
    if (typeof patch.ai.llmModel === 'string' && patch.ai.llmModel.trim()) {
      resolvedModel = patch.ai.llmModel.trim().slice(0, 128)
      mergedProviderModels[nextProvider] = resolvedModel
    } else if (
      nextProvider === 'gemini' &&
      typeof patch.ai.geminiModel === 'string' &&
      patch.ai.geminiModel.trim()
    ) {
      resolvedModel = mergedProviderModels.gemini
    }

    nextAi = {
      ...current.ai,
      ...patch.ai,
      llmProvider: nextProvider,
      llmModel: resolvedModel,
      providerModels: mergedProviderModels,
      geminiModel: mergedProviderModels.gemini || DEFAULT_GEMINI_MODEL,
    }
  }

  const merged = {
    ...current,
    ...patch,
    psychotestBounds: patch.psychotestBounds
      ? { ...current.psychotestBounds, ...patch.psychotestBounds }
      : current.psychotestBounds,
    teleprompterBounds: patch.teleprompterBounds
      ? { ...current.teleprompterBounds, ...patch.teleprompterBounds }
      : current.teleprompterBounds,
    ai: nextAi,
  }

  const normalized = normalizeSettings(merged)
  const { settingsPath } = getStorePaths()
  writeJsonFile(settingsPath, normalized)
  return normalized
}

function saveEncryptedApiKey(provider, rawKey) {
  const normalized = normalizeProviderId(provider, '')
  const def = PROVIDER_DEFINITIONS[normalized]
  if (!def) return

  const trimmed = typeof rawKey === 'string' ? rawKey.trim() : ''
  const { secretsPath } = getStorePaths()
  const secrets = readJsonFile(secretsPath, {})

  if (!trimmed) {
    delete secrets[def.secretField]
    writeJsonFile(secretsPath, secrets)
    return
  }

  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error(
      'Enkripsi OS (safeStorage) tidak tersedia di perangkat ini.',
    )
  }

  secrets[def.secretField] = safeStorage
    .encryptString(trimmed)
    .toString('base64')
  writeJsonFile(secretsPath, secrets)
}

function getDecryptedApiKey(provider) {
  const normalized = normalizeProviderId(provider, '')
  const def = PROVIDER_DEFINITIONS[normalized]
  if (!def) return null

  const { secretsPath } = getStorePaths()
  const secrets = readJsonFile(secretsPath, {})
  const encryptedBase64 = secrets[def.secretField]
  if (typeof encryptedBase64 !== 'string' || !encryptedBase64) return null

  if (!safeStorage.isEncryptionAvailable()) {
    return null
  }

  try {
    const buffer = Buffer.from(encryptedBase64, 'base64')
    const decrypted = safeStorage.decryptString(buffer).trim()
    return decrypted || null
  } catch {
    return null
  }
}

function getAiStatus() {
  const encryptionAvailable = safeStorage.isEncryptionAvailable()
  const configuredProviders = {}
  for (const id of PROVIDER_IDS) {
    configuredProviders[id] = Boolean(getDecryptedApiKey(id))
  }

  return {
    hasGroqKey: Boolean(configuredProviders.groq),
    hasGeminiKey: Boolean(configuredProviders.gemini),
    configuredProviders,
    encryptionAvailable,
  }
}

function stripOptionalQuotes(value) {
  const trimmed = value.trim()
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim()
  }
  return trimmed
}

function readEnvConfig(envFilePath) {
  const result = {
    provider: null,
    apiKeys: {},
    models: {},
  }
  if (!envFilePath || !fs.existsSync(envFilePath)) {
    return result
  }

  try {
    const lines = fs.readFileSync(envFilePath, 'utf8').split(/\r?\n/)
    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue

      if (line.startsWith('LLM_PROVIDER=')) {
        const val = stripOptionalQuotes(line.slice('LLM_PROVIDER='.length))
        if (val) result.provider = normalizeProviderId(val, 'gemini')
        continue
      }

      for (const id of PROVIDER_IDS) {
        const def = PROVIDER_DEFINITIONS[id]
        if (line.startsWith(`${def.envKey}=`)) {
          const val = stripOptionalQuotes(line.slice(def.envKey.length + 1))
          if (val) result.apiKeys[id] = val
        } else if (line.startsWith(`${def.envModel}=`)) {
          const val = stripOptionalQuotes(line.slice(def.envModel.length + 1))
          if (val) result.models[id] = val
        }
      }
    }
  } catch {
    // Ignore unreadable .env files
  }

  return result
}

module.exports = {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_PSYCHOTEST_BOUNDS,
  DEFAULT_TELEPROMPTER_HEIGHT,
  DEFAULT_TELEPROMPTER_WIDTH,
  PROVIDER_DEFINITIONS,
  PROVIDER_IDS,
  clamp,
  getAiStatus,
  getDecryptedApiKey,
  getStoredSettings,
  normalizeProviderId,
  readEnvConfig,
  saveEncryptedApiKey,
  updateStoredSettings,
}
