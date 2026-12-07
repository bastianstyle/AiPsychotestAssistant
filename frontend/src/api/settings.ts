import { fetchLocalApi } from './client'

export interface SettingsResponse {
  has_api_key: boolean
  model: string
}

export interface UpdateSettingsPayload {
  api_key?: string
  model?: string
}

export async function getSettings(): Promise<SettingsResponse> {
  const response = await fetchLocalApi('/api/settings', { cache: 'no-store' })
  if (!response.ok) {
    throw new Error(`Gagal memuat pengaturan (${response.status}).`)
  }
  return (await response.json()) as SettingsResponse
}

export async function updateSettings(
  payload: UpdateSettingsPayload,
): Promise<SettingsResponse> {
  const response = await fetchLocalApi('/api/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!response.ok) {
    throw new Error(`Gagal menyimpan pengaturan (${response.status}).`)
  }
  return (await response.json()) as SettingsResponse
}
