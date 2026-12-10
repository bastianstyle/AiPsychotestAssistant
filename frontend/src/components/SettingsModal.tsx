import { useEffect, useState } from 'react'
import {
  PROVIDER_OPTIONS,
  getProviderOption,
  getSettings,
  updateSettings,
  type LLMProviderId,
} from '../api/settings'
import { useTeleprompterStore } from '../store/useTeleprompterStore'

interface SettingsModalProps {
  onClose: () => void
  onSaved: () => void
}

export function SettingsModal({ onClose, onSaved }: SettingsModalProps) {
  const [providerInput, setProviderInput] = useState<LLMProviderId>('gemini')
  const [configuredProviders, setConfiguredProviders] = useState<
    Partial<Record<LLMProviderId, boolean>>
  >({})
  const [hasApiKey, setHasApiKey] = useState(false)
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [modelInput, setModelInput] = useState('gemini-3.5-flash-lite')
  const [useCustomModel, setUseCustomModel] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)

  const aiConfig = useTeleprompterStore((s) => s.aiConfig)
  const aiStatus = useTeleprompterStore((s) => s.aiStatus)
  const privacyShield = useTeleprompterStore((s) => s.privacyShield)
  const saveApiKeys = useTeleprompterStore((s) => s.saveApiKeys)
  const updateAiConfig = useTeleprompterStore((s) => s.updateAiConfig)
  const togglePrivacyShield = useTeleprompterStore((s) => s.togglePrivacyShield)

  const isElectron = Boolean(window.clearCueAPI)
  const activeProvider = getProviderOption(providerInput)

  useEffect(() => {
    let active = true
    getSettings()
      .then((settings) => {
        if (!active) return
        const currentProvider = settings.provider || 'gemini'
        const option = getProviderOption(currentProvider)
        const mergedConfigured: Partial<Record<LLMProviderId, boolean>> = {
          ...(aiStatus.configuredProviders ?? {}),
          ...(settings.configured_providers ?? {
            [currentProvider]: settings.has_api_key,
          }),
        }
        if (aiStatus.hasGroqKey) mergedConfigured.groq = true
        if (aiStatus.hasGeminiKey) mergedConfigured.gemini = true

        setProviderInput(currentProvider)
        setHasApiKey(Boolean(mergedConfigured[currentProvider]))
        setConfiguredProviders(mergedConfigured)
        setModelInput(settings.model || option.defaultModel)
        setUseCustomModel(
          !option.models.some((m) => m.value === settings.model),
        )
      })
      .catch((err: unknown) => {
        if (!active) return
        setError(
          err instanceof Error ? err.message : 'Gagal memuat pengaturan.',
        )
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
    const savedModel =
      aiConfig.providerModels?.[nextProvider] || option.defaultModel
    setProviderInput(nextProvider)
    setModelInput(savedModel)
    setUseCustomModel(!option.models.some((m) => m.value === savedModel))
    setApiKeyInput('')
    setHasApiKey(Boolean(configuredProviders[nextProvider]))
    setError(null)
    setSavedMessage(null)
  }

  async function handleClearProviderKey() {
    setError(null)
    setSavedMessage(null)
    try {
      const updated = await updateSettings({
        provider: providerInput,
        api_key: '',
      })
      if (window.clearCueAPI) {
        await saveApiKeys({
          provider: providerInput,
          apiKey: '',
          activateProvider: true,
        })
      }
      setHasApiKey(updated.has_api_key)
      setConfiguredProviders(updated.configured_providers ?? {})
      setApiKeyInput('')
      setSavedMessage(`API Key ${activeProvider.name} dihapus.`)
      onSaved()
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

    const trimmedApiKey = apiKeyInput.trim()
    const trimmedModel = modelInput.trim() || activeProvider.defaultModel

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
      setProviderInput(updated.provider)
      setHasApiKey(updated.has_api_key)
      setConfiguredProviders(
        updated.configured_providers ?? {
          [updated.provider]: updated.has_api_key,
        },
      )
      setModelInput(updated.model)
      setUseCustomModel(!option.models.some((m) => m.value === updated.model))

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

      setApiKeyInput('')
      setSavedMessage(
        isElectron
          ? `Pengaturan ${option.name} tersimpan & disinkronkan.`
          : `Pengaturan ${option.name} tersimpan.`,
      )
      onSaved()
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <p className="eyebrow">KONFIGURASI TERPADU</p>
            <h2 id="settings-modal-title">Pengaturan AI &amp; Privasi</h2>
          </div>
          <button
            type="button"
            className="modal-close"
            aria-label="Tutup pengaturan"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        {isLoading ? (
          <p className="modal-empty">Memuat pengaturan…</p>
        ) : (
          <form className="settings-form" onSubmit={(e) => void handleSubmit(e)}>
            <label className="settings-field">
              <span>Penyedia AI (Psychotest &amp; Teleprompter)</span>
              <select
                value={providerInput}
                onChange={(event) =>
                  handleProviderChange(
                    event.currentTarget.value as LLMProviderId,
                  )
                }
              >
                {PROVIDER_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                    {configuredProviders[option.id] ? ' ✓' : ''}
                  </option>
                ))}
              </select>
            </label>

            <label className="settings-field">
              <span>{activeProvider.keyLabel}</span>
              <div className="settings-inline-row">
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={(event) => setApiKeyInput(event.currentTarget.value)}
                  placeholder={
                    hasApiKey
                      ? 'Sudah tersimpan (isi untuk mengganti)'
                      : activeProvider.keyPlaceholder
                  }
                  autoComplete="off"
                />
                {hasApiKey && (
                  <button
                    type="button"
                    className="stop-button"
                    onClick={() => void handleClearProviderKey()}
                  >
                    Hapus
                  </button>
                )}
              </div>
              <small>{activeProvider.keyHint}</small>
            </label>

            <label className="settings-field">
              <span>Model {activeProvider.name}</span>
              <select
                value={
                  useCustomModel ||
                  !activeProvider.models.some((m) => m.value === modelInput)
                    ? 'custom'
                    : modelInput
                }
                onChange={(event) => {
                  const val = event.currentTarget.value
                  if (val === 'custom') {
                    setUseCustomModel(true)
                  } else {
                    setUseCustomModel(false)
                    setModelInput(val)
                  }
                }}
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
                  onChange={(event) => setModelInput(event.currentTarget.value)}
                  placeholder={`Contoh: ${activeProvider.defaultModel}`}
                  required
                />
              )}
            </label>

            {isElectron && (
              <label className="settings-toggle-row">
                <input
                  type="checkbox"
                  checked={privacyShield}
                  onChange={togglePrivacyShield}
                />
                <span>
                  <strong>Privacy Shield</strong>
                  <small>
                    Sembunyikan jendela aplikasi dari tangkap layar (Zoom,
                    Meet, Teams, OBS).
                  </small>
                </span>
              </label>
            )}

            {error && (
              <p className="error-message" role="alert">
                {error}
              </p>
            )}
            {savedMessage && (
              <p className="settings-saved" role="status">
                {savedMessage}
              </p>
            )}

            <div className="modal-footer">
              <button type="button" className="stop-button" onClick={onClose}>
                Tutup
              </button>
              <button
                type="submit"
                className="primary-button"
                disabled={isSaving}
              >
                {isSaving ? 'Menyimpan…' : 'Simpan'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
