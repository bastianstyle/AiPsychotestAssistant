import { useEffect, useState } from 'react'
import { Check, KeyRound, ShieldCheck, Sparkles, X } from 'lucide-react'
import {
  PROVIDER_OPTIONS,
  getProviderOption,
  getSettings,
  updateSettings,
  type LLMProviderId,
} from '../../api/settings'
import { useTeleprompterStore } from '../../store/useTeleprompterStore'
import type { AiLanguage, AudioSourceMode } from '../../types/clearcue'

interface AiSettingsDrawerProps {
  onGeminiSynced?: () => void
}

export function AiSettingsDrawer({ onGeminiSynced }: AiSettingsDrawerProps) {
  const isAiSettingsOpen = useTeleprompterStore((s) => s.isAiSettingsOpen)
  const isLocked = useTeleprompterStore((s) => s.isLocked)

  if (!isAiSettingsOpen || isLocked) {
    return null
  }

  return <AiSettingsDrawerPanel onGeminiSynced={onGeminiSynced} />
}

function AiSettingsDrawerPanel({ onGeminiSynced }: AiSettingsDrawerProps) {
  const aiConfig = useTeleprompterStore((s) => s.aiConfig)
  const aiStatus = useTeleprompterStore((s) => s.aiStatus)

  const setAiSettingsOpen = useTeleprompterStore((s) => s.setAiSettingsOpen)
  const updateAiConfig = useTeleprompterStore((s) => s.updateAiConfig)
  const saveApiKeys = useTeleprompterStore((s) => s.saveApiKeys)

  const [providerInput, setProviderInput] = useState<LLMProviderId>(
    aiConfig.llmProvider || 'gemini',
  )
  const [configuredProviders, setConfiguredProviders] = useState<
    Partial<Record<LLMProviderId, boolean>>
  >({})
  const [hasApiKey, setHasApiKey] = useState(false)
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [modelInput, setModelInput] = useState(
    aiConfig.llmModel || 'gemini-3.5-flash-lite',
  )
  const [useCustomModel, setUseCustomModel] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)

  const isElectron = Boolean(window.clearCueAPI)
  const activeProvider = getProviderOption(providerInput)

  useEffect(() => {
    let active = true

    getSettings()
      .then((settings) => {
        if (!active) return
        const currentProvider =
          settings.provider || aiConfig.llmProvider || 'gemini'
        const option = getProviderOption(currentProvider)
        const mergedConfigured: Partial<Record<LLMProviderId, boolean>> = {
          ...(aiStatus.configuredProviders ?? {}),
          ...(settings.configured_providers ?? {
            [currentProvider]: settings.has_api_key,
          }),
        }
        if (aiStatus.hasGroqKey) mergedConfigured.groq = true
        if (aiStatus.hasGeminiKey) mergedConfigured.gemini = true

        const resolvedModel = settings.model || option.defaultModel
        setProviderInput(currentProvider)
        setConfiguredProviders(mergedConfigured)
        setHasApiKey(Boolean(mergedConfigured[currentProvider]))
        setModelInput(resolvedModel)
        setUseCustomModel(!option.models.some((m) => m.value === resolvedModel))
        updateAiConfig({
          llmProvider: currentProvider,
          llmModel: resolvedModel,
          providerModels: { [currentProvider]: resolvedModel },
        })
      })
      .catch(() => {
        if (!active) return
        const fallbackProvider = aiConfig.llmProvider || 'gemini'
        const option = getProviderOption(fallbackProvider)
        const fallbackConfigured: Partial<Record<LLMProviderId, boolean>> = {
          ...(aiStatus.configuredProviders ?? {}),
          ...(aiStatus.hasGroqKey ? { groq: true } : {}),
          ...(aiStatus.hasGeminiKey ? { gemini: true } : {}),
        }
        const fallbackModel =
          aiConfig.providerModels?.[fallbackProvider] ||
          aiConfig.llmModel ||
          option.defaultModel
        setProviderInput(fallbackProvider)
        setConfiguredProviders(fallbackConfigured)
        setHasApiKey(Boolean(fallbackConfigured[fallbackProvider]))
        setModelInput(fallbackModel)
        setUseCustomModel(!option.models.some((m) => m.value === fallbackModel))
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function handleProviderChange(nextProvider: LLMProviderId) {
    const option = getProviderOption(nextProvider)
    const savedModelForProvider =
      aiConfig.providerModels?.[nextProvider] || option.defaultModel
    setProviderInput(nextProvider)
    setModelInput(savedModelForProvider)
    setUseCustomModel(
      !option.models.some((m) => m.value === savedModelForProvider),
    )
    setApiKeyInput('')
    setHasApiKey(Boolean(configuredProviders[nextProvider]))
    setError(null)
    setSavedMessage(null)
  }

  async function handleClearProviderKey() {
    setError(null)
    setSavedMessage(null)
    try {
      let nextConfigured: Partial<Record<LLMProviderId, boolean>> = {
        ...configuredProviders,
        [providerInput]: false,
      }
      try {
        const updated = await updateSettings({
          provider: providerInput,
          api_key: '',
        })
        nextConfigured = {
          ...nextConfigured,
          ...(updated.configured_providers ?? {}),
          [providerInput]: updated.has_api_key,
        }
      } catch {
        // Allow Electron local key deletion even if backend is temporarily unreachable
      }

      if (window.clearCueAPI) {
        await saveApiKeys({
          provider: providerInput,
          apiKey: '',
          activateProvider: true,
        })
      }

      setHasApiKey(Boolean(nextConfigured[providerInput]))
      setConfiguredProviders(nextConfigured)
      setApiKeyInput('')
      setSavedMessage(`API Key ${activeProvider.name} dihapus.`)
      onGeminiSynced?.()
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : `Gagal menghapus API key ${activeProvider.name}.`,
      )
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSaving(true)
    setError(null)
    setSavedMessage(null)

    const trimmedModel = modelInput.trim() || activeProvider.defaultModel
    const trimmedApiKey = apiKeyInput.trim()

    try {
      const payload: {
        provider: LLMProviderId
        api_key?: string
        model?: string
      } = {
        provider: providerInput,
        model: trimmedModel,
      }
      if (trimmedApiKey) {
        payload.api_key = trimmedApiKey
      }

      const updated = await updateSettings(payload)
      const option = getProviderOption(updated.provider)
      const nextConfigured: Partial<Record<LLMProviderId, boolean>> = {
        ...configuredProviders,
        ...(updated.configured_providers ?? {
          [updated.provider]: updated.has_api_key,
        }),
      }

      if (window.clearCueAPI) {
        await saveApiKeys({
          provider: updated.provider,
          ...(trimmedApiKey ? { apiKey: trimmedApiKey } : {}),
          model: updated.model,
          activateProvider: true,
        })
      }

      updateAiConfig({
        llmProvider: updated.provider,
        llmModel: updated.model,
        providerModels: { [updated.provider]: updated.model },
        ...(updated.provider === 'gemini'
          ? { geminiModel: updated.model }
          : {}),
      })

      setProviderInput(updated.provider)
      setHasApiKey(updated.has_api_key)
      setConfiguredProviders(nextConfigured)
      setModelInput(updated.model)
      setUseCustomModel(!option.models.some((m) => m.value === updated.model))
      setApiKeyInput('')
      setSavedMessage(
        isElectron
          ? `Pengaturan ${option.name} tersimpan & disinkronkan.`
          : `Pengaturan ${option.name} tersimpan.`,
      )
      onGeminiSynced?.()
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <aside className="no-drag editor-scrollbar absolute inset-x-0 bottom-0 top-[41px] z-20 overflow-y-auto bg-zinc-950/95 p-3 text-xs text-zinc-200 backdrop-blur-lg">
      <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
          <span className="font-semibold text-zinc-100">
            Pengaturan AI &amp; API Key (Tersinkronisasi dengan Psychotest)
          </span>
          {isElectron && aiStatus.encryptionAvailable && (
            <span
              className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300"
              title="API key dienkripsi melalui OS safeStorage"
            >
              <ShieldCheck className="h-3 w-3" />
              safeStorage
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setAiSettingsOpen(false)}
          className="rounded-md p-1 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
          title="Tutup pengaturan AI"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {isLoading ? (
        <p className="py-4 text-center text-zinc-400">Memuat pengaturan…</p>
      ) : (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
        >
          {/* Kolom Kiri: Pengaturan Penyedia AI, API Key & Model */}
          <div className="space-y-2.5 rounded-lg border border-white/10 bg-zinc-900/50 p-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-300">
              <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
              <span>Konfigurasi Penyedia AI &amp; API Key</span>
            </div>

            <label className="block space-y-1">
              <span className="block text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                Penyedia AI (Psychotest &amp; Teleprompter)
              </span>
              <select
                value={providerInput}
                onChange={(e) =>
                  handleProviderChange(e.currentTarget.value as LLMProviderId)
                }
                className="w-full rounded-md border border-white/10 bg-zinc-900 px-2 py-1.5 text-[11px] text-zinc-100 outline-none focus:border-emerald-400/50"
              >
                {PROVIDER_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                    {configuredProviders[option.id] ? ' ✓' : ''}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="block text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                {activeProvider.keyLabel}
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.currentTarget.value)}
                  placeholder={
                    hasApiKey
                      ? 'Sudah tersimpan (isi untuk mengganti)'
                      : activeProvider.keyPlaceholder
                  }
                  autoComplete="off"
                  className="flex-1 rounded-md border border-white/10 bg-zinc-950/80 px-2 py-1.5 text-[11px] text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-emerald-400/50"
                />
                {hasApiKey && (
                  <button
                    type="button"
                    onClick={() => void handleClearProviderKey()}
                    className="rounded-md border border-white/10 px-2 py-1.5 text-[10px] font-medium text-zinc-300 transition hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-300"
                  >
                    Hapus
                  </button>
                )}
              </div>
              <small className="block text-[10px] leading-snug text-zinc-500">
                {activeProvider.keyHint}
              </small>
            </label>

            <label className="block space-y-1">
              <span className="block text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                Model {activeProvider.name}
              </span>
              <select
                value={
                  useCustomModel ||
                  !activeProvider.models.some((m) => m.value === modelInput)
                    ? 'custom'
                    : modelInput
                }
                onChange={(e) => {
                  const val = e.currentTarget.value
                  if (val === 'custom') {
                    setUseCustomModel(true)
                  } else {
                    setUseCustomModel(false)
                    setModelInput(val)
                  }
                }}
                className="w-full rounded-md border border-white/10 bg-zinc-900 px-2 py-1.5 text-[11px] text-zinc-100 outline-none focus:border-emerald-400/50"
              >
                {activeProvider.models.map((preset) => (
                  <option key={preset.value} value={preset.value}>
                    {preset.label}
                  </option>
                ))}
                <option value="custom">Model kustom lainnya…</option>
              </select>
              {(useCustomModel ||
                !activeProvider.models.some((m) => m.value === modelInput)) && (
                <input
                  type="text"
                  value={modelInput}
                  onChange={(e) => setModelInput(e.currentTarget.value)}
                  placeholder={`Contoh: ${activeProvider.defaultModel}`}
                  required
                  className="mt-1 w-full rounded-md border border-white/10 bg-zinc-950/80 px-2 py-1.5 text-[11px] text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-emerald-400/50"
                />
              )}
            </label>

            {error && (
              <p role="alert" className="text-[11px] text-rose-400">
                {error}
              </p>
            )}
            {savedMessage && (
              <p
                role="status"
                className="inline-flex items-center gap-1 text-[11px] text-emerald-300"
              >
                <Check className="h-3.5 w-3.5" />
                {savedMessage}
              </p>
            )}

            <div className="flex items-center justify-end gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setAiSettingsOpen(false)}
                className="rounded-md border border-white/10 px-2.5 py-1 text-[11px] text-zinc-300 transition hover:bg-white/10"
              >
                Tutup
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1 rounded-md bg-emerald-500/25 px-3 py-1 text-[11px] font-medium text-emerald-200 transition hover:bg-emerald-500/35 disabled:opacity-50"
              >
                {isSaving ? 'Menyimpan…' : 'Simpan'}
              </button>
            </div>
          </div>

          {/* Kolom Kanan: Sumber Audio, Bahasa & Konteks Pembicara */}
          <div className="flex flex-col space-y-2.5 rounded-lg border border-white/10 bg-zinc-900/40 p-2.5">
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="block text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                  Sumber Audio (Ctrl+Shift+A)
                </span>
                <select
                  value={aiConfig.audioSource}
                  onChange={(e) =>
                    updateAiConfig({
                      audioSource: e.target.value as AudioSourceMode,
                    })
                  }
                  className="w-full rounded-md border border-white/10 bg-zinc-900 px-2 py-1.5 text-[11px] text-zinc-100 outline-none focus:border-emerald-400/50"
                >
                  <option value="system">System Audio</option>
                  <option value="microphone">Microphone</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                  Bahasa Jawaban
                </span>
                <select
                  value={aiConfig.language}
                  onChange={(e) =>
                    updateAiConfig({ language: e.target.value as AiLanguage })
                  }
                  className="w-full rounded-md border border-white/10 bg-zinc-900 px-2 py-1.5 text-[11px] text-zinc-100 outline-none focus:border-emerald-400/50"
                >
                  <option value="auto">Auto (ID/EN)</option>
                  <option value="id">Indonesia</option>
                  <option value="en">English</option>
                </select>
              </label>
            </div>

            <label className="flex flex-1 flex-col space-y-1">
              <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                Konteks Pembicara / Catatan CV (Opsional)
              </span>
              <textarea
                value={aiConfig.userContext}
                onChange={(e) =>
                  updateAiConfig({ userContext: e.target.value })
                }
                placeholder="Tempelkan peran, tech stack, pencapaian, atau catatan proyek Anda agar jawaban Live AI Q&A sesuai latar belakang Anda."
                className="editor-scrollbar min-h-[150px] flex-1 resize-none rounded-lg border border-white/10 bg-zinc-950/70 p-2 text-[11px] leading-relaxed text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-emerald-400/50"
              />
            </label>
          </div>
        </form>
      )}
    </aside>
  )
}
