export interface ImagePreview {
  width: number
  height: number
  size_bytes: number
  media_type: string
}

export interface QuestionExtractResponse {
  text: string
  confidence: number
  needs_user_review: boolean
  uncertainties: string[]
  preview: ImagePreview
}

export type AssessmentContext = 'direct' | 'practice' | 'active_assessment'

export interface PracticeAnalysisResponse {
  question_type: 'numerical' | 'verbal' | 'logical' | 'figural' | 'other'
  question_summary: string
  practice_answer: string
  explanation: string[]
  confidence: number
  uncertainties: string[]
  needs_user_review: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function isQuestionExtractResponse(
  value: unknown,
): value is QuestionExtractResponse {
  if (!isRecord(value) || !isRecord(value.preview)) return false

  const preview = value.preview
  return (
    typeof value.text === 'string' &&
    typeof value.confidence === 'number' &&
    value.confidence >= 0 &&
    value.confidence <= 1 &&
    typeof value.needs_user_review === 'boolean' &&
    Array.isArray(value.uncertainties) &&
    value.uncertainties.every((item) => typeof item === 'string') &&
    typeof preview.width === 'number' &&
    typeof preview.height === 'number' &&
    typeof preview.size_bytes === 'number' &&
    typeof preview.media_type === 'string'
  )
}

export function isPracticeAnalysisResponse(
  value: unknown,
): value is PracticeAnalysisResponse {
  if (!isRecord(value)) return false

  const questionTypes = [
    'numerical',
    'verbal',
    'logical',
    'figural',
    'other',
  ]
  return (
    typeof value.question_type === 'string' &&
    questionTypes.includes(value.question_type) &&
    typeof value.question_summary === 'string' &&
    typeof value.practice_answer === 'string' &&
    Array.isArray(value.explanation) &&
    value.explanation.every((item) => typeof item === 'string') &&
    typeof value.confidence === 'number' &&
    value.confidence >= 0 &&
    value.confidence <= 1 &&
    Array.isArray(value.uncertainties) &&
    value.uncertainties.every((item) => typeof item === 'string') &&
    typeof value.needs_user_review === 'boolean'
  )
}
