const {
  DEFAULT_GEMINI_MODEL,
  PROVIDER_DEFINITIONS,
  getDecryptedApiKey,
  getStoredSettings,
  normalizeProviderId,
} = require('./store.cjs')

const GROQ_STT_URL = 'https://api.groq.com/openai/v1/audio/transcriptions'
const OPENAI_STT_URL = 'https://api.openai.com/v1/audio/transcriptions'
const OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions'

const OPENAI_COMPATIBLE_CHAT = {
  groq: {
    label: 'Groq',
    url: 'https://api.groq.com/openai/v1/chat/completions',
  },
  openai: {
    label: 'OpenAI',
    url: OPENROUTER_CHAT_URL.replace(
      'openrouter.ai/api/v1',
      'api.openai.com/v1',
    ),
  },
  openrouter: {
    label: 'OpenRouter',
    url: OPENROUTER_CHAT_URL,
  },
}

const PROVIDER_DISPLAY_NAMES = {
  gemini: 'Google Gemini',
  groq: 'Groq',
  openai: 'OpenAI',
  openrouter: 'OpenRouter',
  anthropic: 'Anthropic Claude',
}

const GROQ_MODELS_URL = 'https://api.groq.com/openai/v1/models'
const GROQ_STT_MODEL = 'whisper-large-v3-turbo'
const OPENAI_STT_MODEL = 'whisper-1'
const ANTHROPIC_MESSAGES_URL = 'https://api.anthropic.com/v1/messages'

const PREFERRED_GROQ_CHAT_MODELS = [
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'qwen/qwen3-32b',
  'openai/gpt-oss-20b',
]

let cachedGroqModel = null
let cachedGroqKeyHint = null
let activeController = null

function cancelActiveAiRequest() {
  if (activeController) {
    activeController.abort()
    activeController = null
  }
}

function getFileExtension(mimeType) {
  if (mimeType.includes('ogg')) return 'ogg'
  if (mimeType.includes('mp4') || mimeType.includes('m4a')) return 'm4a'
  if (mimeType.includes('wav')) return 'wav'
  return 'webm'
}

function buildSystemPrompt(userContext, language, mode) {
  const langInstruction =
    language === 'id'
      ? 'Respond in Indonesian.'
      : language === 'en'
        ? 'Respond in English.'
        : 'Respond in the same language as the spoken transcript (Indonesian or English).'

  const contextBlock = userContext.trim()
    ? `\n\nSpeaker background / context to reference naturally when relevant:\n${userContext.trim()}`
    : ''

  if (mode === 'summarize') {
    return (
      [
        'You are ClearCue, a real-time floating interview and meeting assistant.',
        langInstruction,
        'Analyze what the recruiter, interviewer, or speaker explained and produce two concise Markdown sections:',
        '### Key Summary',
        '- 2 to 3 crisp bullet points capturing the core takeaways (role, expectations, stack, or priorities) with **bold** highlights.',
        '### Follow-Up Questions',
        '- 2 to 3 sharp, thoughtful questions the user can ask them based directly on what they just explained.',
        'Keep total length under 130 words for fast glance reading. No preamble or meta commentary.',
      ].join('\n') + contextBlock
    )
  }

  return (
    [
      'You are ClearCue, a real-time floating teleprompter assistant for live Q&A and interviews.',
      langInstruction,
      'Formatting rules for fast glance reading:',
      '- Reply with 3 to 4 concise bullet points using `- ` and **bold** key phrases.',
      '- Keep the total answer under 95 words.',
      '- No preamble, no filler, no meta commentary—start immediately with the answer points.',
      '- Prioritize concrete actions, metrics, or examples over generic textbook definitions.',
    ].join('\n') + contextBlock
  )
}

async function parseErrorMessage(response, providerName) {
  if (response.status === 401 || response.status === 403) {
    return `${providerName} API key tidak valid atau ditolak (HTTP ${response.status}). Periksa kembali key di Pengaturan AI.`
  }
  if (response.status === 404) {
    return `Model ${providerName} tidak ditemukan (HTTP 404). Pilih model lain di Pengaturan AI.`
  }

  let rawDetail = ''
  let errorCode = ''
  try {
    const text = await response.text()
    const parsed = JSON.parse(text)
    if (parsed && parsed.error) {
      rawDetail =
        typeof parsed.error.message === 'string' ? parsed.error.message : ''
      errorCode =
        typeof parsed.error.code === 'string'
          ? parsed.error.code
          : typeof parsed.error.type === 'string'
            ? parsed.error.type
            : ''
    }
  } catch {
    // Fallback to HTTP status
  }

  if (response.status === 429) {
    if (
      errorCode === 'insufficient_quota' ||
      /exceeded your current quota|billing/i.test(rawDetail)
    ) {
      return `Saldo / kuota billing ${providerName} habis atau belum aktif (HTTP 429). Pilih penyedia lain seperti Google Gemini atau Groq di Pengaturan AI.`
    }
    return `${providerName} mencapai batas rate limit / kuota (HTTP 429). Tunggu beberapa detik lalu coba lagi.`
  }

  if (rawDetail) {
    return `${providerName} error: ${rawDetail}`
  }
  return `${providerName} gagal merespons (HTTP ${response.status}).`
}

async function transcribeWhisperCompatible({
  audioBytes,
  mimeType,
  language,
  apiKey,
  sttUrl,
  sttModel,
  providerLabel,
  signal,
}) {
  const ext = getFileExtension(mimeType)
  const cleanMime = mimeType.split(';')[0] || 'audio/webm'
  const form = new FormData()
  const blob = new Blob([new Uint8Array(audioBytes)], { type: cleanMime })

  form.append('file', blob, `question.${ext}`)
  form.append('model', sttModel)
  form.append('response_format', 'json')
  if (language !== 'auto') {
    form.append('language', language)
  }

  const response = await fetch(sttUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: form,
    signal,
  })

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, providerLabel))
  }

  const data = await response.json()
  return (data && typeof data.text === 'string' ? data.text : '').trim()
}

async function transcribeWithGemini({
  audioBytes,
  mimeType,
  language,
  geminiKey,
  geminiModel,
  signal,
}) {
  const cleanMime = mimeType.split(';')[0] || 'audio/webm'
  const base64Audio = Buffer.from(audioBytes).toString('base64')
  const model =
    (geminiModel || DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent`

  const langHint =
    language === 'id'
      ? ' Bahasa ucapan adalah Bahasa Indonesia.'
      : language === 'en'
        ? ' The spoken language is English.'
        : ''

  const prompt =
    'Transkripsikan ucapan suara pada audio ini secara akurat kata demi kata menjadi teks polos. Keluarkan HANYA kalimat yang diucapkan tanpa tanda kutip, tanpa timestamp, tanpa label pembicara, dan tanpa penjelasan tambahan. Jika tidak ada ucapan manusia yang terdengar, kembalikan string kosong.' +
    langHint

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': geminiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: cleanMime,
                data: base64Audio,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.0,
        maxOutputTokens: 500,
      },
    }),
    signal,
  })

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Google Gemini'))
  }

  const payload = await response.json()
  const parts = payload?.candidates?.[0]?.content?.parts
  if (!Array.isArray(parts)) return ''
  return parts
    .map((part) => (part && typeof part.text === 'string' ? part.text : ''))
    .join('')
    .trim()
}

async function transcribeWithOpenRouter({
  audioBytes,
  mimeType,
  language,
  openrouterKey,
  signal,
}) {
  const format = getFileExtension(mimeType)
  const base64Audio = Buffer.from(audioBytes).toString('base64')
  const langHint =
    language === 'id'
      ? ' Spoken language: Indonesian.'
      : language === 'en'
        ? ' Spoken language: English.'
        : ''

  const response = await fetch(OPENROUTER_CHAT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openrouterKey}`,
    },
    body: JSON.stringify({
      model: 'google/gemini-2.5-flash',
      temperature: 0.0,
      max_tokens: 500,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text:
                'Transcribe this spoken audio verbatim into plain text only, with no quotes, timestamps, or commentary. If silent, output nothing.' +
                langHint,
            },
            {
              type: 'input_audio',
              input_audio: {
                data: base64Audio,
                format,
              },
            },
          ],
        },
      ],
    }),
    signal,
  })

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'OpenRouter'))
  }

  const payload = await response.json()
  const text = payload?.choices?.[0]?.message?.content
  return typeof text === 'string' ? text.trim() : ''
}

async function consumeSseStream(body, onJsonEvent) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split(/\r?\n/)
    buffer = lines.pop() ?? ''

    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (!line.startsWith('data:')) continue
      const dataStr = line.slice(5).trim()
      if (!dataStr || dataStr === '[DONE]') continue

      try {
        onJsonEvent(JSON.parse(dataStr))
      } catch {
        // Ignore partial or non-JSON keepalive frames
      }
    }
  }
}

async function resolveGroqChatModel(groqKey, preferredModel, signal) {
  const trimmedPreferred =
    typeof preferredModel === 'string' ? preferredModel.trim() : ''
  if (trimmedPreferred) {
    return trimmedPreferred
  }

  const keyHint = groqKey.slice(-8)
  if (cachedGroqModel && cachedGroqKeyHint === keyHint) {
    return cachedGroqModel
  }

  try {
    const response = await fetch(GROQ_MODELS_URL, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${groqKey}`,
      },
      signal,
    })

    if (response.ok) {
      const data = await response.json()
      const availableIds = (Array.isArray(data?.data) ? data.data : [])
        .filter((m) => m && m.id && m.active !== false)
        .map((m) => m.id)
        .filter(
          (id) =>
            !/whisper|guard|safeguard|orpheus|tts|embed|audio|prompt/i.test(id),
        )

      for (const preferred of PREFERRED_GROQ_CHAT_MODELS) {
        if (availableIds.includes(preferred)) {
          cachedGroqModel = preferred
          cachedGroqKeyHint = keyHint
          return preferred
        }
      }

      if (availableIds[0]) {
        cachedGroqModel = availableIds[0]
        cachedGroqKeyHint = keyHint
        return availableIds[0]
      }
    }
  } catch (err) {
    if (signal.aborted) throw err
  }

  return PREFERRED_GROQ_CHAT_MODELS[0]
}

async function streamFromOpenAiCompatible({
  provider,
  userPrompt,
  systemPrompt,
  apiKey,
  modelName,
  signal,
  onDelta,
}) {
  const target = OPENAI_COMPATIBLE_CHAT[provider] || OPENAI_COMPATIBLE_CHAT.openai
  const model =
    provider === 'groq'
      ? await resolveGroqChatModel(apiKey, modelName, signal)
      : (
          modelName ||
          PROVIDER_DEFINITIONS[provider]?.defaultModel ||
          'gpt-4.1-mini'
        ).trim()

  const response = await fetch(target.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      stream: true,
      temperature: 0.4,
      max_tokens: 750,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
    signal,
  })

  if (!response.ok || !response.body) {
    if (provider === 'groq') {
      cachedGroqModel = null
    }
    throw new Error(await parseErrorMessage(response, target.label))
  }

  let fullAnswer = ''
  await consumeSseStream(response.body, (payload) => {
    const chunk = payload?.choices?.[0]?.delta?.content
    if (chunk) {
      fullAnswer += chunk
      onDelta(chunk)
    }
  })

  return fullAnswer.trim()
}

async function streamFromGemini({
  userPrompt,
  systemPrompt,
  geminiKey,
  geminiModel,
  signal,
  onDelta,
}) {
  const model =
    (geminiModel || DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:streamGenerateContent?alt=sse`

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': geminiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userPrompt }],
        },
      ],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 380,
      },
    }),
    signal,
  })

  if (!response.ok || !response.body) {
    throw new Error(await parseErrorMessage(response, 'Google Gemini'))
  }

  let fullAnswer = ''
  await consumeSseStream(response.body, (payload) => {
    const parts = payload?.candidates?.[0]?.content?.parts
    if (!Array.isArray(parts)) return
    for (const part of parts) {
      if (part && part.text) {
        fullAnswer += part.text
        onDelta(part.text)
      }
    }
  })

  return fullAnswer.trim()
}

async function streamFromAnthropic({
  userPrompt,
  systemPrompt,
  anthropicKey,
  anthropicModel,
  signal,
  onDelta,
}) {
  const model =
    (anthropicModel || PROVIDER_DEFINITIONS.anthropic.defaultModel).trim() ||
    PROVIDER_DEFINITIONS.anthropic.defaultModel

  const response = await fetch(ANTHROPIC_MESSAGES_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': anthropicKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      stream: true,
      max_tokens: 550,
      temperature: 0.4,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    }),
    signal,
  })

  if (!response.ok || !response.body) {
    throw new Error(await parseErrorMessage(response, 'Anthropic Claude'))
  }

  let fullAnswer = ''
  await consumeSseStream(response.body, (payload) => {
    if (
      payload?.type === 'content_block_delta' &&
      typeof payload?.delta?.text === 'string'
    ) {
      fullAnswer += payload.delta.text
      onDelta(payload.delta.text)
    }
  })

  return fullAnswer.trim()
}

function resolveConfiguredModel(ai, provider) {
  if (
    ai &&
    ai.providerModels &&
    typeof ai.providerModels[provider] === 'string' &&
    ai.providerModels[provider].trim()
  ) {
    return ai.providerModels[provider].trim()
  }
  if (
    ai &&
    ai.llmProvider === provider &&
    typeof ai.llmModel === 'string' &&
    ai.llmModel.trim()
  ) {
    return ai.llmModel.trim()
  }
  if (
    provider === 'gemini' &&
    ai &&
    typeof ai.geminiModel === 'string' &&
    ai.geminiModel.trim()
  ) {
    return ai.geminiModel.trim()
  }
  return PROVIDER_DEFINITIONS[provider]?.defaultModel || DEFAULT_GEMINI_MODEL
}

async function transcribeWithSelectedProvider(
  audioBytes,
  mimeType,
  ai,
  provider,
  activeKey,
  signal,
) {
  if (provider === 'gemini') {
    const geminiModel = resolveConfiguredModel(ai, 'gemini')
    return transcribeWithGemini({
      audioBytes,
      mimeType,
      language: ai.language,
      geminiKey: activeKey,
      geminiModel,
      signal,
    })
  }

  if (provider === 'groq') {
    return transcribeWhisperCompatible({
      audioBytes,
      mimeType,
      language: ai.language,
      apiKey: activeKey,
      sttUrl: GROQ_STT_URL,
      sttModel: GROQ_STT_MODEL,
      providerLabel: 'Groq Whisper',
      signal,
    })
  }

  if (provider === 'openai') {
    return transcribeWhisperCompatible({
      audioBytes,
      mimeType,
      language: ai.language,
      apiKey: activeKey,
      sttUrl: OPENAI_STT_URL,
      sttModel: OPENAI_STT_MODEL,
      providerLabel: 'OpenAI Whisper',
      signal,
    })
  }

  if (provider === 'openrouter') {
    return transcribeWithOpenRouter({
      audioBytes,
      mimeType,
      language: ai.language,
      openrouterKey: activeKey,
      signal,
    })
  }

  // Anthropic does not expose a native STT audio endpoint; check if Groq or Gemini key was previously configured
  const savedGroqKey = getDecryptedApiKey('groq')
  if (savedGroqKey) {
    return transcribeWhisperCompatible({
      audioBytes,
      mimeType,
      language: ai.language,
      apiKey: savedGroqKey,
      sttUrl: GROQ_STT_URL,
      sttModel: GROQ_STT_MODEL,
      providerLabel: 'Groq Whisper',
      signal,
    })
  }

  const savedGeminiKey = getDecryptedApiKey('gemini')
  if (savedGeminiKey) {
    return transcribeWithGemini({
      audioBytes,
      mimeType,
      language: ai.language,
      geminiKey: savedGeminiKey,
      geminiModel: resolveConfiguredModel(ai, 'gemini'),
      signal,
    })
  }

  throw new Error(
    'Anthropic Claude belum mendukung input audio langsung. Pilih Google Gemini, Groq, atau OpenRouter di Pengaturan AI untuk menggunakan fitur Listen.',
  )
}

async function runLlmCompletion(transcript, mode, signal, emit) {
  const { ai } = getStoredSettings()
  const provider = normalizeProviderId(ai.llmProvider, 'gemini')
  const providerLabel = PROVIDER_DISPLAY_NAMES[provider] || provider
  const apiKey = getDecryptedApiKey(provider)

  if (!apiKey) {
    emit({
      type: 'error',
      message: `API key ${providerLabel} belum diisi. Buka Pengaturan AI untuk memasukkan API key atau pilih penyedia AI lain.`,
    })
    return
  }

  emit({ type: 'transcript', text: transcript })

  const systemPrompt = buildSystemPrompt(ai.userContext, ai.language, mode)
  const userPrompt =
    mode === 'summarize'
      ? `Interviewer / speaker explanation transcript:\n"${transcript}"`
      : `Spoken question / prompt:\n"${transcript}"`

  const modelName = resolveConfiguredModel(ai, provider)
  let answer = ''

  if (provider === 'gemini') {
    answer = await streamFromGemini({
      userPrompt,
      systemPrompt,
      geminiKey: apiKey,
      geminiModel: modelName,
      signal,
      onDelta: (text) => emit({ type: 'delta', text }),
    })
  } else if (provider === 'anthropic') {
    answer = await streamFromAnthropic({
      userPrompt,
      systemPrompt,
      anthropicKey: apiKey,
      anthropicModel: modelName,
      signal,
      onDelta: (text) => emit({ type: 'delta', text }),
    })
  } else {
    answer = await streamFromOpenAiCompatible({
      provider,
      userPrompt,
      systemPrompt,
      apiKey,
      modelName,
      signal,
      onDelta: (text) => emit({ type: 'delta', text }),
    })
  }

  emit({ type: 'done', transcript, answer })
}

async function processQuestionAudio(audioBytes, mimeType, mode, emit) {
  cancelActiveAiRequest()
  const controller = new AbortController()
  activeController = controller

  try {
    if (audioBytes.byteLength < 512) {
      emit({
        type: 'error',
        message:
          'Rekaman audio terlalu singkat. Tahan lebih lama saat pembicara berbicara.',
      })
      return
    }

    const { ai } = getStoredSettings()
    const provider = normalizeProviderId(ai.llmProvider, 'gemini')
    const providerLabel = PROVIDER_DISPLAY_NAMES[provider] || provider
    const activeKey = getDecryptedApiKey(provider)

    if (!activeKey) {
      emit({
        type: 'error',
        message: `API key ${providerLabel} belum diisi. Buka Pengaturan AI untuk memasukkan API key.`,
      })
      return
    }

    const resolvedMode = mode ?? ai.taskMode

    emit({ type: 'transcribing' })

    const transcript = await transcribeWithSelectedProvider(
      audioBytes,
      mimeType,
      ai,
      provider,
      activeKey,
      controller.signal,
    )

    if (transcript.length < 2) {
      emit({
        type: 'error',
        message:
          'Tidak ada ucapan yang tertangkap. Pastikan sumber audio (System Audio / Mic) sudah sesuai.',
      })
      return
    }

    await runLlmCompletion(transcript, resolvedMode, controller.signal, emit)
  } catch (err) {
    if (controller.signal.aborted) {
      return
    }
    const message =
      err instanceof Error ? err.message : 'Terjadi kesalahan saat memproses AI.'
    emit({ type: 'error', message })
  } finally {
    if (activeController === controller) {
      activeController = null
    }
  }
}

async function processTranscriptText(transcriptText, mode, emit) {
  cancelActiveAiRequest()
  const controller = new AbortController()
  activeController = controller

  try {
    const trimmed = transcriptText.trim()
    if (trimmed.length < 2) {
      emit({
        type: 'error',
        message: 'Belum ada transkrip yang bisa dirangkum.',
      })
      return
    }

    await runLlmCompletion(trimmed, mode, controller.signal, emit)
  } catch (err) {
    if (controller.signal.aborted) {
      return
    }
    const message =
      err instanceof Error ? err.message : 'Terjadi kesalahan saat memproses AI.'
    emit({ type: 'error', message })
  } finally {
    if (activeController === controller) {
      activeController = null
    }
  }
}

module.exports = {
  cancelActiveAiRequest,
  processQuestionAudio,
  processTranscriptText,
}
