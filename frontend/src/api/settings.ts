import { fetchLocalApi } from './client'

export type LLMProviderId =
  | 'gemini'
  | 'groq'
  | 'openai'
  | 'openrouter'
  | 'anthropic'

export interface ModelPreset {
  value: string
  label: string
}

export interface ProviderOption {
  id: LLMProviderId
  name: string
  keyLabel: string
  keyPlaceholder: string
  keyHint: string
  defaultModel: string
  models: ModelPreset[]
}

export const PROVIDER_OPTIONS: ProviderOption[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    keyLabel: 'Google API Key (Gemini)',
    keyPlaceholder: 'Masukkan GOOGLE_API_KEY (aistudio.google.com)',
    keyHint:
      'Dipakai untuk analisis Psychotest dan mode Teleprompter AI Q&A (dienkripsi OS safeStorage di Desktop).',
    defaultModel: 'gemini-3.5-flash-lite',
    models: [
      {
        value: 'gemini-3.5-flash-lite',
        label: 'gemini-3.5-flash-lite (Cepat & Hemat)',
      },
      {
        value: 'gemini-2.5-flash-lite',
        label: 'gemini-2.5-flash-lite (Sangat Cepat)',
      },
      {
        value: 'gemini-2.5-flash',
        label: 'gemini-2.5-flash (Seimbang & Akurat)',
      },
      {
        value: 'gemini-2.5-pro',
        label: 'gemini-2.5-pro (Penalaran Tinggi)',
      },
    ],
  },
  {
    id: 'groq',
    name: 'Groq (Super Cepat)',
    keyLabel: 'Groq API Key',
    keyPlaceholder: 'Masukkan GROQ_API_KEY (console.groq.com)',
    keyHint:
      'Sangat cepat untuk batas 30 detik & transkripsi suara Whisper STT di Teleprompter.',
    defaultModel: 'meta-llama/llama-4-scout-17b-16e-instruct',
    models: [
      {
        value: 'meta-llama/llama-4-scout-17b-16e-instruct',
        label: 'Llama 4 Scout 17B Vision (Gambar & Teks)',
      },
      {
        value: 'meta-llama/llama-4-maverick-17b-16e-instruct',
        label: 'Llama 4 Maverick 17B Vision (Akurat)',
      },
      {
        value: 'llama-3.3-70b-versatile',
        label: 'Llama 3.3 70B Versatile (Teks Cepat)',
      },
      {
        value: 'qwen/qwen3-32b',
        label: 'Qwen 3 32B (Penalaran Teks)',
      },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    keyLabel: 'OpenAI API Key',
    keyPlaceholder: 'Masukkan OPENAI_API_KEY (platform.openai.com)',
    keyHint:
      'Mendukung soal gambar (figural/tabel), teks, dan jawaban Live AI Q&A dengan akurasi tinggi.',
    defaultModel: 'gpt-4.1-mini',
    models: [
      { value: 'gpt-4.1-mini', label: 'gpt-4.1-mini (Cepat & Akurat)' },
      { value: 'gpt-4o-mini', label: 'gpt-4o-mini (Hemat & Cepat)' },
      { value: 'gpt-4.1', label: 'gpt-4.1 (Penalaran Tinggi)' },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (Multi-Model)',
    keyLabel: 'OpenRouter API Key',
    keyPlaceholder: 'Masukkan OPENROUTER_API_KEY (openrouter.ai)',
    keyHint:
      'Satu API key untuk berbagai model (Gemini, Llama, Qwen, GPT, dll.) di Psychotest & Teleprompter.',
    defaultModel: 'google/gemini-2.5-flash',
    models: [
      {
        value: 'google/gemini-2.5-flash',
        label: 'google/gemini-2.5-flash (Vision & Cepat)',
      },
      {
        value: 'meta-llama/llama-4-scout',
        label: 'meta-llama/llama-4-scout (Vision)',
      },
      {
        value: 'qwen/qwen2.5-vl-72b-instruct',
        label: 'qwen/qwen2.5-vl-72b-instruct (Vision)',
      },
      {
        value: 'openai/gpt-4o-mini',
        label: 'openai/gpt-4o-mini (Cepat)',
      },
    ],
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    keyLabel: 'Anthropic API Key',
    keyPlaceholder: 'Masukkan ANTHROPIC_API_KEY (console.anthropic.com)',
    keyHint:
      'Kuat untuk soal verbal, logika, analisis bacaan panjang, dan wawancara teknis.',
    defaultModel: 'claude-3-5-haiku-latest',
    models: [
      {
        value: 'claude-3-5-haiku-latest',
        label: 'claude-3-5-haiku-latest (Cepat)',
      },
      {
        value: 'claude-sonnet-4-20250514',
        label: 'claude-sonnet-4 (Penalaran Tinggi)',
      },
    ],
  },
]

export function getProviderOption(providerId: LLMProviderId): ProviderOption {
  return (
    PROVIDER_OPTIONS.find((item) => item.id === providerId) ??
    PROVIDER_OPTIONS[0]!
  )
}

export interface SettingsResponse {
  provider: LLMProviderId
  has_api_key: boolean
  model: string
  configured_providers?: Partial<Record<LLMProviderId, boolean>>
}

export interface UpdateSettingsPayload {
  provider?: LLMProviderId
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
