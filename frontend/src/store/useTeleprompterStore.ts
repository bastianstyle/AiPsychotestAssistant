import { create } from 'zustand'
import { getProviderOption } from '../api/settings'
import type {
  AiConfig,
  AiStatus,
  AiStreamEvent,
  AiTaskMode,
  AppMode,
  AppSettings,
  SaveApiKeysPayload,
  ScriptItem,
} from '../types/clearcue'

const LOCAL_STORAGE_KEY = 'ai-psychotest-clearcue-v1'

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

const FALLBACK_SCRIPT: ScriptItem = {
  id: 'welcome-script',
  title: 'Panduan Mode Terpadu',
  updatedAt: Date.now(),
  content: `# AI Psychotest & ClearCue Teleprompter

Gunakan **Ctrl+Shift+M** (atau tombol **Teleprompter / Psychotest** di toolbar) untuk berpindah mode kapan saja dalam satu jendela.

- **Privacy Shield** aktif secara default — jendela disembunyikan dari tangkap layar (Zoom, Meet, Teams, OBS).
- **Ctrl+Shift+L** untuk mengaktifkan *Presenter Mode (Click-Through)* di mode Teleprompter.
- **Ctrl+Shift+Space** untuk *Play / Pause* auto-scroll skrip.
- **Ctrl+Shift+A** untuk **Push-to-Listen AI Q&A** — rekam audio sistem atau mikrofon, transkrip dengan Groq Whisper, dan jawab dengan Groq / Gemini.
- **Ctrl+Shift+Plus / -** untuk mengatur kecepatan gulir secara langsung.`,
}

const DEFAULT_AI_CONFIG: AiConfig = {
  audioSource: 'system',
  llmProvider: 'gemini',
  llmModel: 'gemini-3.5-flash-lite',
  providerModels: {
    gemini: 'gemini-3.5-flash-lite',
    groq: 'meta-llama/llama-4-scout-17b-16e-instruct',
    openai: 'gpt-4.1-mini',
    openrouter: 'google/gemini-2.5-flash',
    anthropic: 'claude-3-5-haiku-latest',
  },
  language: 'auto',
  taskMode: 'answer',
  userContext: '',
  geminiModel: 'gemini-3.5-flash-lite',
}

const DEFAULT_AI_STATUS: AiStatus = {
  hasGroqKey: false,
  hasGeminiKey: false,
  configuredProviders: {},
  encryptionAvailable: true,
}

let persistTimer: ReturnType<typeof setTimeout> | null = null

function getClearCueApi() {
  return typeof window !== 'undefined' ? window.clearCueAPI : undefined
}

function readWebFallback(): Partial<AppSettings> | null {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<AppSettings>
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

function writeWebFallback(state: {
  appMode: AppMode
  scrollSpeed: number
  fontSize: number
  marginX: number
  opacity: number
  privacyShield: boolean
  activeScriptId: string
  scripts: ScriptItem[]
  aiConfig: AiConfig
}): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(
      LOCAL_STORAGE_KEY,
      JSON.stringify({
        appMode: state.appMode,
        scrollSpeed: state.scrollSpeed,
        fontSize: state.fontSize,
        marginX: state.marginX,
        opacity: state.opacity,
        privacyShield: state.privacyShield,
        activeScriptId: state.activeScriptId,
        scripts: state.scripts,
        ai: state.aiConfig,
      }),
    )
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function persistPartial(
  partial: Partial<AppSettings>,
  immediate = false,
  snapshot?: {
    appMode: AppMode
    scrollSpeed: number
    fontSize: number
    marginX: number
    opacity: number
    privacyShield: boolean
    activeScriptId: string
    scripts: ScriptItem[]
    aiConfig: AiConfig
  },
): void {
  const api = getClearCueApi()
  if (!api) {
    if (snapshot) {
      writeWebFallback(snapshot)
    }
    return
  }

  if (immediate) {
    if (persistTimer) {
      clearTimeout(persistTimer)
      persistTimer = null
    }
    void api.saveSettings(partial)
    return
  }

  if (persistTimer) {
    clearTimeout(persistTimer)
  }
  persistTimer = setTimeout(() => {
    void api.saveSettings(partial)
  }, 200)
}

export type AiPhase =
  | 'idle'
  | 'listening'
  | 'transcribing'
  | 'streaming'
  | 'ready'
  | 'error'

export type PrompterViewMode = 'script' | 'qa'

export interface SessionTranscriptEntry {
  id: string
  timestamp: number
  text: string
}

export interface TeleprompterState {
  isHydrated: boolean
  appMode: AppMode
  isPlaying: boolean
  isEditorOpen: boolean
  isAiSettingsOpen: boolean
  viewMode: PrompterViewMode

  scrollSpeed: number
  fontSize: number
  marginX: number
  opacity: number
  privacyShield: boolean
  isLocked: boolean
  activeScriptId: string
  scripts: ScriptItem[]

  aiConfig: AiConfig
  aiStatus: AiStatus
  aiPhase: AiPhase
  aiTranscript: string
  aiAnswer: string
  aiError: string | null
  sessionTranscripts: SessionTranscriptEntry[]

  hydrate: () => Promise<void>
  refreshAiStatus: () => Promise<void>
  applySyncedState: (partial: Partial<AppSettings>) => void

  setAppMode: (mode: AppMode) => void
  toggleAppMode: () => void

  setPlaying: (playing: boolean) => void
  togglePlay: () => void
  setEditorOpen: (open: boolean) => void
  toggleEditor: () => void
  setAiSettingsOpen: (open: boolean) => void
  toggleAiSettings: () => void
  setViewMode: (mode: PrompterViewMode) => void

  setLocked: (locked: boolean) => void
  toggleLock: () => void
  togglePrivacyShield: () => void

  setOpacity: (value: number) => void
  setScrollSpeed: (speed: number) => void
  adjustScrollSpeed: (delta: number) => void
  setFontSize: (size: number) => void
  setMarginX: (margin: number) => void

  setActiveScript: (id: string) => void
  createScript: () => void
  updateScript: (id: string, patch: { title?: string; content?: string }) => void
  deleteScript: (id: string) => void
  resetWindowPosition: () => void

  updateAiConfig: (patch: Partial<AiConfig>) => void
  saveApiKeys: (keys: SaveApiKeysPayload) => Promise<void>
  setAiPhaseState: (patch: {
    aiPhase?: AiPhase
    aiTranscript?: string
    aiAnswer?: string
    aiError?: string | null
    viewMode?: PrompterViewMode
    isPlaying?: boolean
  }) => void
  handleAiStreamEvent: (event: AiStreamEvent) => void
  regenerateFromTranscript: (mode: AiTaskMode, useFullSession?: boolean) => void
  clearAiSession: () => void
}

export const useTeleprompterStore = create<TeleprompterState>((set, get) => ({
  isHydrated: false,
  appMode: 'psychotest',
  isPlaying: false,
  isEditorOpen: false,
  isAiSettingsOpen: false,
  viewMode: 'script',

  scrollSpeed: 42,
  fontSize: 22,
  marginX: 28,
  opacity: 0.92,
  privacyShield: true,
  isLocked: false,
  activeScriptId: FALLBACK_SCRIPT.id,
  scripts: [FALLBACK_SCRIPT],

  aiConfig: DEFAULT_AI_CONFIG,
  aiStatus: DEFAULT_AI_STATUS,
  aiPhase: 'idle',
  aiTranscript: '',
  aiAnswer: '',
  aiError: null,
  sessionTranscripts: [],

  hydrate: async () => {
    const api = getClearCueApi()
    if (!api) {
      const saved = readWebFallback()
      if (saved) {
        const scripts =
          Array.isArray(saved.scripts) && saved.scripts.length > 0
            ? saved.scripts
            : [FALLBACK_SCRIPT]
        const activeScriptId = scripts.some(
          (s) => s.id === saved.activeScriptId,
        )
          ? (saved.activeScriptId as string)
          : scripts[0]!.id

        set({
          isHydrated: true,
          appMode:
            saved.appMode === 'teleprompter' ? 'teleprompter' : 'psychotest',
          scrollSpeed: clamp(saved.scrollSpeed ?? 42, 10, 200),
          fontSize: clamp(saved.fontSize ?? 22, 14, 36),
          marginX: clamp(saved.marginX ?? 28, 12, 120),
          opacity: clamp(saved.opacity ?? 0.92, 0.25, 1),
          privacyShield: saved.privacyShield ?? true,
          activeScriptId,
          scripts,
          aiConfig: {
            ...DEFAULT_AI_CONFIG,
            ...(saved.ai ?? {}),
          },
        })
        return
      }
      set({ isHydrated: true })
      return
    }

    try {
      const [settings, aiStatus] = await Promise.all([
        api.getSettings(),
        api.getAiStatus(),
      ])
      set({
        isHydrated: true,
        appMode:
          settings.appMode === 'teleprompter' ? 'teleprompter' : 'psychotest',
        scrollSpeed: settings.scrollSpeed,
        fontSize: settings.fontSize,
        marginX: settings.marginX,
        opacity: settings.opacity,
        privacyShield: settings.privacyShield,
        isLocked: settings.isLocked,
        activeScriptId: settings.activeScriptId,
        scripts: settings.scripts,
        aiConfig: {
          ...DEFAULT_AI_CONFIG,
          ...(settings.ai ?? {}),
        },
        aiStatus,
      })
    } catch {
      set({ isHydrated: true })
    }
  },

  refreshAiStatus: async () => {
    const api = getClearCueApi()
    if (!api) return
    try {
      const aiStatus = await api.getAiStatus()
      set({ aiStatus })
    } catch {
      // Ignore transient IPC error
    }
  },

  applySyncedState: (partial) => {
    set((state) => {
      const nextLocked =
        partial.isLocked !== undefined ? partial.isLocked : state.isLocked
      const leavingTeleprompter =
        partial.appMode === 'psychotest' && state.appMode === 'teleprompter'

      return {
        ...state,
        ...(partial.appMode !== undefined ? { appMode: partial.appMode } : {}),
        ...(leavingTeleprompter
          ? {
              isPlaying: false,
              isEditorOpen: false,
              isAiSettingsOpen: false,
              isLocked: false,
            }
          : {}),
        ...(partial.isLocked !== undefined
          ? {
              isLocked: nextLocked,
              isEditorOpen: nextLocked ? false : state.isEditorOpen,
              isAiSettingsOpen: nextLocked ? false : state.isAiSettingsOpen,
            }
          : {}),
        ...(partial.privacyShield !== undefined
          ? { privacyShield: partial.privacyShield }
          : {}),
        ...(partial.opacity !== undefined ? { opacity: partial.opacity } : {}),
        ...(partial.ai !== undefined
          ? {
              aiConfig: {
                ...state.aiConfig,
                ...partial.ai,
                providerModels: {
                  ...state.aiConfig.providerModels,
                  ...(partial.ai.providerModels ?? {}),
                },
              },
            }
          : {}),
      }
    })
  },

  setAppMode: (mode) => {
    set({
      appMode: mode,
      ...(mode === 'psychotest'
        ? {
            isPlaying: false,
            isEditorOpen: false,
            isAiSettingsOpen: false,
            isLocked: false,
          }
        : {}),
    })
    const api = getClearCueApi()
    if (api) {
      void api.setAppMode(mode)
    } else {
      const s = get()
      writeWebFallback({
        appMode: s.appMode,
        scrollSpeed: s.scrollSpeed,
        fontSize: s.fontSize,
        marginX: s.marginX,
        opacity: s.opacity,
        privacyShield: s.privacyShield,
        activeScriptId: s.activeScriptId,
        scripts: s.scripts,
        aiConfig: s.aiConfig,
      })
    }
  },

  toggleAppMode: () => {
    const next: AppMode =
      get().appMode === 'psychotest' ? 'teleprompter' : 'psychotest'
    get().setAppMode(next)
  },

  setPlaying: (playing) => set({ isPlaying: playing }),
  togglePlay: () => set((state) => ({ isPlaying: !state.isPlaying })),

  setEditorOpen: (open) =>
    set((state) => ({
      isEditorOpen: state.isLocked ? false : open,
      isAiSettingsOpen: open ? false : state.isAiSettingsOpen,
    })),

  toggleEditor: () =>
    set((state) => {
      const next = state.isLocked ? false : !state.isEditorOpen
      return {
        isEditorOpen: next,
        isAiSettingsOpen: next ? false : state.isAiSettingsOpen,
      }
    }),

  setAiSettingsOpen: (open) =>
    set((state) => ({
      isAiSettingsOpen: state.isLocked ? false : open,
      isEditorOpen: open ? false : state.isEditorOpen,
    })),

  toggleAiSettings: () =>
    set((state) => {
      const next = state.isLocked ? false : !state.isAiSettingsOpen
      return {
        isAiSettingsOpen: next,
        isEditorOpen: next ? false : state.isEditorOpen,
      }
    }),

  setViewMode: (mode) =>
    set((state) => ({
      viewMode: mode,
      isPlaying: false,
      isEditorOpen: false,
      isAiSettingsOpen: false,
      aiPhase: state.aiPhase,
    })),

  setLocked: (locked) => {
    set((state) => ({
      isLocked: locked,
      isEditorOpen: locked ? false : state.isEditorOpen,
      isAiSettingsOpen: locked ? false : state.isAiSettingsOpen,
    }))
    void getClearCueApi()?.toggleClickThrough(locked)
  },

  toggleLock: () => {
    const next = !get().isLocked
    get().setLocked(next)
  },

  togglePrivacyShield: () => {
    const next = !get().privacyShield
    set({ privacyShield: next })
    const api = getClearCueApi()
    if (api) {
      void api.toggleContentProtection(next)
    } else {
      const s = get()
      writeWebFallback({
        appMode: s.appMode,
        scrollSpeed: s.scrollSpeed,
        fontSize: s.fontSize,
        marginX: s.marginX,
        opacity: s.opacity,
        privacyShield: s.privacyShield,
        activeScriptId: s.activeScriptId,
        scripts: s.scripts,
        aiConfig: s.aiConfig,
      })
    }
  },

  setOpacity: (value) => {
    const clamped = clamp(Number(value.toFixed(2)), 0.25, 1)
    set({ opacity: clamped })
    const api = getClearCueApi()
    if (api) {
      void api.setWindowOpacity(clamped)
    } else {
      const s = get()
      writeWebFallback({ ...s, opacity: clamped })
    }
  },

  setScrollSpeed: (speed) => {
    const clamped = clamp(Math.round(speed), 10, 200)
    set({ scrollSpeed: clamped })
    persistPartial({ scrollSpeed: clamped }, false, get())
  },

  adjustScrollSpeed: (delta) => {
    get().setScrollSpeed(get().scrollSpeed + delta)
  },

  setFontSize: (size) => {
    const clamped = clamp(Math.round(size), 14, 36)
    set({ fontSize: clamped })
    persistPartial({ fontSize: clamped }, false, get())
  },

  setMarginX: (margin) => {
    const clamped = clamp(Math.round(margin), 12, 120)
    set({ marginX: clamped })
    persistPartial({ marginX: clamped }, false, get())
  },

  setActiveScript: (id) => {
    const exists = get().scripts.some((s) => s.id === id)
    if (!exists) return
    set({ activeScriptId: id, isPlaying: false, viewMode: 'script' })
    persistPartial({ activeScriptId: id }, true, get())
  },

  createScript: () => {
    const scripts = get().scripts
    const newScript: ScriptItem = {
      id: `script-${Date.now()}`,
      title: `Script ${scripts.length + 1}`,
      content: `# Script ${scripts.length + 1}\n\nTulis poin-poin presentasi Anda di sini...`,
      updatedAt: Date.now(),
    }
    const nextScripts = [newScript, ...scripts]
    set({
      scripts: nextScripts,
      activeScriptId: newScript.id,
      isPlaying: false,
      viewMode: 'script',
    })
    persistPartial(
      { scripts: nextScripts, activeScriptId: newScript.id },
      true,
      get(),
    )
  },

  updateScript: (id, patch) => {
    const nextScripts = get().scripts.map((script) =>
      script.id === id
        ? {
            ...script,
            ...(patch.title !== undefined ? { title: patch.title } : {}),
            ...(patch.content !== undefined ? { content: patch.content } : {}),
            updatedAt: Date.now(),
          }
        : script,
    )
    set({ scripts: nextScripts })
    persistPartial({ scripts: nextScripts }, false, get())
  },

  deleteScript: (id) => {
    const current = get().scripts
    if (current.length <= 1) return

    const nextScripts = current.filter((s) => s.id !== id)
    const nextActiveId =
      get().activeScriptId === id ? nextScripts[0]!.id : get().activeScriptId

    set({
      scripts: nextScripts,
      activeScriptId: nextActiveId,
      isPlaying: false,
    })
    persistPartial(
      { scripts: nextScripts, activeScriptId: nextActiveId },
      true,
      get(),
    )
  },

  resetWindowPosition: () => {
    void getClearCueApi()?.resetWindowPosition()
  },

  updateAiConfig: (patch) => {
    const currentAi = get().aiConfig
    const nextProvider = patch.llmProvider ?? currentAi.llmProvider
    const mergedProviderModels = {
      ...DEFAULT_AI_CONFIG.providerModels,
      ...(currentAi.providerModels ?? {}),
      ...(patch.providerModels ?? {}),
    }
    if (patch.geminiModel?.trim()) {
      mergedProviderModels.gemini = patch.geminiModel.trim()
    }

    let nextModel =
      patch.llmModel?.trim() ||
      mergedProviderModels[nextProvider] ||
      getProviderOption(nextProvider).defaultModel
    if (
      nextProvider === 'gemini' &&
      !patch.llmModel &&
      patch.geminiModel?.trim()
    ) {
      nextModel = patch.geminiModel.trim()
    }
    mergedProviderModels[nextProvider] = nextModel

    const nextAi: AiConfig = {
      ...currentAi,
      ...patch,
      llmProvider: nextProvider,
      llmModel: nextModel,
      providerModels: mergedProviderModels,
      geminiModel: mergedProviderModels.gemini || 'gemini-3.5-flash-lite',
    }
    set({ aiConfig: nextAi })
    persistPartial({ ai: nextAi }, false, get())
  },

  saveApiKeys: async (keys) => {
    const api = getClearCueApi()
    if (!api) return
    const status = await api.saveApiKeys(keys)
    set({ aiStatus: status })
  },

  setAiPhaseState: (patch) => set((state) => ({ ...state, ...patch })),

  handleAiStreamEvent: (event) => {
    switch (event.type) {
      case 'transcribing':
        set({
          aiPhase: 'transcribing',
          aiTranscript: '',
          aiAnswer: '',
          aiError: null,
          viewMode: 'qa',
          isPlaying: false,
        })
        break
      case 'transcript':
        set({
          aiPhase: 'streaming',
          aiTranscript: event.text,
          aiAnswer: '',
          aiError: null,
          viewMode: 'qa',
        })
        break
      case 'delta':
        set((state) => ({
          aiPhase: 'streaming',
          aiAnswer: state.aiAnswer + event.text,
        }))
        break
      case 'done':
        set((state) => {
          const cleanTranscript = event.transcript.trim()
          const lastEntry =
            state.sessionTranscripts[state.sessionTranscripts.length - 1]
          const isDuplicateOrCombined =
            !cleanTranscript ||
            lastEntry?.text === cleanTranscript ||
            cleanTranscript.includes('\n---\n')

          const nextSession = isDuplicateOrCombined
            ? state.sessionTranscripts
            : [
                ...state.sessionTranscripts.slice(-19),
                {
                  id: `note-${Date.now()}`,
                  timestamp: Date.now(),
                  text: cleanTranscript,
                },
              ]

          return {
            aiPhase: 'ready',
            aiTranscript: event.transcript,
            aiAnswer: event.answer,
            aiError: null,
            viewMode: 'qa',
            sessionTranscripts: nextSession,
          }
        })
        break
      case 'error':
        set({
          aiPhase: 'error',
          aiError: event.message,
          viewMode: 'qa',
        })
        break
    }
  },

  regenerateFromTranscript: (mode, useFullSession = false) => {
    const api = getClearCueApi()
    if (!api) return

    const { aiTranscript, sessionTranscripts } = get()
    const targetText = useFullSession
      ? sessionTranscripts
          .map((entry, idx) => `[${idx + 1}] ${entry.text}`)
          .join('\n---\n')
      : aiTranscript

    if (!targetText.trim()) return

    get().updateAiConfig({ taskMode: mode })
    set({
      aiPhase: 'streaming',
      aiAnswer: '',
      aiError: null,
      viewMode: 'qa',
      isPlaying: false,
    })
    void api.processTranscriptText(targetText, mode)
  },

  clearAiSession: () => {
    void getClearCueApi()?.cancelAiStream()
    set({
      aiPhase: 'idle',
      aiTranscript: '',
      aiAnswer: '',
      aiError: null,
      sessionTranscripts: [],
      isPlaying: false,
    })
  },
}))
