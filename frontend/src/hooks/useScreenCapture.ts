import { useCallback, useEffect, useReducer, useRef } from 'react'
import {
  initialScreenCaptureState,
  screenCaptureReducer,
} from '../screenCaptureState'

function getCaptureErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') {
      return 'Izin berbagi layar ditolak atau dibatalkan. Anda dapat mengunggah gambar sebagai gantinya.'
    }
    if (error.name === 'NotFoundError') {
      return 'Tidak ada layar atau jendela yang dapat dibagikan.'
    }
    if (error.name === 'NotReadableError') {
      return 'Layar yang dipilih tidak dapat dibaca. Coba pilih kembali.'
    }
  }

  if (error instanceof Error && error.message) {
    return error.message
  }

  return 'Tidak dapat memulai berbagi layar. Anda dapat mengunggah gambar sebagai gantinya.'
}

export function useScreenCapture() {
  const [state, dispatch] = useReducer(
    screenCaptureReducer,
    initialScreenCaptureState,
  )
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const requestIdRef = useRef(0)

  const stopSharing = useCallback(() => {
    requestIdRef.current += 1
    const stream = streamRef.current
    streamRef.current = null

    if (stream) {
      for (const track of stream.getTracks()) {
        track.onended = null
        track.stop()
      }
    }
    dispatch({ type: 'stopped' })
  }, [])

  const startSharing = useCallback(async () => {
    const requestId = requestIdRef.current + 1
    requestIdRef.current = requestId
    dispatch({ type: 'request' })

    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        throw new Error(
          'Fitur berbagi layar tidak didukung browser ini. Anda dapat mengunggah gambar sebagai gantinya.',
        )
      }

      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      })

      if (requestId !== requestIdRef.current) {
        for (const track of stream.getTracks()) track.stop()
        return
      }

      streamRef.current = stream
      for (const track of stream.getTracks()) {
        track.onended = () => {
          if (streamRef.current === stream) stopSharing()
        }
      }
      dispatch({ type: 'started' })
    } catch (error: unknown) {
      if (requestId === requestIdRef.current) {
        dispatch({ type: 'failed', message: getCaptureErrorMessage(error) })
      }
    }
  }, [stopSharing])

  useEffect(() => {
    const video = videoRef.current
    const stream = streamRef.current

    if (!video || !stream) return

    video.srcObject = stream
    void video.play().catch((error: unknown) => {
      dispatch({
        type: 'preview-failed',
        message:
          error instanceof Error
            ? `Pratinjau langsung tidak dapat dimulai: ${error.message}`
            : 'Pratinjau langsung tidak dapat dimulai. Hentikan berbagi lalu coba lagi.',
      })
    })

    return () => {
      if (video.srcObject === stream) video.srcObject = null
    }
  }, [state.status])

  useEffect(
    () => () => {
      requestIdRef.current += 1
      const stream = streamRef.current
      streamRef.current = null
      if (stream) {
        for (const track of stream.getTracks()) {
          track.onended = null
          track.stop()
        }
      }
    },
    [],
  )

  const captureFrame = useCallback(async (): Promise<Blob> => {
    const video = videoRef.current
    if (!streamRef.current || !video) {
      throw new Error('Pilih layar sebelum mengambil cuplikan.')
    }
    if (video.videoWidth === 0 || video.videoHeight === 0) {
      throw new Error('Pratinjau layar belum siap. Coba lagi sebentar lagi.')
    }

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Tidak dapat menyiapkan cuplikan layar.')

    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob)
        } else {
          reject(new Error('Tidak dapat membuat gambar dari cuplikan layar.'))
        }
      }, 'image/png')
    })
  }, [])

  return { state, videoRef, startSharing, stopSharing, captureFrame }
}
