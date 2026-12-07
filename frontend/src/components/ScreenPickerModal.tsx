import type { DesktopSource } from '../types/desktop'

interface ScreenPickerModalProps {
  sources: DesktopSource[]
  isLoading: boolean
  error: string | null
  onSelect: (source: DesktopSource) => void
  onRefresh: () => void
  onClose: () => void
}

export function ScreenPickerModal({
  sources,
  isLoading,
  error,
  onSelect,
  onRefresh,
  onClose,
}: ScreenPickerModalProps) {
  const screens = sources.filter((source) => source.kind === 'screen')
  const windows = sources.filter((source) => source.kind === 'window')

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="screen-picker-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="modal-panel modal-panel-wide">
        <div className="modal-header">
          <div>
            <p className="eyebrow">BAGIKAN LAYAR</p>
            <h2 id="screen-picker-title">Pilih layar atau jendela</h2>
          </div>
          <button
            type="button"
            className="modal-close"
            aria-label="Tutup pemilih layar"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}

        {isLoading ? (
          <p className="modal-empty">Memuat daftar layar dan jendela…</p>
        ) : sources.length === 0 ? (
          <p className="modal-empty">
            Tidak ada layar atau jendela yang dapat dibagikan.
          </p>
        ) : (
          <div className="picker-groups">
            {screens.length > 0 && (
              <div className="picker-group">
                <h3>Seluruh Layar</h3>
                <div className="picker-grid">
                  {screens.map((source) => (
                    <button
                      key={source.id}
                      type="button"
                      className="picker-card"
                      onClick={() => onSelect(source)}
                    >
                      <img src={source.thumbnailDataUrl} alt={source.name} />
                      <span>{source.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {windows.length > 0 && (
              <div className="picker-group">
                <h3>Jendela Aplikasi</h3>
                <div className="picker-grid">
                  {windows.map((source) => (
                    <button
                      key={source.id}
                      type="button"
                      className="picker-card"
                      onClick={() => onSelect(source)}
                    >
                      <img src={source.thumbnailDataUrl} alt={source.name} />
                      <span>{source.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="modal-footer">
          <button
            type="button"
            className="capture-button"
            onClick={onRefresh}
            disabled={isLoading}
          >
            Muat Ulang
          </button>
          <button type="button" className="stop-button" onClick={onClose}>
            Batal
          </button>
        </div>
      </div>
    </div>
  )
}
