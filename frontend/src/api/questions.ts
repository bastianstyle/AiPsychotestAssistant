import { fetchLocalApi } from './client'
import {
  isPracticeAnalysisResponse,
  isQuestionExtractResponse,
  type AssessmentContext,
  type PracticeAnalysisResponse,
  type QuestionExtractResponse,
} from '../schemas/questions'

function getErrorDetail(value: unknown): string | null {
  if (
    typeof value === 'object' &&
    value !== null &&
    'detail' in value &&
    typeof value.detail === 'string'
  ) {
    return value.detail
  }
  return null
}

async function parseApiResponse<T>(
  response: Response,
  isValid: (value: unknown) => value is T,
  responseName: string,
): Promise<T> {
  let payload: unknown
  try {
    payload = await response.json()
  } catch (error: unknown) {
    if (error instanceof SyntaxError) {
      throw new Error(
        response.ok
          ? `Backend mengirim respons ${responseName} yang tidak valid.`
          : `Permintaan gagal (${response.status}). Pastikan backend lokal sedang berjalan.`,
      )
    }
    throw error
  }

  if (!response.ok) {
    throw new Error(
      getErrorDetail(payload) ?? `Permintaan gagal (${response.status}).`,
    )
  }
  if (!isValid(payload)) {
    throw new Error(`Backend mengirim respons ${responseName} yang tidak valid.`)
  }

  return payload
}

export async function extractQuestionImage(
  file: File,
): Promise<QuestionExtractResponse> {
  const formData = new FormData()
  formData.append('file', file)

  const response = await fetchLocalApi('/api/questions/extract', {
    method: 'POST',
    body: formData,
  })

  return await parseApiResponse(
    response,
    isQuestionExtractResponse,
    'extraction',
  )
}

export async function analyzePracticeQuestion(
  text: string,
  assessmentContext: AssessmentContext = 'direct',
  textReviewed: boolean,
  providerConsent: boolean,
  autoOcrApproved = false,
  image?: File | null,
  signal?: AbortSignal,
): Promise<PracticeAnalysisResponse> {
  let imageBase64: string | undefined
  let imageMediaType: string | undefined
  if (image) {
    const bytes = new Uint8Array(await image.arrayBuffer())
    let binary = ''
    const chunkSize = 0x8000
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      binary += String.fromCharCode(
        ...bytes.subarray(offset, offset + chunkSize),
      )
    }
    imageBase64 = btoa(binary)
    const extension = image.name.split('.').pop()?.toLowerCase() ?? ''
    const mediaTypeByExtension: Record<string, string> = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
    }
    imageMediaType = image.type || mediaTypeByExtension[extension]
    if (!imageMediaType) {
      throw new Error('Format gambar yang dipilih tidak didukung.')
    }
  }

  const response = await fetchLocalApi('/api/questions/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      text,
      assessment_context: assessmentContext,
      text_reviewed: textReviewed,
      provider_consent: providerConsent,
      auto_ocr_approved: autoOcrApproved,
      ...(imageBase64 !== undefined
        ? {
            image_base64: imageBase64,
            image_media_type: imageMediaType,
          }
        : {}),
    }),
  })

  return await parseApiResponse(
    response,
    isPracticeAnalysisResponse,
    'analysis',
  )
}
