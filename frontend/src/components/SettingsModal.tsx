import { useEffect, useState } from 'react'
import { getSettings, updateSettings } from '../api/settings'

interface SettingsModalProps {
  onClose: () => void
  onSaved: () => void
}

export function SettingsModal({ onClose, onSaved }: SettingsModalProps) {
  const [hasApiKey, setHasApiKey] = useState(false)
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [modelInput, setModelInput] = useState('gemini-3.5-flash-lite')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    getSettings()
      .then((settings) => {
        if (!active) return
        setHasApiKey(settings.has_api_key)
        setModelInput(settings.model)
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
  }, [])

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSaving(true)
    setError(null)
    setSavedMessage(null)

    try {
      const payload: { api_key?: string; model?: string } = {
        model: modelInput.trim(),
      }
      if (apiKeyInput.trim()) {
        payload.api_key = apiKeyInput.trim()
      }
      const updated = await updateSettings(payload)
      setHasApiKey(updated.has_api_key)
      setModelInput(updated.model)
      setApiKeyInput('')
      setSavedMessage('Pengaturan tersimpan.')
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
            <p className="eyebrow">KONFIGURASI LOKAL</p>
            <h2 id="settings-modal-title">Pengaturan AI</h2>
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
              <span>Google API Key (Gemini)</span>
              <input
                type="password"
                value={apiKeyInput}
                onChange={(event) => setApiKeyInput(event.currentTarget.value)}
                placeholder={
                  hasApiKey
                    ? 'Sudah tersimpan (kosongkan jika tidak ingin mengubah)'
                    : 'Masukkan GOOGLE_API_KEY'
                }
                autoComplete="off"
              />
              <small>
                Disimpan hanya secara lokal di konfigurasi backend, tidak pernah
                dikirim ke frontend.
              </small>
            </label>

            <label className="settings-field">
              <span>Model Gemini</span>
              <input
                type="text"
                value={modelInput}
                onChange={(event) => setModelInput(event.currentTarget.value)}
                placeholder="gemini-3.5-flash-lite"
                required
              />
            </label>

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
