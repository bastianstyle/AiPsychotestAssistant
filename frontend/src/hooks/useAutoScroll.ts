import { useCallback, useEffect, useRef, type RefObject } from 'react'

interface UseAutoScrollOptions {
  containerRef: RefObject<HTMLDivElement | null>
  isPlaying: boolean
  speedPxPerSec: number
  onReachEnd?: () => void
}

interface UseAutoScrollReturn {
  nudge: (deltaPx: number) => void
  resetScroll: () => void
  syncFromElement: () => void
}

/**
 * High-precision 60fps+ smooth scroll engine driven by requestAnimationFrame.
 */
export function useAutoScroll({
  containerRef,
  isPlaying,
  speedPxPerSec,
  onReachEnd,
}: UseAutoScrollOptions): UseAutoScrollReturn {
  const virtualTopRef = useRef(0)
  const speedRef = useRef(speedPxPerSec)
  const onReachEndRef = useRef(onReachEnd)
  const isProgrammaticScrollRef = useRef(false)

  useEffect(() => {
    speedRef.current = speedPxPerSec
  }, [speedPxPerSec])

  useEffect(() => {
    onReachEndRef.current = onReachEnd
  }, [onReachEnd])

  const syncFromElement = useCallback(() => {
    if (isProgrammaticScrollRef.current) {
      isProgrammaticScrollRef.current = false
      return
    }
    const el = containerRef.current
    if (el) {
      virtualTopRef.current = el.scrollTop
    }
  }, [containerRef])

  const nudge = useCallback(
    (deltaPx: number) => {
      const el = containerRef.current
      if (!el) return
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight)
      const nextTop = Math.min(
        maxScroll,
        Math.max(0, el.scrollTop + deltaPx),
      )
      virtualTopRef.current = nextTop
      isProgrammaticScrollRef.current = true
      el.scrollTo({ top: nextTop, behavior: 'smooth' })
    },
    [containerRef],
  )

  const resetScroll = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    virtualTopRef.current = 0
    isProgrammaticScrollRef.current = true
    el.scrollTop = 0
  }, [containerRef])

  useEffect(() => {
    if (!isPlaying) return

    const el = containerRef.current
    if (el) {
      virtualTopRef.current = el.scrollTop
    }

    let rafId = 0
    let lastTimestamp = performance.now()

    const tick = (now: number) => {
      const target = containerRef.current
      if (!target) return

      const dt = Math.min((now - lastTimestamp) / 1000, 0.1)
      lastTimestamp = now

      const maxScroll = Math.max(0, target.scrollHeight - target.clientHeight)
      if (maxScroll > 0) {
        const nextTop = Math.min(
          maxScroll,
          virtualTopRef.current + speedRef.current * dt,
        )
        virtualTopRef.current = nextTop
        isProgrammaticScrollRef.current = true
        target.scrollTop = nextTop

        if (nextTop >= maxScroll - 0.5) {
          onReachEndRef.current?.()
          return
        }
      }

      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [containerRef, isPlaying])

  return { nudge, resetScroll, syncFromElement }
}
