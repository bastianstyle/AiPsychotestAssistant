export type AppMode = 'psychotest' | 'teleprompter'

export interface ScriptItem {
  id: string
  title: string
  content: string
  updatedAt: number
}

export interface WindowBounds {
  x?: number
  y?: number
  width: number
  height: number
}

export type AudioSourceMode = 'system' | 'microphone'
export type LlmProvider =
  | 'gemini'
  | 'groq'
  | 'openai'
  | 'openrouter'
  | 'anthropic'
export type AiLanguage = 'auto' | 'id' | 'en'
export type AiTaskMode = 'answer' | 'summarize'

export interface AiConfig {
  audioSource: AudioSourceMode
  llmProvider: LlmProvider
  llmModel: string
  providerModels?: Partial<Record<LlmProvider, string>>
  language: AiLanguage
  taskMode: AiTaskMode
  userContext: string
  geminiModel: string
}

export interface AiStatus {
  hasGroqKey: boolean
  hasGeminiKey: boolean
  configuredProviders?: Partial<Record<LlmProvider, boolean>>
  encryptionAvailable: boolean
}

export interface SaveApiKeysPayload {
  groqApiKey?: string
  geminiApiKey?: string
  openaiApiKey?: string
  openrouterApiKey?: string
  anthropicApiKey?: string
  provider?: LlmProvider
  apiKey?: string
  model?: string
  activateProvider?: boolean
}

export type AiStreamEvent =
  | { type: 'transcribing' }
  | { type: 'transcript'; text: string }
  | { type: 'delta'; text: string }
  | { type: 'done'; transcript: string; answer: string }
  | { type: 'error'; message: string }

export interface AppSettings {
  appMode: AppMode
  scrollSpeed: number
  fontSize: number
  marginX: number
  opacity: number
  privacyShield: boolean
  isLocked: boolean
  activeScriptId: string
  scripts: ScriptItem[]
  psychotestBounds?: WindowBounds
  teleprompterBounds?: WindowBounds
  ai: AiConfig
}

export type ShortcutAction =
  | 'toggle-visibility'
  | 'toggle-lock'
  | 'toggle-play'
  | 'toggle-listen'
  | 'nudge-up'
  | 'nudge-down'
  | 'speed-up'
  | 'speed-down'

export interface ClearCueAPI {
  setAppMode: (mode: AppMode) => Promise<void>
  prepareSystemAudioCapture: () => Promise<void>
  toggleClickThrough: (locked: boolean) => Promise<void>
  setUnlockHover?: (hovering: boolean) => Promise<void>
  toggleContentProtection: (enabled: boolean) => Promise<void>
  setWindowOpacity: (value: number) => Promise<void>
  getSettings: () => Promise<AppSettings>
  saveSettings: (settings: Partial<AppSettings>) => Promise<void>
  resetWindowPosition: () => Promise<void>
  getAiStatus: () => Promise<AiStatus>
  saveApiKeys: (keys: SaveApiKeysPayload) => Promise<AiStatus>
  processQuestionAudio: (
    audioBuffer: ArrayBuffer,
    mimeType: string,
    mode?: AiTaskMode,
  ) => Promise<void>
  processTranscriptText: (
    transcriptText: string,
    mode: AiTaskMode,
  ) => Promise<void>
  cancelAiStream: () => Promise<void>
  onShortcutAction: (callback: (action: ShortcutAction) => void) => () => void
  onStateSync: (callback: (partial: Partial<AppSettings>) => void) => () => void
  onAiStream: (callback: (event: AiStreamEvent) => void) => () => void
}
