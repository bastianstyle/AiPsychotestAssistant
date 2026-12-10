import {
  FileText,
  GripHorizontal,
  Loader2,
  Lock,
  Mic,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ScanText,
  Shield,
  ShieldOff,
  Sparkles,
  Square,
  Unlock,
} from 'lucide-react'
import { useTeleprompterStore } from '../../store/useTeleprompterStore'
import { StatusBadge } from './StatusBadge'

interface ControlBarProps {
  onResetScroll: () => void
  onToggleListen: () => void
  audioLevel: number
  elapsedSeconds: number
}

function formatDuration(totalSec: number): string {
  const mins = Math.floor(totalSec / 60)
  const secs = totalSec % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export function ControlBar({
  onResetScroll,
  onToggleListen,
  audioLevel,
  elapsedSeconds,
}: ControlBarProps) {
  const isPlaying = useTeleprompterStore((s) => s.isPlaying)
  const isLocked = useTeleprompterStore((s) => s.isLocked)
  const privacyShield = useTeleprompterStore((s) => s.privacyShield)
  const opacity = useTeleprompterStore((s) => s.opacity)
  const fontSize = useTeleprompterStore((s) => s.fontSize)
  const scrollSpeed = useTeleprompterStore((s) => s.scrollSpeed)
  const marginX = useTeleprompterStore((s) => s.marginX)
  const isEditorOpen = useTeleprompterStore((s) => s.isEditorOpen)
  const isAiSettingsOpen = useTeleprompterStore((s) => s.isAiSettingsOpen)
  const aiPhase = useTeleprompterStore((s) => s.aiPhase)

  const setAppMode = useTeleprompterStore((s) => s.setAppMode)
  const togglePlay = useTeleprompterStore((s) => s.togglePlay)
  const toggleLock = useTeleprompterStore((s) => s.toggleLock)
  const togglePrivacyShield = useTeleprompterStore((s) => s.togglePrivacyShield)
  const setOpacity = useTeleprompterStore((s) => s.setOpacity)
  const setFontSize = useTeleprompterStore((s) => s.setFontSize)
  const adjustScrollSpeed = useTeleprompterStore((s) => s.adjustScrollSpeed)
  const setMarginX = useTeleprompterStore((s) => s.setMarginX)
  const toggleEditor = useTeleprompterStore((s) => s.toggleEditor)
  const toggleAiSettings = useTeleprompterStore((s) => s.toggleAiSettings)

  if (isLocked) {
    return null
  }

  const isListening = aiPhase === 'listening'
  const isThinking = aiPhase === 'transcribing' || aiPhase === 'streaming'

  return (
    <header className="drag-region flex items-center justify-between gap-1.5 border-b border-white/10 bg-zinc-900/70 px-2 py-1.5 text-xs text-zinc-200">
      {/* Left: Drag Handle & Playback / Listen Controls */}
      <div className="flex items-center gap-1">
        <span
          className="flex items-center text-zinc-500"
          title="Drag here to move window"
        >
          <GripHorizontal className="h-3.5 w-3.5" />
        </span>

        <button
          type="button"
          onClick={() => setAppMode('psychotest')}
          className="no-drag inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/10 px-2 py-1 font-medium text-zinc-100 transition hover:border-emerald-400/40 hover:bg-emerald-500/20 hover:text-emerald-200"
          title="Kembali ke Mode Psychotest (Ctrl/Cmd + Shift + M)"
        >
          <ScanText className="h-3.5 w-3.5 text-emerald-400" />
          <span className="hidden md:inline">Psychotest</span>
        </button>

        <button
          type="button"
          onClick={togglePlay}
          className={`no-drag inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
            isPlaying
              ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
              : 'bg-white/10 text-zinc-100 hover:bg-white/20'
          }`}
          title="Play / Pause (Ctrl/Cmd + Shift + Space)"
        >
          {isPlaying ? (
            <Pause className="h-3.5 w-3.5" />
          ) : (
            <Play className="h-3.5 w-3.5" />
          )}
          <span className="hidden lg:inline">
            {isPlaying ? 'Pause' : 'Play'}
          </span>
        </button>

        {/* Push-to-Listen AI Q&A Button */}
        <button
          type="button"
          onClick={onToggleListen}
          className={`no-drag inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
            isListening
              ? 'border border-rose-400/40 bg-rose-500/25 text-rose-200 hover:bg-rose-500/35'
              : isThinking
                ? 'border border-sky-400/30 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30'
                : 'bg-white/10 text-zinc-100 hover:bg-white/20'
          }`}
          title="Push-to-Listen AI Q&A (Ctrl/Cmd + Shift + A)"
        >
          {isListening ? (
            <>
              <Square className="h-3 w-3 fill-rose-400 text-rose-400" />
              <span className="tabular-nums">
                Stop {formatDuration(elapsedSeconds)}
              </span>
              <span
                className="ml-0.5 inline-block h-2 w-1.5 rounded-sm bg-rose-400 transition-transform"
                style={{
                  transform: `scaleY(${0.35 + audioLevel * 0.9})`,
                }}
              />
            </>
          ) : isThinking ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span className="hidden sm:inline">AI…</span>
            </>
          ) : (
            <>
              <Mic className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Listen</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onResetScroll}
          className="no-drag rounded-md p-1 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
          title="Scroll to top"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>

        {/* Speed Stepper */}
        <div
          className="no-drag flex items-center rounded-md border border-white/10 bg-zinc-950/60"
          title="Scroll speed (px/sec)"
        >
          <button
            type="button"
            onClick={() => adjustScrollSpeed(-6)}
            className="px-1.5 py-1 text-zinc-400 transition hover:text-zinc-100"
            aria-label="Decrease scroll speed"
          >
            <Minus className="h-3 w-3" />
          </button>
          <span className="min-w-[34px] text-center text-[11px] tabular-nums text-zinc-300">
            {scrollSpeed}px
          </span>
          <button
            type="button"
            onClick={() => adjustScrollSpeed(6)}
            className="px-1.5 py-1 text-zinc-400 transition hover:text-zinc-100"
            aria-label="Increase scroll speed"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Center: Typography, Margin & Opacity */}
      <div className="flex items-center gap-1.5">
        <div
          className="no-drag flex items-center rounded-md border border-white/10 bg-zinc-950/60"
          title="Font size (14px–36px)"
        >
          <button
            type="button"
            onClick={() => setFontSize(fontSize - 2)}
            className="px-1.5 py-1 text-zinc-400 transition hover:text-zinc-100"
            aria-label="Decrease font size"
          >
            <span className="text-[10px] font-semibold">A-</span>
          </button>
          <span className="min-w-[22px] text-center text-[11px] tabular-nums text-zinc-300">
            {fontSize}
          </span>
          <button
            type="button"
            onClick={() => setFontSize(fontSize + 2)}
            className="px-1.5 py-1 text-zinc-400 transition hover:text-zinc-100"
            aria-label="Increase font size"
          >
            <span className="text-[11px] font-semibold">A+</span>
          </button>
        </div>

        <div
          className="no-drag hidden items-center rounded-md border border-white/10 bg-zinc-950/60 lg:flex"
          title="Horizontal margin (px)"
        >
          <button
            type="button"
            onClick={() => setMarginX(marginX - 8)}
            className="px-1.5 py-1 text-[10px] text-zinc-400 transition hover:text-zinc-100"
            aria-label="Decrease horizontal margin"
          >
            ↔-
          </button>
          <span className="min-w-[24px] text-center text-[11px] tabular-nums text-zinc-300">
            {marginX}
          </span>
          <button
            type="button"
            onClick={() => setMarginX(marginX + 8)}
            className="px-1.5 py-1 text-[10px] text-zinc-400 transition hover:text-zinc-100"
            aria-label="Increase horizontal margin"
          >
            ↔+
          </button>
        </div>

        <label
          className="no-drag flex items-center gap-1 text-[11px] text-zinc-400"
          title={`Window opacity: ${Math.round(opacity * 100)}%`}
        >
          <input
            type="range"
            min={0.25}
            max={1}
            step={0.05}
            value={opacity}
            onChange={(e) => setOpacity(parseFloat(e.target.value))}
            className="h-1 w-12 cursor-pointer accent-emerald-400"
            aria-label="Window opacity"
          />
        </label>
      </div>

      {/* Right: Privacy Shield, AI Settings, Script Editor & Presenter Mode Lock */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={togglePrivacyShield}
          className="no-drag flex items-center gap-1 rounded-md p-0.5 transition hover:bg-white/10"
          title="Toggle Privacy Shield (Hide from screen capture)"
        >
          <StatusBadge privacyShield={privacyShield} isLocked={isLocked} />
          <span className="sr-only">
            {privacyShield ? (
              <Shield className="h-3.5 w-3.5" />
            ) : (
              <ShieldOff className="h-3.5 w-3.5" />
            )}
          </span>
        </button>

        <button
          type="button"
          onClick={toggleAiSettings}
          className={`no-drag inline-flex items-center gap-1 rounded-md px-2 py-1 transition ${
            isAiSettingsOpen
              ? 'border border-emerald-500/30 bg-emerald-500/20 text-emerald-300'
              : 'bg-white/10 text-zinc-200 hover:bg-white/20'
          }`}
          title="Configure Live AI Q&A (Keys, Audio Source, Context)"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">AI</span>
        </button>

        <button
          type="button"
          onClick={toggleEditor}
          className={`no-drag inline-flex items-center gap-1 rounded-md px-2 py-1 transition ${
            isEditorOpen
              ? 'border border-sky-500/30 bg-sky-500/20 text-sky-300'
              : 'bg-white/10 text-zinc-200 hover:bg-white/20'
          }`}
          title="Open / Close Script Editor"
        >
          <FileText className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Scripts</span>
        </button>

        <button
          type="button"
          onClick={toggleLock}
          className="no-drag inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-zinc-100 transition hover:bg-emerald-500/25 hover:text-emerald-200"
          title="Enter Presenter Mode / Click-Through Lock (Ctrl/Cmd + Shift + L)"
        >
          {isLocked ? (
            <Lock className="h-3.5 w-3.5" />
          ) : (
            <Unlock className="h-3.5 w-3.5" />
          )}
          <span className="hidden sm:inline">Lock</span>
        </button>
      </div>
    </header>
  )
}
