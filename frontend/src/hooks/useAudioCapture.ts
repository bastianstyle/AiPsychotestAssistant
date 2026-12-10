import { useCallback, useEffect, useRef, useState } from 'react'
import { getProviderOption } from '../api/settings'
import { useTeleprompterStore } from '../store/useTeleprompterStore'
import type { AudioSourceMode } from '../types/clearcue'

// Up to 5 minutes per clip (at 32 kbps Opus ~1.2 MB, well below Groq's 25 MB cap)
const MAX_RECORDING_MS = 300_000

function pickRecorderMimeType(): string {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
  ]
  for (const mime of candidates) {
    if (
      typeof MediaRecorder !== 'undefined' &&
      MediaRecorder.isTypeSupported(mime)
    ) {
      return mime
    }
  }
  return ''
}

async function acquireAudioStream(
  source: AudioSourceMode,
): Promise<MediaStream> {
  if (source === 'system') {
    await window.clearCueAPI?.prepareSystemAudioCapture()
    const displayStream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: true,
    })

    for (const videoTrack of displayStream.getVideoTracks()) {
      videoTrack.stop()
      displayStream.removeTrack(videoTrack)
    }

    if (displayStream.getAudioTracks().length === 0) {
      throw new Error(
        'System Audio Loopback tidak tersedia di perangkat ini. Ubah Audio Source ke Microphone di AI Settings.',
      )
    }

    return displayStream
  }

  return navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  })
}

export function useAudioCapture() {
  const [audioLevel, setAudioLevel] = useState(0)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)

  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<BlobPart[]>([])
  const maxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const rafLevelRef = useRef<number>(0)

  const aiPhase = useTeleprompterStore((s) => s.aiPhase)
  const aiConfig = useTeleprompterStore((s) => s.aiConfig)
  const aiStatus = useTeleprompterStore((s) => s.aiStatus)
  const setAiPhaseState = useTeleprompterStore((s) => s.setAiPhaseState)

  const cleanupMedia = useCallback(() => {
    if (maxTimerRef.current) {
      clearTimeout(maxTimerRef.current)
      maxTimerRef.current = null
    }
    if (tickTimerRef.current) {
      clearInterval(tickTimerRef.current)
      tickTimerRef.current = null
    }
    if (rafLevelRef.current) {
      cancelAnimationFrame(rafLevelRef.current)
      rafLevelRef.current = 0
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {})
      audioCtxRef.current = null
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop()
      }
      streamRef.current = null
    }
    recorderRef.current = null
    setAudioLevel(0)
    setElapsedSeconds(0)
  }, [])

  const stopAndSubmit = useCallback(() => {
    const recorder = recorderRef.current
    if (!recorder || recorder.state === 'inactive') {
      cleanupMedia()
      return
    }
    recorder.stop()
  }, [cleanupMedia])

  const startListening = useCallback(async () => {
    if (!window.clearCueAPI) {
      setAiPhaseState({
        aiPhase: 'error',
        aiError:
          'Fitur Live Audio AI Q&A hanya tersedia pada aplikasi Desktop (Electron).',
        viewMode: 'qa',
        isPlaying: false,
      })
      return
    }

    const activeProvider = aiConfig.llmProvider || 'gemini'
    const hasActiveLlmKey = aiStatus.configuredProviders
      ? Boolean(aiStatus.configuredProviders[activeProvider])
      : activeProvider === 'groq'
        ? aiStatus.hasGroqKey
        : activeProvider === 'gemini'
          ? aiStatus.hasGeminiKey
          : false

    if (!hasActiveLlmKey) {
      const providerOption = getProviderOption(activeProvider)
      setAiPhaseState({
        aiPhase: 'error',
        aiError: `${providerOption.keyLabel} belum diisi. Klik tombol AI di toolbar untuk memasukkan API key atau pilih penyedia AI lain.`,
        viewMode: 'qa',
        isPlaying: false,
      })
      return
    }

    if (
      activeProvider === 'anthropic' &&
      !aiStatus.hasGroqKey &&
      !aiStatus.hasGeminiKey &&
      !aiStatus.configuredProviders?.groq &&
      !aiStatus.configuredProviders?.gemini
    ) {
      setAiPhaseState({
        aiPhase: 'error',
        aiError:
          'Anthropic Claude belum mendukung input audio langsung. Pilih Google Gemini, Groq, atau OpenRouter di Pengaturan AI untuk fitur Listen.',
        viewMode: 'qa',
        isPlaying: false,
      })
      return
    }

    try {
      const stream = await acquireAudioStream(aiConfig.audioSource)
      streamRef.current = stream
      chunksRef.current = []

      const mimeType = pickRecorderMimeType()
      const recorderOptions: MediaRecorderOptions = {
        audioBitsPerSecond: 32_000,
        ...(mimeType ? { mimeType } : {}),
      }
      const recorder = new MediaRecorder(stream, recorderOptions)
      recorderRef.current = recorder

      try {
        const audioCtx = new AudioContext()
        audioCtxRef.current = audioCtx
        const source = audioCtx.createMediaStreamSource(stream)
        const analyser = audioCtx.createAnalyser()
        analyser.fftSize = 256
        source.connect(analyser)
        const data = new Uint8Array(analyser.frequencyBinCount)

        const sampleLevel = () => {
          analyser.getByteTimeDomainData(data)
          let peak = 0
          for (let i = 0; i < data.length; i++) {
            const dev = Math.abs((data[i]! - 128) / 128)
            if (dev > peak) peak = dev
          }
          setAudioLevel(Math.min(1, peak * 2.5))
          rafLevelRef.current = requestAnimationFrame(sampleLevel)
        }
        rafLevelRef.current = requestAnimationFrame(sampleLevel)
      } catch {
        // Level meter is purely visual
      }

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data)
        }
      }

      recorder.onstop = () => {
        const recordedMime = recorder.mimeType || mimeType || 'audio/webm'
        const blob = new Blob(chunksRef.current, { type: recordedMime })
        chunksRef.current = []
        cleanupMedia()

        if (blob.size < 512) {
          setAiPhaseState({
            aiPhase: 'error',
            aiError:
              'Audio terlalu singkat. Tahan lebih lama saat pembicara berbicara.',
            viewMode: 'qa',
          })
          return
        }

        setAiPhaseState({
          aiPhase: 'transcribing',
          aiTranscript: '',
          aiAnswer: '',
          aiError: null,
          viewMode: 'qa',
          isPlaying: false,
        })

        const mode = useTeleprompterStore.getState().aiConfig.taskMode
        void blob.arrayBuffer().then((buffer) => {
          void window.clearCueAPI?.processQuestionAudio(
            buffer,
            recordedMime,
            mode,
          )
        })
      }

      recorder.start(1000)
      setElapsedSeconds(0)
      setAiPhaseState({
        aiPhase: 'listening',
        aiError: null,
        viewMode: 'qa',
        isPlaying: false,
      })

      const startedAt = Date.now()
      tickTimerRef.current = setInterval(() => {
        setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000))
      }, 500)

      maxTimerRef.current = setTimeout(() => {
        stopAndSubmit()
      }, MAX_RECORDING_MS)
    } catch (err) {
      cleanupMedia()
      const message =
        err instanceof Error
          ? err.message
          : 'Gagal mengakses audio. Cek izin mikrofon atau System Audio Loopback.'
      setAiPhaseState({
        aiPhase: 'error',
        aiError: message,
        viewMode: 'qa',
      })
    }
  }, [
    aiConfig.audioSource,
    aiConfig.llmProvider,
    aiStatus.configuredProviders,
    aiStatus.hasGeminiKey,
    aiStatus.hasGroqKey,
    cleanupMedia,
    setAiPhaseState,
    stopAndSubmit,
  ])

  const toggleListen = useCallback(() => {
    if (aiPhase === 'listening') {
      stopAndSubmit()
      return
    }
    if (aiPhase === 'transcribing' || aiPhase === 'streaming') {
      void window.clearCueAPI?.cancelAiStream()
      setAiPhaseState({ aiPhase: 'idle' })
      return
    }
    void startListening()
  }, [aiPhase, setAiPhaseState, startListening, stopAndSubmit])

  useEffect(() => {
    return () => {
      cleanupMedia()
    }
  }, [cleanupMedia])

  return { audioLevel, elapsedSeconds, toggleListen, stopAndSubmit }
}
