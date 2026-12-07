import { fetchLocalApi } from './client'

export interface HealthResponse {
  status: string
  providers: {
    ocr: string
    llm: string
  }
}

export async function getHealth(): Promise<HealthResponse> {
  const response = await fetchLocalApi('/api/health', { cache: 'no-store' })
  if (!response.ok) {
    throw new Error(`Health check failed (${response.status}).`)
  }

  return (await response.json()) as HealthResponse
}
