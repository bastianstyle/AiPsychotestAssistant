import { afterEach, describe, expect, it, vi } from 'vitest'
import { analyzePracticeQuestion, extractQuestionImage } from './questions'

const extractionPayload = {
  text: '12 + 8 = ?',
  confidence: 0.95,
  needs_user_review: false,
  uncertainties: [],
  preview: {
    width: 800,
    height: 600,
    size_bytes: 4096,
    media_type: 'image/png',
  },
}

const analysisPayload = {
  question_type: 'numerical',
  question_summary: 'Add two numbers.',
  practice_answer: '20',
  explanation: ['Add 12 and 8 to get 20.'],
  confidence: 0.98,
  uncertainties: [],
  needs_user_review: false,
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('extractQuestionImage', () => {
  it('sends the selected image and returns the validated extraction result', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(extractionPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const file = new File(['image'], 'question.png', { type: 'image/png' })

    const result = await extractQuestionImage(file)

    expect(result).toEqual(extractionPayload)
    expect(fetchMock).toHaveBeenCalledOnce()
    const request = fetchMock.mock.calls[0][1] as RequestInit
    expect(request.method).toBe('POST')
    expect(request.body).toBeInstanceOf(FormData)
    expect((request.body as FormData).get('file')).toBe(file)
  })

  it('surfaces image validation errors from the backend', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: 'Ukuran gambar maksimal 10 MB.' }), {
          status: 413,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    )
    const file = new File(['image'], 'question.png', { type: 'image/png' })

    await expect(extractQuestionImage(file)).rejects.toThrow(
      'Ukuran gambar maksimal 10 MB.',
    )
  })

  it('explains how to recover when the local backend cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const file = new File(['image'], 'question.png', { type: 'image/png' })

    await expect(extractQuestionImage(file)).rejects.toThrow(
      'Tidak dapat terhubung ke backend lokal. Jalankan backend mengikuti petunjuk di README.',
    )
  })

  it('rejects malformed success payloads', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ text: 'unvalidated' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    )
    const file = new File(['image'], 'question.png', { type: 'image/png' })

    await expect(extractQuestionImage(file)).rejects.toThrow(
      'Backend mengirim respons extraction yang tidak valid.',
    )
  })

  it('sends edited text and assessment context for analysis', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(analysisPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const result = await analyzePracticeQuestion(
      '12 + 8 = ?',
      'practice',
      true,
      true,
    )

    expect(result).toEqual(analysisPayload)
    const request = fetchMock.mock.calls[0][1] as RequestInit
    expect(JSON.parse(String(request.body))).toEqual({
      text: '12 + 8 = ?',
      assessment_context: 'practice',
      text_reviewed: true,
      provider_consent: true,
      auto_ocr_approved: false,
    })
  })

  it('sends explicit approval for automatic OCR analysis', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(analysisPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await analyzePracticeQuestion(
      '12 + 8 = ?',
      'practice',
      false,
      true,
      true,
    )

    const request = fetchMock.mock.calls[0][1] as RequestInit
    expect(JSON.parse(String(request.body))).toEqual({
      text: '12 + 8 = ?',
      assessment_context: 'practice',
      text_reviewed: false,
      provider_consent: true,
      auto_ocr_approved: true,
    })
  })

  it('sends the selected image with the question for visual analysis', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(analysisPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const image = new File(['image'], 'question.png', { type: 'image/png' })

    await analyzePracticeQuestion(
      'What shape is shown?',
      'practice',
      true,
      true,
      false,
      image,
    )

    const request = fetchMock.mock.calls[0][1] as RequestInit
    const body = JSON.parse(String(request.body))
    expect(body.text).toBe('What shape is shown?')
    expect(body.image_base64).toBe(btoa('image'))
    expect(body.image_media_type).toBe('image/png')
  })

  it('can send an image when OCR did not find any text', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(analysisPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const image = new File(['image'], 'question.png', { type: 'image/png' })

    await analyzePracticeQuestion('', 'practice', false, true, true, image)

    const request = fetchMock.mock.calls[0][1] as RequestInit
    const body = JSON.parse(String(request.body))
    expect(body.text).toBe('')
    expect(body.auto_ocr_approved).toBe(true)
    expect(body.image_base64).toBe(btoa('image'))
  })

  it('supports direct assessment context for immediate answers', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(analysisPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const result = await analyzePracticeQuestion(
      '12 + 8 = ?',
      'direct',
      false,
      true,
      true,
    )

    expect(result).toEqual(analysisPayload)
    const request = fetchMock.mock.calls[0][1] as RequestInit
    expect(JSON.parse(String(request.body))).toEqual({
      text: '12 + 8 = ?',
      assessment_context: 'direct',
      text_reviewed: false,
      provider_consent: true,
      auto_ocr_approved: true,
    })
  })
})
