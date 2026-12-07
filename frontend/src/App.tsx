import { useCallback, useEffect, useRef, useState } from 'react'
import { getHealth, type HealthResponse } from './api/health'
import {
  analyzePracticeQuestion,
  extractQuestionImage,
} from './api/questions'
import { ScreenPickerModal } from './components/ScreenPickerModal'
import { SettingsModal } from './components/SettingsModal'
import { useScreenCapture } from './hooks/useScreenCapture'
import type {
  PracticeAnalysisResponse,
  QuestionExtractResponse,
} from './schemas/questions'
import type { DesktopSource } from './types/desktop'
import './App.css'

type InputMode = 'capture' | 'upload'

const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024
const IMAGE_TYPES_BY_EXTENSION: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
}
const QUESTION_TYPE_LABELS: Record<string, string> = {
  numerical: 'Numerik',
  verbal: 'Verbal',
  logical: 'Logika',
  figural: 'Figural',
  other: 'Lainnya',
}

function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [healthError, setHealthError] = useState<string | null>(null)
  const [inputMode, setInputMode] = useState<InputMode>('capture')
  const [selectedImage, setSelectedImage] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<{
    file: File
    url: string
  } | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)
  const [isCapturingFrame, setIsCapturingFrame] = useState(false)
  const [isExtracting, setIsExtracting] = useState(false)
  const [extraction, setExtraction] = useState<QuestionExtractResponse | null>(
    null,
  )
  const [detectedText, setDetectedText] = useState('')
  const [autoAnalyzePractice, setAutoAnalyzePractice] = useState(false)
  const [hasReviewedText, setHasReviewedText] = useState(false)
  const [textEdited, setTextEdited] = useState(false)
  const [analysis, setAnalysis] = useState<PracticeAnalysisResponse | null>(null)
  const [analysisError, setAnalysisError] = useState<string | null>(null)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [isPickerOpen, setIsPickerOpen] = useState(false)
  const [pickerSources, setPickerSources] = useState<DesktopSource[]>([])
  const [isLoadingSources, setIsLoadingSources] = useState(false)
  const [pickerError, setPickerError] = useState<string | null>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const imagePreviewUrlRef = useRef<string | null>(null)
  const extractionRequestIdRef = useRef(0)
  const analysisRequestIdRef = useRef(0)
  const autoAnalyzePracticeRef = useRef(false)
  const {
    state: captureState,
    videoRef,
    startSharing,
    stopSharing,
    captureFrame,
  } = useScreenCapture()
  const imageUrl =
    imagePreview?.file === selectedImage ? imagePreview.url : null

  function replaceSelectedImage(file: File | null) {
    extractionRequestIdRef.current += 1
    analysisRequestIdRef.current += 1
    setIsExtracting(false)
    setExtraction(null)
    setDetectedText('')
    setHasReviewedText(false)
    setTextEdited(false)
    setAnalysis(null)
    setAnalysisError(null)
    setIsAnalyzing(false)
    if (imagePreviewUrlRef.current) {
      URL.revokeObjectURL(imagePreviewUrlRef.current)
      imagePreviewUrlRef.current = null
    }

    setSelectedImage(file)
    if (file) {
      const url = URL.createObjectURL(file)
      imagePreviewUrlRef.current = url
      setImagePreview({ file, url })
    } else {
      setImagePreview(null)
    }
  }

  const refreshHealthNow = useCallback(() => {
    getHealth()
      .then((response) => {
        setHealth(response)
        setHealthError(null)
      })
      .catch((error: unknown) => {
        setHealthError(
          error instanceof Error ? error.message : 'Backend tidak tersedia.',
        )
      })
  }, [])

  useEffect(() => {
    let active = true

    const refreshHealth = () => {
      getHealth()
        .then((response) => {
          if (active) {
            setHealth(response)
            setHealthError(null)
          }
        })
        .catch((error: unknown) => {
          if (active) {
            setHealthError(
              error instanceof Error ? error.message : 'Backend tidak tersedia.',
            )
          }
        })
    }

    refreshHealth()
    const intervalId = window.setInterval(refreshHealth, 10_000)

    return () => {
      active = false
      window.clearInterval(intervalId)
    }
  }, [])

  async function loadDesktopSources() {
    const desktopApi = window.desktopApi
    if (!desktopApi) return
    setIsLoadingSources(true)
    setPickerError(null)
    try {
      const sources = await desktopApi.getDesktopSources()
      setPickerSources(sources)
    } catch (error: unknown) {
      setPickerError(
        error instanceof Error
          ? error.message
          : 'Gagal memuat daftar layar dan jendela.',
      )
    } finally {
      setIsLoadingSources(false)
    }
  }

  function handleStartSharingClick() {
    if (window.desktopApi?.isElectron) {
      setIsPickerOpen(true)
      void loadDesktopSources()
      return
    }
    void startSharing()
  }

  async function handleSelectDesktopSource(source: DesktopSource) {
    setIsPickerOpen(false)
    try {
      await window.desktopApi?.selectDisplaySource(source.id)
      await startSharing()
    } catch (error: unknown) {
      setImageError(
        error instanceof Error
          ? error.message
          : 'Tidak dapat memulai berbagi layar.',
      )
    }
  }

  function handleClosePicker() {
    setIsPickerOpen(false)
    void window.desktopApi?.clearDisplaySource()
  }

  useEffect(
    () => () => {
      if (imagePreviewUrlRef.current) {
        URL.revokeObjectURL(imagePreviewUrlRef.current)
      }
    },
    [],
  )

  const backendReady = health?.status === 'ok'

  function changeInputMode(mode: InputMode) {
    if (mode === inputMode) return

    stopSharing()
    replaceSelectedImage(null)
    setImageError(null)
    if (imageInputRef.current) imageInputRef.current.value = ''
    setInputMode(mode)
  }

  function handleImageSelection(file: File | undefined) {
    if (!file) return

    const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
    const expectedMimeType = IMAGE_TYPES_BY_EXTENSION[extension]
    if (!expectedMimeType || (file.type && file.type !== expectedMimeType)) {
      replaceSelectedImage(null)
      setImageError('Pilih gambar berformat PNG, JPG, JPEG, atau WEBP.')
      return
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      replaceSelectedImage(null)
      setImageError('Ukuran gambar maksimal 10 MB.')
      return
    }

    setImageError(null)
    replaceSelectedImage(file)
    if (autoAnalyzePractice) void processQuestionImage(file, true)
  }

  async function handleCaptureFrame() {
    setIsCapturingFrame(true)
    setImageError(null)
    try {
      const blob = await captureFrame()
      const frame = new File([blob], `practice-frame-${Date.now()}.png`, {
        type: 'image/png',
      })
      replaceSelectedImage(frame)
      if (autoAnalyzePractice) void processQuestionImage(frame, true)
    } catch (error: unknown) {
      setImageError(
        error instanceof Error ? error.message : 'Tidak dapat mengambil cuplikan layar.',
      )
    } finally {
      setIsCapturingFrame(false)
    }
  }

  async function processQuestionImage(
    file: File,
    analyzeAutomatically: boolean,
  ) {
    const requestId = extractionRequestIdRef.current + 1
    extractionRequestIdRef.current = requestId
    analysisRequestIdRef.current += 1
    setIsExtracting(true)
    setImageError(null)
    setAnalysis(null)
    setAnalysisError(null)
    try {
      const result = await extractQuestionImage(file)
      if (requestId === extractionRequestIdRef.current) {
        setExtraction(result)
        setDetectedText(result.text)
        setHasReviewedText(false)
        setTextEdited(false)
        if (
          analyzeAutomatically &&
          autoAnalyzePracticeRef.current &&
          (!result.text.trim() || !result.needs_user_review)
        ) {
          void submitAnalysis(result.text, false, true, file)
        }
      }
    } catch (error: unknown) {
      if (requestId === extractionRequestIdRef.current) {
        setImageError(
          error instanceof Error
            ? error.message
            : 'Tidak dapat membaca teks dari gambar ini.',
        )
      }
    } finally {
      if (requestId === extractionRequestIdRef.current) {
        setIsExtracting(false)
      }
    }
  }

  function handleReadQuestion() {
    if (selectedImage) void processQuestionImage(selectedImage, false)
  }

  function handleDetectedTextChange(text: string) {
    analysisRequestIdRef.current += 1
    setDetectedText(text)
    setHasReviewedText(false)
    setTextEdited(true)
    setAnalysis(null)
    setAnalysisError(null)
    setIsAnalyzing(false)
  }

  function handleAutoAnalyzePracticeChange(enabled: boolean) {
    autoAnalyzePracticeRef.current = enabled
    analysisRequestIdRef.current += 1
    setAutoAnalyzePractice(enabled)
    setAnalysis(null)
    setAnalysisError(null)
    setIsAnalyzing(false)
    const textIsReady =
      extraction &&
      !extraction.needs_user_review &&
      !textEdited &&
      detectedText.trim()
    const imageCanBeAnalyzedWithoutText =
      extraction && selectedImage && !detectedText.trim()
    if (enabled && (textIsReady || imageCanBeAnalyzedWithoutText)) {
      void submitAnalysis(detectedText, false, true)
    } else if (enabled && selectedImage && !extraction) {
      void processQuestionImage(selectedImage, true)
    }
  }

  async function submitAnalysis(
    questionText: string,
    textReviewed: boolean,
    autoOcrApproved: boolean,
    imageOverride: File | null = selectedImage,
  ) {
    const text = questionText.trim()
    if ((!text && !imageOverride) || !autoAnalyzePracticeRef.current) return

    const requestId = analysisRequestIdRef.current + 1
    analysisRequestIdRef.current = requestId
    setIsAnalyzing(true)
    setAnalysisError(null)
    try {
      const result = await analyzePracticeQuestion(
        text,
        'practice',
        textReviewed,
        true,
        autoOcrApproved,
        imageOverride,
      )
      if (requestId === analysisRequestIdRef.current) setAnalysis(result)
    } catch (error: unknown) {
      if (requestId === analysisRequestIdRef.current) {
        setAnalysisError(
          error instanceof Error
            ? error.message
            : 'Tidak dapat menganalisis soal latihan ini.',
        )
      }
    } finally {
      if (requestId === analysisRequestIdRef.current) setIsAnalyzing(false)
    }
  }

  function handleAnalyzeQuestion() {
    if (autoAnalyzePractice && hasReviewedText) {
      void submitAnalysis(detectedText, true, false)
    }
  }

  function handleReviewTextChange(reviewed: boolean) {
    setHasReviewedText(reviewed)
  }

  const isSharing = captureState.status === 'sharing'
  const isRequesting = captureState.status === 'requesting'
  const needsTextReview =
    Boolean(extraction) &&
    (extraction?.needs_user_review === true || textEdited)
  const canRetryAnalysis =
    autoAnalyzePractice &&
    Boolean(selectedImage && extraction) &&
    (!detectedText.trim() ||
      Boolean(extraction && !extraction.needs_user_review && !textEdited))

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Beranda AI Psychotest">
          <span className="brand-mark" aria-hidden="true">
            A
          </span>
          <span>AI Psychotest</span>
        </a>
        <div className="topbar-status">
          <span className="practice-badge">
            <span className="status-dot" />
            Mode Latihan
          </span>
          <span
            className={`backend-status ${backendReady ? 'is-ready' : ''}`}
            role="status"
          >
            <span className="status-dot" />
            {healthError
              ? 'Backend tidak aktif'
              : health
                ? 'Backend terhubung'
                : 'Menghubungkan…'}
          </span>
          {window.desktopApi?.isElectron && (
            <div className="window-controls" aria-label="Kontrol jendela">
              <button
                type="button"
                className="window-control-button"
                aria-label="Perkecil jendela"
                onClick={() => void window.desktopApi?.minimizeWindow?.()}
              >
                —
              </button>
              <button
                type="button"
                className="window-control-button"
                aria-label="Perbesar atau pulihkan jendela"
                onClick={() => void window.desktopApi?.toggleMaximizeWindow?.()}
              >
                □
              </button>
              <button
                type="button"
                className="window-control-button is-close"
                aria-label="Tutup aplikasi"
                onClick={() => void window.desktopApi?.closeWindow?.()}
              >
                ✕
              </button>
            </div>
          )}
        </div>
      </header>

      <section className="workspace" aria-label="Ruang latihan">
        <div className="toolbar-row">
          <nav className="input-tabs" aria-label="Masukan soal">
            <button
              className={`tab-button ${inputMode === 'capture' ? 'is-selected' : ''}`}
              type="button"
              aria-pressed={inputMode === 'capture'}
              onClick={() => changeInputMode('capture')}
            >
              <span aria-hidden="true">▣</span>
              Bagikan Layar
            </button>
            <button
              className={`tab-button ${inputMode === 'upload' ? 'is-selected' : ''}`}
              type="button"
              aria-pressed={inputMode === 'upload'}
              onClick={() => changeInputMode('upload')}
            >
              <span aria-hidden="true">↑</span>
              Unggah Gambar
            </button>
          </nav>
          <button
            className="settings-button"
            type="button"
            onClick={() => setIsSettingsOpen(true)}
          >
            <span aria-hidden="true">⚙</span>
            Pengaturan
          </button>
        </div>

        <section className="auto-practice-card" aria-label="Persetujuan analisis latihan">
          <label className="auto-practice-option">
            <input
              type="checkbox"
              checked={autoAnalyzePractice}
              disabled={isExtracting || isAnalyzing}
              onChange={(event) =>
                handleAutoAnalyzePracticeChange(event.currentTarget.checked)
              }
            />
            <span>
              <strong>Analisis otomatis (Mode Latihan)</strong>
              <small>
                Konfirmasi soal latihan &amp; setuju kirim teks/gambar ke Gemini.
              </small>
            </span>
          </label>
          {health?.providers.llm === 'not_configured' && (
            <p className="provider-setup-note" role="status">
              API key belum diatur. Buka Pengaturan untuk memasukkan GOOGLE_API_KEY.
            </p>
          )}
        </section>

        <input
          ref={imageInputRef}
          className="visually-hidden"
          type="file"
          accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
          aria-label="Pilih gambar PNG, JPG, JPEG, atau WEBP"
          onChange={(event) => {
            handleImageSelection(event.currentTarget.files?.[0])
            event.currentTarget.value = ''
          }}
        />

        <section className="preview-card" aria-label="Pratinjau soal">
          <div className="preview-stage">
            {inputMode === 'capture' && isSharing ? (
              <>
                <video
                  ref={videoRef}
                  className="live-preview"
                  autoPlay
                  muted
                  playsInline
                  aria-label="Pratinjau langsung berbagi layar"
                />
                <span className="live-indicator">
                  <span className="status-dot" />
                  PRATINJAU LANGSUNG
                </span>
              </>
            ) : inputMode === 'upload' && selectedImage && imageUrl ? (
              <img
                className="image-preview"
                src={imageUrl}
                alt={`Pratinjau gambar soal: ${selectedImage.name}`}
              />
            ) : (
              <div className="preview-placeholder">
                <div className="preview-icon" aria-hidden="true">
                  <span />
                </div>
                <h2>
                  {inputMode === 'upload'
                    ? selectedImage
                      ? 'Menyiapkan pratinjau…'
                      : 'Unggah gambar soal'
                    : isRequesting
                      ? 'Pilih layar…'
                      : 'Belum ada layar dipilih'}
                </h2>
                {inputMode === 'upload' && (
                  <button
                    className="primary-button"
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                  >
                    {selectedImage ? 'Pilih Gambar Lain' : 'Pilih Gambar'}
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="preview-footer">
            <span>
              <span
                className={`status-dot ${isSharing ? '' : 'muted'}`}
              />
              {inputMode === 'upload'
                ? selectedImage
                  ? `Gambar dipilih: ${selectedImage.name}`
                  : 'Belum ada gambar yang dipilih'
                : isSharing
                  ? selectedImage
                    ? 'Berbagi aktif · cuplikan sudah diambil'
                    : 'Berbagi aktif · pratinjau langsung'
                  : isRequesting
                    ? 'Menunggu pilihan layar…'
                    : 'Belum ada layar yang dipilih'}
            </span>
            {inputMode === 'capture' ? (
              isSharing ? (
                <div className="preview-actions">
                  <button
                    type="button"
                    className="capture-button"
                    onClick={() => void handleCaptureFrame()}
                    disabled={isCapturingFrame || isExtracting || isAnalyzing}
                  >
                    {isCapturingFrame
                      ? 'Mengambil cuplikan…'
                      : isExtracting
                        ? 'Membaca…'
                        : isAnalyzing
                          ? 'Menganalisis…'
                          : autoAnalyzePractice
                            ? 'Ambil & Jawab'
                            : 'Ambil Cuplikan'}
                  </button>
                  {selectedImage && !autoAnalyzePractice && (
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => void handleReadQuestion()}
                      disabled={isExtracting || isAnalyzing}
                    >
                      {isExtracting ? 'Membaca…' : 'Baca Soal'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="stop-button"
                    onClick={stopSharing}
                  >
                    Hentikan Berbagi
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="primary-button"
                  onClick={handleStartSharingClick}
                  disabled={isRequesting}
                >
                  {isRequesting ? 'Menunggu browser…' : 'Mulai / Pilih Layar'}
                </button>
              )
            ) : selectedImage ? (
              <div className="preview-actions">
                <button
                  type="button"
                  className="capture-button"
                  onClick={() => imageInputRef.current?.click()}
                >
                  Ganti Gambar
                </button>
                {!autoAnalyzePractice && (
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => void handleReadQuestion()}
                    disabled={isExtracting}
                  >
                    {isExtracting ? 'Membaca…' : 'Baca Soal'}
                  </button>
                )}
              </div>
            ) : null}
          </div>
        </section>

        {captureState.error && inputMode === 'capture' && (
          <p className="error-message" role="alert">
            {captureState.error}
          </p>
        )}
        {imageError && (
          <p className="error-message" role="alert">
            {imageError}
          </p>
        )}
        {healthError && (
          <p className="error-message" role="alert">
            Tidak dapat terhubung ke backend lokal: {healthError}. Jalankan
            backend mengikuti petunjuk di README.
          </p>
        )}

        <section className="results-card" aria-label="Hasil soal">
          <div className="results-heading">
            <h2>{isAnalyzing ? 'Menganalisis…' : 'Hasil'}</h2>
            {analysis && (
              <span className="coming-soon">
                {QUESTION_TYPE_LABELS[analysis.question_type] ??
                  analysis.question_type}
              </span>
            )}
          </div>
          {extraction && (
            <details
              className="question-text-details"
              open={needsTextReview}
            >
              <summary>
                Teks yang terbaca
                <span>{Math.round(extraction.confidence * 100)}% keyakinan OCR · ubah</span>
              </summary>
              <div className="detected-text-section">
                <textarea
                  id="detected-question-text"
                  className="detected-textarea"
                  aria-label="Teks soal yang terbaca"
                  value={detectedText}
                  onChange={(event) =>
                    handleDetectedTextChange(event.currentTarget.value)
                  }
                  rows={Math.min(
                    10,
                    Math.max(4, detectedText.split('\n').length + 1),
                  )}
                  placeholder="Tidak ada teks yang terbaca. Masukkan atau koreksi teks soal di sini."
                />
                {extraction.needs_user_review && (
                  <p className="review-warning" role="status">
                    {detectedText.trim()
                      ? 'Hasil OCR belum meyakinkan. Koreksi teks sebelum analisis.'
                      : 'Teks tidak terbaca. Aktifkan analisis otomatis agar Gemini dapat memeriksa gambar.'}
                  </p>
                )}
                {extraction.uncertainties.map((uncertainty) => (
                  <p className="result-empty" key={uncertainty}>
                    {uncertainty}
                  </p>
                ))}
                {needsTextReview && (
                  <div className="review-controls">
                    <label className="consent-option">
                      <input
                        type="checkbox"
                        checked={hasReviewedText}
                        disabled={!detectedText.trim()}
                        onChange={(event) =>
                          handleReviewTextChange(event.currentTarget.checked)
                        }
                      />
                      Saya sudah memeriksa atau mengoreksi teks ini.
                    </label>
                    <button
                      type="button"
                      className="primary-button"
                      onClick={handleAnalyzeQuestion}
                      disabled={
                        !autoAnalyzePractice ||
                        !hasReviewedText ||
                        !detectedText.trim() ||
                        isAnalyzing
                      }
                    >
                      Analisis Teks yang Dikoreksi
                    </button>
                  </div>
                )}
              </div>
            </details>
          )}
          {analysisError && (
            <>
              <p className="error-message" role="alert">
                {analysisError}
              </p>
              {canRetryAnalysis && !isAnalyzing && (
                <button
                  type="button"
                  className="primary-button"
                  onClick={() =>
                    void submitAnalysis(detectedText, false, true)
                  }
                >
                  Coba Analisis Lagi
                </button>
              )}
            </>
          )}
          <div className="result-grid">
            <div className="result-item">
              <span className="result-label">Jenis Soal</span>
              <span className="result-empty">
                {analysis
                  ? QUESTION_TYPE_LABELS[analysis.question_type] ?? analysis.question_type
                  : '—'}
              </span>
            </div>
            <div className="result-item">
              <span className="result-label">Jawaban Latihan</span>
              <span className="result-answer">
                {analysis?.practice_answer ?? '—'}
              </span>
            </div>
            <div className="result-item">
              <span className="result-label">Penjelasan</span>
              {analysis ? (
                <ol className="explanation-list">
                  {analysis.explanation.map((step, index) => (
                    <li key={`${index}-${step}`}>{step}</li>
                  ))}
                </ol>
              ) : (
                <span className="result-empty">—</span>
              )}
            </div>
            <div className="result-item">
              <span className="result-label">Tingkat Keyakinan</span>
              <span className="result-empty">
                {analysis
                  ? `${Math.round(analysis.confidence * 100)}%`
                  : '—'}
              </span>
              {analysis?.needs_user_review && (
                <span className="review-warning">Sebaiknya periksa kembali jawaban ini.</span>
              )}
              {analysis?.uncertainties.map((uncertainty) => (
                <span className="result-empty" key={uncertainty}>
                  {uncertainty}
                </span>
              ))}
            </div>
          </div>
        </section>
      </section>
      {isPickerOpen && (
        <ScreenPickerModal
          sources={pickerSources}
          isLoading={isLoadingSources}
          error={pickerError}
          onSelect={(source) => void handleSelectDesktopSource(source)}
          onRefresh={() => void loadDesktopSources()}
          onClose={handleClosePicker}
        />
      )}
      {isSettingsOpen && (
        <SettingsModal
          onClose={() => setIsSettingsOpen(false)}
          onSaved={refreshHealthNow}
        />
      )}
    </main>
  )
}

export default App
