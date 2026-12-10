import {
  GripHorizontal,
  Lock,
  Minus,
  Monitor,
  ScanText,
  Settings,
  Shield,
  ShieldAlert,
  Sparkles,
  Square,
  Unlock,
  Upload,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getHealth, type HealthResponse } from './api/health'
import {
  analyzePracticeQuestion,
  extractQuestionImage,
} from './api/questions'
import { ScreenPickerModal } from './components/ScreenPickerModal'
import { SettingsModal } from './components/SettingsModal'
import { TeleprompterWorkspace } from './components/teleprompter/TeleprompterWorkspace'
import { useAudioCapture } from './hooks/useAudioCapture'
import { useAutoScroll } from './hooks/useAutoScroll'
import { useScreenCapture } from './hooks/useScreenCapture'
import type {
  PracticeAnalysisResponse,
  QuestionExtractResponse,
} from './schemas/questions'
import { useTeleprompterStore } from './store/useTeleprompterStore'
import type { DesktopSource } from './types/desktop'
import './App.css'

const MANUAL_NUDGE_PX = 64
const SPEED_STEP_PX = 8
const QUESTION_TIMEOUT_SECONDS = 30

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
  const [autoAnalyzePractice, setAutoAnalyzePractice] = useState(true)
  const [textEdited, setTextEdited] = useState(false)
  const [analysis, setAnalysis] = useState<PracticeAnalysisResponse | null>(null)
  const [analysisError, setAnalysisError] = useState<string | null>(null)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [isPickerOpen, setIsPickerOpen] = useState(false)
  const [pickerSources, setPickerSources] = useState<DesktopSource[]>([])
  const [isLoadingSources, setIsLoadingSources] = useState(false)
  const [pickerError, setPickerError] = useState<string | null>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)

  const appMode = useTeleprompterStore((s) => s.appMode)
  const isLocked = useTeleprompterStore((s) => s.isLocked)
  const privacyShield = useTeleprompterStore((s) => s.privacyShield)
  const opacity = useTeleprompterStore((s) => s.opacity)
  const isPlaying = useTeleprompterStore((s) => s.isPlaying)
  const scrollSpeed = useTeleprompterStore((s) => s.scrollSpeed)
  const hydrateTeleprompter = useTeleprompterStore((s) => s.hydrate)
  const refreshAiStatus = useTeleprompterStore((s) => s.refreshAiStatus)
  const setAppMode = useTeleprompterStore((s) => s.setAppMode)
  const toggleLock = useTeleprompterStore((s) => s.toggleLock)
  const setOpacity = useTeleprompterStore((s) => s.setOpacity)
  const togglePrivacyShield = useTeleprompterStore((s) => s.togglePrivacyShield)
  const setPlaying = useTeleprompterStore((s) => s.setPlaying)
  const togglePlay = useTeleprompterStore((s) => s.togglePlay)
  const adjustScrollSpeed = useTeleprompterStore((s) => s.adjustScrollSpeed)
  const applySyncedState = useTeleprompterStore((s) => s.applySyncedState)
  const handleAiStreamEvent = useTeleprompterStore((s) => s.handleAiStreamEvent)

  const { audioLevel, elapsedSeconds, toggleListen } = useAudioCapture()
  const { nudge, resetScroll, syncFromElement } = useAutoScroll({
    containerRef: scrollContainerRef,
    isPlaying,
    speedPxPerSec: scrollSpeed,
    onReachEnd: () => setPlaying(false),
  })

  useEffect(() => {
    void hydrateTeleprompter()
  }, [hydrateTeleprompter])

  useEffect(() => {
    document.documentElement.classList.toggle(
      'is-electron',
      Boolean(window.desktopApi?.isElectron),
    )
    return () => {
      document.documentElement.classList.remove('is-electron')
    }
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle(
      'mode-teleprompter',
      appMode === 'teleprompter',
    )
    return () => {
      document.documentElement.classList.remove('mode-teleprompter')
    }
  }, [appMode])

  useEffect(() => {
    const api = window.clearCueAPI
    if (!api) return

    const unsubscribeShortcuts = api.onShortcutAction((action) => {
      switch (action) {
        case 'toggle-play':
          togglePlay()
          break
        case 'toggle-listen':
          toggleListen()
          break
        case 'nudge-up':
          nudge(-MANUAL_NUDGE_PX)
          break
        case 'nudge-down':
          nudge(MANUAL_NUDGE_PX)
          break
        case 'speed-up':
          adjustScrollSpeed(SPEED_STEP_PX)
          break
        case 'speed-down':
          adjustScrollSpeed(-SPEED_STEP_PX)
          break
        default:
          break
      }
    })

    const unsubscribeSync = api.onStateSync((partial) => {
      applySyncedState(partial)
      void refreshAiStatus()
    })

    const unsubscribeAiStream = api.onAiStream((event) => {
      handleAiStreamEvent(event)
    })

    return () => {
      unsubscribeShortcuts()
      unsubscribeSync()
      unsubscribeAiStream()
    }
  }, [
    adjustScrollSpeed,
    applySyncedState,
    handleAiStreamEvent,
    nudge,
    refreshAiStatus,
    toggleListen,
    togglePlay,
  ])
  const imagePreviewUrlRef = useRef<string | null>(null)
  const extractionRequestIdRef = useRef(0)
  const analysisRequestIdRef = useRef(0)
  const analysisAbortRef = useRef<AbortController | null>(null)
  const autoAnalyzePracticeRef = useRef(true)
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
    analysisAbortRef.current?.abort()
    analysisAbortRef.current = null
    setIsExtracting(false)
    setExtraction(null)
    setDetectedText('')
    setTextEdited(false)
    setAnalysis(null)
    setAnalysisError(null)
    setIsAnalyzing(false)
    setRemainingSeconds(null)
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

  useEffect(() => {
    if (!isAnalyzing) return
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => (prev !== null && prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [isAnalyzing])

  useEffect(
    () => () => {
      analysisAbortRef.current?.abort()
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
      const frame = new File([blob], `screen-frame-${Date.now()}.png`, {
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
    forceAnalyze = false,
  ) {
    const requestId = extractionRequestIdRef.current + 1
    extractionRequestIdRef.current = requestId
    analysisRequestIdRef.current += 1
    analysisAbortRef.current?.abort()
    analysisAbortRef.current = null
    setIsExtracting(true)
    setImageError(null)
    setAnalysis(null)
    setAnalysisError(null)

    const shouldSolveImmediately =
      forceAnalyze || (analyzeAutomatically && autoAnalyzePracticeRef.current)
    if (shouldSolveImmediately) {
      void submitAnalysis('', false, true, file)
    }

    try {
      const result = await extractQuestionImage(file)
      if (requestId === extractionRequestIdRef.current) {
        setExtraction(result)
        setDetectedText(result.text)
        setTextEdited(false)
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

  function handleSolveSelectedImage() {
    if (!selectedImage) return
    if (extraction) {
      void submitAnalysis(detectedText, textEdited, true)
      return
    }
    void processQuestionImage(selectedImage, true, true)
  }

  function handleDetectedTextChange(text: string) {
    analysisRequestIdRef.current += 1
    analysisAbortRef.current?.abort()
    analysisAbortRef.current = null
    setDetectedText(text)
    setTextEdited(true)
    setAnalysis(null)
    setAnalysisError(null)
    setIsAnalyzing(false)
    setRemainingSeconds(null)
  }

  function handleAutoAnalyzePracticeChange(enabled: boolean) {
    autoAnalyzePracticeRef.current = enabled
    setAutoAnalyzePractice(enabled)
    setAnalysisError(null)
    if (!enabled) {
      analysisRequestIdRef.current += 1
      analysisAbortRef.current?.abort()
      analysisAbortRef.current = null
      setIsAnalyzing(false)
      setRemainingSeconds(null)
      return
    }
    if (selectedImage && !extraction) {
      void processQuestionImage(selectedImage, true)
    } else if (selectedImage && extraction && !analysis) {
      void submitAnalysis(detectedText, textEdited, !textEdited)
    }
  }

  async function submitAnalysis(
    questionText: string,
    textReviewed: boolean,
    autoOcrApproved: boolean,
    imageOverride: File | null = selectedImage,
  ) {
    const text = questionText.trim()
    if (!text && !imageOverride) return

    analysisAbortRef.current?.abort()
    const controller = new AbortController()
    analysisAbortRef.current = controller
    const timeoutId = window.setTimeout(() => {
      controller.abort()
    }, QUESTION_TIMEOUT_SECONDS * 1000)

    const requestId = analysisRequestIdRef.current + 1
    analysisRequestIdRef.current = requestId
    setIsAnalyzing(true)
    setRemainingSeconds(QUESTION_TIMEOUT_SECONDS)
    setAnalysisError(null)
    try {
      const result = await analyzePracticeQuestion(
        text,
        'direct',
        textReviewed,
        true,
        autoOcrApproved,
        imageOverride,
        controller.signal,
      )
      if (requestId === analysisRequestIdRef.current) setAnalysis(result)
    } catch (error: unknown) {
      if (requestId === analysisRequestIdRef.current) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          setAnalysisError(
            'Batas waktu 30 detik tercapai. Silakan coba lagi atau ganti model Gemini yang lebih cepat di Pengaturan.',
          )
        } else {
          setAnalysisError(
            error instanceof Error
              ? error.message
              : 'Tidak dapat menganalisis soal ini.',
          )
        }
      }
    } finally {
      window.clearTimeout(timeoutId)
      if (analysisAbortRef.current === controller) {
        analysisAbortRef.current = null
      }
      if (requestId === analysisRequestIdRef.current) {
        setIsAnalyzing(false)
        setRemainingSeconds(null)
      }
    }
  }

  const isSharing = captureState.status === 'sharing'
  const isRequesting = captureState.status === 'requesting'

  return (
    <>
      {appMode === 'teleprompter' && (
        <TeleprompterWorkspace
          scrollContainerRef={scrollContainerRef}
          onResetScroll={resetScroll}
          onToggleListen={toggleListen}
          onUserScroll={syncFromElement}
          audioLevel={audioLevel}
          elapsedSeconds={elapsedSeconds}
          onGeminiSynced={refreshHealthNow}
        />
      )}

      <div className="psychotest-viewport" hidden={appMode !== 'psychotest'}>
        <main className="app-shell">
          <header className="topbar">
            <div className="topbar-left">
              <span
                className="drag-handle"
                title="Geser di sini untuk memindahkan jendela"
                aria-hidden="true"
              >
                <GripHorizontal size={14} />
              </span>
              <div
                className="mode-switcher"
                role="group"
                aria-label="Pilih mode aplikasi"
              >
                <button
                  type="button"
                  className={`mode-switch-btn ${appMode === 'psychotest' ? 'is-active' : ''}`}
                  onClick={() => setAppMode('psychotest')}
                  title="Mode Psychotest (Ctrl+Shift+M)"
                >
                  <ScanText size={13} />
                  <span>Psychotest</span>
                </button>
                <button
                  type="button"
                  className={`mode-switch-btn ${appMode === 'teleprompter' ? 'is-active' : ''}`}
                  onClick={() => setAppMode('teleprompter')}
                  title="Mode Teleprompter & Live Q&A (Ctrl+Shift+M)"
                >
                  <Sparkles size={13} />
                  <span>Teleprompter</span>
                </button>
              </div>
            </div>

            <div className="topbar-status">
              {window.clearCueAPI && (
                <label
                  className="opacity-slider-wrap"
                  title={`Transparansi jendela: ${Math.round(opacity * 100)}%`}
                >
                  <input
                    type="range"
                    min={0.25}
                    max={1}
                    step={0.05}
                    value={opacity}
                    onChange={(event) =>
                      setOpacity(parseFloat(event.currentTarget.value))
                    }
                    className="opacity-slider"
                    aria-label="Transparansi jendela"
                  />
                </label>
              )}
              {window.clearCueAPI && (
                <button
                  type="button"
                  className={`shield-toggle-btn ${privacyShield ? '' : 'is-exposed'}`}
                  onClick={togglePrivacyShield}
                  title="Privacy Shield: Sembunyikan jendela dari tangkap layar"
                >
                  {privacyShield ? (
                    <Shield size={12} />
                  ) : (
                    <ShieldAlert size={12} />
                  )}
                  <span>{privacyShield ? 'Shielded' : 'Exposed'}</span>
                </button>
              )}
              <span
                className={`backend-status ${backendReady ? 'is-ready' : ''}`}
                role="status"
                title={
                  healthError
                    ? 'Backend tidak aktif'
                    : health
                      ? 'Backend terhubung'
                      : 'Menghubungkan ke backend lokal…'
                }
              >
                <span className="status-dot" />
                <span>
                  {healthError
                    ? 'Offline'
                    : health
                      ? 'Backend OK'
                      : 'Menghubungkan…'}
                </span>
              </span>
              <button
                className="settings-button"
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                title="Pengaturan AI & Privasi"
              >
                <Settings size={13} />
                <span>Pengaturan</span>
              </button>
              <button
                className={`settings-button ${isLocked ? 'is-locked-active' : ''}`}
                type="button"
                onClick={toggleLock}
                title={
                  isLocked
                    ? 'Jendela terkunci di atas layar — klik untuk Unlock (Ctrl + Shift + L)'
                    : 'Kunci jendela di atas layar agar tetap terlihat saat klik website (Ctrl + Shift + L)'
                }
              >
                {isLocked ? <Unlock size={13} /> : <Lock size={13} />}
                <span>{isLocked ? 'Unlock' : 'Lock'}</span>
              </button>
              {window.desktopApi?.isElectron && (
                <div className="window-controls" aria-label="Kontrol jendela">
                  <button
                    type="button"
                    className="window-control-button"
                    aria-label="Perkecil jendela"
                    onClick={() => void window.desktopApi?.minimizeWindow?.()}
                  >
                    <Minus size={13} />
                  </button>
                  <button
                    type="button"
                    className="window-control-button"
                    aria-label="Perbesar atau pulihkan jendela"
                    onClick={() =>
                      void window.desktopApi?.toggleMaximizeWindow?.()
                    }
                  >
                    <Square size={11} />
                  </button>
                  <button
                    type="button"
                    className="window-control-button is-close"
                    aria-label="Tutup aplikasi"
                    onClick={() => void window.desktopApi?.closeWindow?.()}
                  >
                    <X size={13} />
                  </button>
                </div>
              )}
            </div>
          </header>

      <section className="workspace" aria-label="Ruang analisis soal">
        <div className="toolbar-row">
          <nav className="input-tabs" aria-label="Masukan soal">
            <button
              className={`tab-button ${inputMode === 'capture' ? 'is-selected' : ''}`}
              type="button"
              aria-pressed={inputMode === 'capture'}
              onClick={() => changeInputMode('capture')}
            >
              <Monitor size={14} aria-hidden="true" />
              Bagikan Layar
            </button>
            <button
              className={`tab-button ${inputMode === 'upload' ? 'is-selected' : ''}`}
              type="button"
              aria-pressed={inputMode === 'upload'}
              onClick={() => changeInputMode('upload')}
            >
              <Upload size={14} aria-hidden="true" />
              Unggah Gambar
            </button>
          </nav>
          <span className="practice-badge">
            <span className="status-dot" />
            Mode Jawab Langsung
          </span>
        </div>

        <section className="auto-practice-card" aria-label="Pengaturan jawab otomatis">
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
              <strong>Jawab otomatis dari layar</strong>
              <small>
                Langsung kirim cuplikan layar &amp; teks soal ke AI untuk dijawab.
              </small>
            </span>
          </label>
          {health?.providers.llm === 'not_configured' && (
            <p className="provider-setup-note" role="status">
              API key belum diatur. Buka Pengaturan untuk memilih penyedia AI dan memasukkan API key.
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
                      : isAnalyzing
                        ? `Menjawab (${remainingSeconds ?? QUESTION_TIMEOUT_SECONDS} dtk)…`
                        : isExtracting
                          ? 'Membaca…'
                          : autoAnalyzePractice
                            ? 'Ambil & Jawab'
                            : 'Ambil Cuplikan'}
                  </button>
                  {selectedImage && !autoAnalyzePractice && (
                    <button
                      type="button"
                      className="primary-button"
                      onClick={handleSolveSelectedImage}
                      disabled={isExtracting || isAnalyzing}
                    >
                      {isExtracting
                        ? 'Membaca…'
                        : isAnalyzing
                          ? 'Menganalisis…'
                          : 'Jawab Soal'}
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
                    onClick={handleSolveSelectedImage}
                    disabled={isExtracting || isAnalyzing}
                  >
                    {isExtracting
                      ? 'Membaca…'
                      : isAnalyzing
                        ? 'Menganalisis…'
                        : 'Jawab Soal'}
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
            <h2>
              {isAnalyzing
                ? `Menganalisis (${remainingSeconds ?? QUESTION_TIMEOUT_SECONDS} dtk / 30 dtk)…`
                : 'Hasil'}
            </h2>
            {analysis && (
              <span className="coming-soon">
                {QUESTION_TYPE_LABELS[analysis.question_type] ??
                  analysis.question_type}
              </span>
            )}
          </div>
          {extraction && (
            <details className="question-text-details">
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
                      ? 'Keyakinan OCR rendah. Gambar tetap dikirim ke Gemini; Anda dapat mengoreksi teks lalu klik Analisis Ulang bila perlu.'
                      : 'Teks tidak terbaca lewat OCR. Gambar tetap dikirim langsung ke Gemini untuk dianalisis.'}
                  </p>
                )}
                {extraction.uncertainties.map((uncertainty) => (
                  <p className="result-empty" key={uncertainty}>
                    {uncertainty}
                  </p>
                ))}
                <div className="review-controls">
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => void submitAnalysis(detectedText, true, true)}
                    disabled={!detectedText.trim() || isAnalyzing}
                  >
                    Analisis Ulang
                  </button>
                </div>
              </div>
            </details>
          )}
          {analysisError && (
            <>
              <p className="error-message" role="alert">
                {analysisError}
              </p>
              {(Boolean(selectedImage) || Boolean(detectedText.trim())) &&
                !isAnalyzing && (
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() =>
                      void submitAnalysis(detectedText, textEdited, true)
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
              <span className="result-label">Jawaban</span>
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
          onSaved={() => {
            refreshHealthNow()
            void refreshAiStatus()
          }}
        />
      )}
    </main>
    </div>
    </>
  )
}

export default App
