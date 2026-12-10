import type { ClearCueAPI } from './clearcue'

export interface DesktopSource {
  id: string
  name: string
  kind: 'screen' | 'window'
  thumbnailDataUrl: string
}

export interface DesktopApi {
  isElectron: boolean
  getDesktopSources: () => Promise<DesktopSource[]>
  selectDisplaySource: (sourceId: string) => Promise<void>
  clearDisplaySource: () => Promise<void>
  minimizeWindow?: () => Promise<void>
  toggleMaximizeWindow?: () => Promise<void>
  closeWindow?: () => Promise<void>
}

declare global {
  interface Window {
    desktopApi?: DesktopApi
    clearCueAPI?: ClearCueAPI
  }
}
