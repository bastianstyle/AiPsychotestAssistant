export type ScreenCaptureStatus = 'idle' | 'requesting' | 'sharing'

export interface ScreenCaptureState {
  status: ScreenCaptureStatus
  error: string | null
}

export type ScreenCaptureAction =
  | { type: 'request' }
  | { type: 'started' }
  | { type: 'failed'; message: string }
  | { type: 'preview-failed'; message: string }
  | { type: 'stopped' }
  | { type: 'track-ended' }

export const initialScreenCaptureState: ScreenCaptureState = {
  status: 'idle',
  error: null,
}

export function screenCaptureReducer(
  state: ScreenCaptureState,
  action: ScreenCaptureAction,
): ScreenCaptureState {
  switch (action.type) {
    case 'request':
      return { status: 'requesting', error: null }
    case 'started':
      return { status: 'sharing', error: null }
    case 'failed':
    case 'track-ended':
    case 'stopped':
      return {
        status: 'idle',
        error: action.type === 'failed' ? action.message : null,
      }
    case 'preview-failed':
      return { status: state.status, error: action.message }
  }
}
