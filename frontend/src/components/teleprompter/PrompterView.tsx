import { FileText, Sparkles, Trash2 } from 'lucide-react'
import { Fragment, type ReactNode, type RefObject } from 'react'
import { getProviderOption } from '../../api/settings'
import { useTeleprompterStore } from '../../store/useTeleprompterStore'
import type { AiTaskMode } from '../../types/clearcue'

interface PrompterViewProps {
  scrollContainerRef: RefObject<HTMLDivElement | null>
  onUserScroll: () => void
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g)
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      )
    }
    if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      return (
        <em key={idx} className="italic text-emerald-200/95">
          {token.slice(1, -1)}
        </em>
      )
    }
    return <Fragment key={idx}>{token}</Fragment>
  })
}

function renderMarkdownBlocks(markdown: string): ReactNode[] {
  const lines = markdown.split(/\r?\n/)
  const nodes: ReactNode[] = []
  let bulletBuffer: string[] = []

  const flushBullets = (keyPrefix: number) => {
    if (bulletBuffer.length === 0) return
    nodes.push(
      <ul
        key={`ul-${keyPrefix}`}
        className="my-2 list-disc space-y-1.5 pl-6 text-zinc-100/95"
      >
        {bulletBuffer.map((item, i) => (
          <li key={i} className="leading-relaxed">
            {renderInlineMarkdown(item)}
          </li>
        ))}
      </ul>,
    )
    bulletBuffer = []
  }

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim()

    if (/^[-*]\s+/.test(line)) {
      bulletBuffer.push(line.replace(/^[-*]\s+/, ''))
      return
    }

    flushBullets(index)

    if (!line) {
      nodes.push(<div key={`sp-${index}`} className="h-3" />)
      return
    }

    if (line === '---' || line === '***') {
      nodes.push(
        <hr key={`hr-${index}`} className="my-4 border-t border-white/15" />,
      )
      return
    }

    if (line.startsWith('### ')) {
      nodes.push(
        <h3
          key={`h3-${index}`}
          className="mt-3 mb-1.5 text-[1.08em] font-semibold tracking-tight text-emerald-300"
        >
          {renderInlineMarkdown(line.slice(4))}
        </h3>,
      )
      return
    }

    if (line.startsWith('## ')) {
      nodes.push(
        <h2
          key={`h2-${index}`}
          className="mt-3 mb-1.5 text-[1.18em] font-semibold tracking-tight text-emerald-300"
        >
          {renderInlineMarkdown(line.slice(3))}
        </h2>,
      )
      return
    }

    if (line.startsWith('# ')) {
      nodes.push(
        <h1
          key={`h1-${index}`}
          className="mt-2 mb-2 text-[1.3em] font-bold tracking-tight text-white"
        >
          {renderInlineMarkdown(line.slice(2))}
        </h1>,
      )
      return
    }

    nodes.push(
      <p key={`p-${index}`} className="mb-2.5 leading-relaxed text-zinc-100">
        {renderInlineMarkdown(line)}
      </p>,
    )
  })

  flushBullets(lines.length)
  return nodes
}

export function PrompterView({
  scrollContainerRef,
  onUserScroll,
}: PrompterViewProps) {
  const fontSize = useTeleprompterStore((s) => s.fontSize)
  const marginX = useTeleprompterStore((s) => s.marginX)
  const scripts = useTeleprompterStore((s) => s.scripts)
  const activeScriptId = useTeleprompterStore((s) => s.activeScriptId)
  const isLocked = useTeleprompterStore((s) => s.isLocked)

  const viewMode = useTeleprompterStore((s) => s.viewMode)
  const aiPhase = useTeleprompterStore((s) => s.aiPhase)
  const aiConfig = useTeleprompterStore((s) => s.aiConfig)
  const aiTranscript = useTeleprompterStore((s) => s.aiTranscript)
  const aiAnswer = useTeleprompterStore((s) => s.aiAnswer)
  const aiError = useTeleprompterStore((s) => s.aiError)
  const sessionTranscripts = useTeleprompterStore((s) => s.sessionTranscripts)

  const setViewMode = useTeleprompterStore((s) => s.setViewMode)
  const updateAiConfig = useTeleprompterStore((s) => s.updateAiConfig)
  const regenerateFromTranscript = useTeleprompterStore(
    (s) => s.regenerateFromTranscript,
  )
  const clearAiSession = useTeleprompterStore((s) => s.clearAiSession)

  const activeScript =
    scripts.find((s) => s.id === activeScriptId) ?? scripts[0]

  const isBusy =
    aiPhase === 'listening' ||
    aiPhase === 'transcribing' ||
    aiPhase === 'streaming'
  const hasAiActivity =
    isBusy ||
    Boolean(aiTranscript || aiAnswer || aiError || sessionTranscripts.length > 0)

  const handleTaskModeClick = (mode: AiTaskMode) => {
    if (aiTranscript && !isBusy) {
      regenerateFromTranscript(mode, false)
    } else {
      updateAiConfig({ taskMode: mode })
    }
  }

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden">
      {/* Persistent View Mode Strip (hidden in Presenter Locked Mode) */}
      {!isLocked && (
        <div
          style={{ paddingLeft: `${marginX}px`, paddingRight: `${marginX}px` }}
          className="no-drag z-10 flex flex-wrap items-center justify-between gap-2 border-b border-white/5 bg-zinc-950/40 py-1.5 text-[11px]"
        >
          <div className="flex items-center rounded-md border border-white/10 bg-zinc-900/70 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('script')}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium transition ${
                viewMode === 'script'
                  ? 'bg-white/15 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <FileText className="h-3 w-3" />
              Script
            </button>
            <button
              type="button"
              onClick={() => setViewMode('qa')}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium transition ${
                viewMode === 'qa'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              AI Q&amp;A
              {hasAiActivity && (
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    aiPhase === 'listening'
                      ? 'animate-pulse bg-rose-400'
                      : 'bg-emerald-400'
                  }`}
                />
              )}
            </button>
          </div>

          {viewMode === 'qa' && (
            <div className="flex items-center gap-1.5">
              {/* Task Mode Selector */}
              <div className="flex items-center rounded-md border border-white/10 bg-zinc-900/70 p-0.5">
                <button
                  type="button"
                  onClick={() => handleTaskModeClick('answer')}
                  className={`rounded px-1.5 py-0.5 font-medium transition ${
                    aiConfig.taskMode === 'answer'
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                  title="Answer the interviewer's question concisely"
                >
                  Answer Q
                </button>
                <button
                  type="button"
                  onClick={() => handleTaskModeClick('summarize')}
                  className={`rounded px-1.5 py-0.5 font-medium transition ${
                    aiConfig.taskMode === 'summarize'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                  title="Summarize what they explained + suggest follow-up questions"
                >
                  Summarize + Ask
                </button>
              </div>

              {sessionTranscripts.length > 1 && !isBusy && (
                <button
                  type="button"
                  onClick={() => regenerateFromTranscript('summarize', true)}
                  className="rounded border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-300 transition hover:bg-emerald-500/25"
                  title="Summarize all captured segments in this session and generate follow-up questions"
                >
                  Session ({sessionTranscripts.length})
                </button>
              )}

              {hasAiActivity && (
                <button
                  type="button"
                  onClick={clearAiSession}
                  className="rounded p-1 text-zinc-400 transition hover:bg-white/10 hover:text-rose-300"
                  title="Clear AI transcript and session notes"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Viewport */}
      <div className="relative flex-1 overflow-hidden">
        {/* Subtle top reading guide line aligned near webcam eye-line */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-8 z-10 flex items-center"
        >
          <div className="h-px w-full bg-gradient-to-r from-transparent via-emerald-400/35 to-transparent" />
        </div>

        {/* Top & bottom soft gradient fades */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 z-10 h-5 bg-gradient-to-b from-zinc-950/60 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-8 bg-gradient-to-t from-zinc-950/70 to-transparent"
        />

        <div
          ref={scrollContainerRef}
          onScroll={onUserScroll}
          style={{
            fontSize: `${fontSize}px`,
            paddingLeft: `${marginX}px`,
            paddingRight: `${marginX}px`,
          }}
          className="no-scrollbar h-full overflow-y-auto pt-3 pb-24 text-zinc-100"
        >
          {viewMode === 'qa' ? (
            <div className="space-y-2.5">
              {aiPhase === 'listening' && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200">
                  Listening (
                  {aiConfig.audioSource === 'system'
                    ? 'System Audio'
                    : 'Microphone'}
                  )… press <strong>Ctrl/Cmd + Shift + A</strong> when finished.
                </div>
              )}

              {aiPhase === 'transcribing' && (
                <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-200">
                  Mentranskripsi audio dengan{' '}
                  {getProviderOption(aiConfig.llmProvider || 'gemini').name}…
                </div>
              )}

              {aiTranscript && (
                <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-sm leading-snug text-zinc-300">
                  <span className="font-semibold text-zinc-100">
                    {aiConfig.taskMode === 'summarize' ? 'Captured: ' : 'Q: '}
                  </span>
                  {aiTranscript}
                </div>
              )}

              {aiError && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/15 px-3 py-2 text-sm leading-snug text-rose-200">
                  {aiError}
                </div>
              )}

              {aiAnswer ? (
                <div>{renderMarkdownBlocks(aiAnswer)}</div>
              ) : aiPhase === 'streaming' ? (
                <p className="text-sm text-zinc-400">
                  {aiConfig.taskMode === 'summarize'
                    ? 'Summarizing key takeaways & follow-up questions…'
                    : 'Generating bullet points…'}
                </p>
              ) : !aiTranscript && !aiError && aiPhase === 'idle' ? (
                <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm leading-relaxed text-zinc-400">
                  Klik <strong className="text-zinc-200">Listen</strong> (atau
                  tekan{' '}
                  <strong className="text-zinc-200">Ctrl/Cmd + Shift + A</strong>
                  ) untuk menangkap pertanyaan atau penjelasan pembicara (maks 5
                  menit), lalu pilih{' '}
                  <strong className="text-zinc-200">Answer Q</strong> atau{' '}
                  <strong className="text-emerald-300">Summarize + Ask</strong>.
                </div>
              ) : null}
            </div>
          ) : activeScript ? (
            renderMarkdownBlocks(activeScript.content)
          ) : null}
        </div>
      </div>
    </div>
  )
}
