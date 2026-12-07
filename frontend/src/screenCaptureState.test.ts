import { describe, expect, it } from 'vitest'
import {
  initialScreenCaptureState,
  screenCaptureReducer,
} from './screenCaptureState'

describe('screen capture state', () => {
  it('moves from idle to sharing when the browser returns a stream', () => {
    const requesting = screenCaptureReducer(initialScreenCaptureState, {
      type: 'request',
    })
    const sharing = screenCaptureReducer(requesting, { type: 'started' })

    expect(requesting.status).toBe('requesting')
    expect(sharing).toEqual({ status: 'sharing', error: null })
  })

  it('returns to idle with an actionable message when sharing is denied', () => {
    const requesting = screenCaptureReducer(initialScreenCaptureState, {
      type: 'request',
    })
    const failed = screenCaptureReducer(requesting, {
      type: 'failed',
      message: 'Permission denied.',
    })

    expect(failed).toEqual({
      status: 'idle',
      error: 'Permission denied.',
    })
  })

  it('returns to idle when the user ends sharing from the browser', () => {
    const sharing = screenCaptureReducer(initialScreenCaptureState, {
      type: 'started',
    })
    const ended = screenCaptureReducer(sharing, { type: 'track-ended' })

    expect(ended).toEqual({ status: 'idle', error: null })
  })

  it('keeps sharing active when reporting a live-preview error', () => {
    const sharing = screenCaptureReducer(initialScreenCaptureState, {
      type: 'started',
    })
    const previewFailed = screenCaptureReducer(sharing, {
      type: 'preview-failed',
      message: 'Preview could not start.',
    })

    expect(previewFailed).toEqual({
      status: 'sharing',
      error: 'Preview could not start.',
    })
  })
})
