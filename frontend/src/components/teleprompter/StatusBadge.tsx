import { Lock, Mic, Shield, ShieldAlert, Sparkles } from 'lucide-react'
import type { AiPhase } from '../../store/useTeleprompterStore'

interface StatusBadgeProps {
  privacyShield: boolean
  isLocked: boolean
  aiPhase?: AiPhase
  compact?: boolean
}

export function StatusBadge({
  privacyShield,
  isLocked,
  aiPhase = 'idle',
  compact = false,
}: StatusBadgeProps) {
  if (compact) {
    return (
      <div
        className="pointer-events-none flex items-center gap-1.5 rounded-full border border-white/10 bg-zinc-950/65 px-2 py-0.5 text-[10px] font-medium text-zinc-300"
        aria-label={
          privacyShield ? 'Privacy Shield active' : 'Privacy Shield disabled'
        }
      >
        <span
          className={`h-2 w-2 rounded-full ${
            privacyShield
              ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
              : 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]'
          }`}
        />
        {aiPhase === 'listening' && (
          <span className="inline-flex items-center gap-0.5 text-rose-400">
            <Mic className="h-2.5 w-2.5 animate-pulse" />
            REC
          </span>
        )}
        {(aiPhase === 'transcribing' || aiPhase === 'streaming') && (
          <span className="inline-flex items-center gap-0.5 text-sky-300">
            <Sparkles className="h-2.5 w-2.5 animate-pulse" />
            AI
          </span>
        )}
        {isLocked && <Lock className="h-2.5 w-2.5 text-zinc-400" />}
      </div>
    )
  }

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
        privacyShield
          ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
          : 'border-amber-500/30 bg-amber-500/15 text-amber-300'
      }`}
      title={
        privacyShield
          ? 'Privacy Shield ON: Hidden from screen capture'
          : 'Privacy Shield OFF: Visible in screen capture'
      }
    >
      {privacyShield ? (
        <Shield className="h-3 w-3" />
      ) : (
        <ShieldAlert className="h-3 w-3" />
      )}
      <span>{privacyShield ? 'Shielded' : 'Exposed'}</span>
    </div>
  )
}
