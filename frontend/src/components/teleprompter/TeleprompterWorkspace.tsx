import { Unlock } from 'lucide-react'
import type { RefObject } from 'react'
import '../../styles/teleprompter.css'
import { useTeleprompterStore } from '../../store/useTeleprompterStore'
import { AiSettingsDrawer } from './AiSettingsDrawer'
import { ControlBar } from './ControlBar'
import { PrompterView } from './PrompterView'
import { ScriptEditor } from './ScriptEditor'
import { StatusBadge } from './StatusBadge'

interface TeleprompterWorkspaceProps {
  scrollContainerRef: RefObject<HTMLDivElement | null>
  onResetScroll: () => void
  onToggleListen: () => void
  onUserScroll: () => void
  audioLevel: number
  elapsedSeconds: number
  onGeminiSynced?: () => void
}

export function TeleprompterWorkspace({
  scrollContainerRef,
  onResetScroll,
  onToggleListen,
  onUserScroll,
  audioLevel,
  elapsedSeconds,
  onGeminiSynced,
}: TeleprompterWorkspaceProps) {
  const isLocked = useTeleprompterStore((s) => s.isLocked)
  const privacyShield = useTeleprompterStore((s) => s.privacyShield)
  const aiPhase = useTeleprompterStore((s) => s.aiPhase)
  const setLocked = useTeleprompterStore((s) => s.setLocked)

  return (
    <div className="teleprompter-root relative flex h-screen w-screen flex-col overflow-hidden rounded-xl border border-white/10 bg-zinc-950/75 text-zinc-100 backdrop-blur-md">
      <ControlBar
        onResetScroll={onResetScroll}
        onToggleListen={onToggleListen}
        audioLevel={audioLevel}
        elapsedSeconds={elapsedSeconds}
      />

      <PrompterView
        scrollContainerRef={scrollContainerRef}
        onUserScroll={onUserScroll}
      />

      <ScriptEditor />
      <AiSettingsDrawer onGeminiSynced={onGeminiSynced} />

      {/* Corner status & one-click Unlock shortcut visible while Locked */}
      {isLocked && (
        <div className="pointer-events-none absolute right-2.5 top-2 z-20 flex items-center gap-1.5">
          <StatusBadge
            privacyShield={privacyShield}
            isLocked={isLocked}
            aiPhase={aiPhase}
            compact
          />
          <button
            type="button"
            onMouseEnter={() => void window.clearCueAPI?.setUnlockHover?.(true)}
            onMouseLeave={() =>
              void window.clearCueAPI?.setUnlockHover?.(false)
            }
            onClick={() => setLocked(false)}
            className="no-drag pointer-events-auto inline-flex cursor-pointer items-center gap-1 rounded-full border border-emerald-400/35 bg-zinc-900/90 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300 shadow-sm transition hover:border-emerald-400/70 hover:bg-emerald-500/25 hover:text-emerald-100"
            title="Klik untuk membuka kunci Teleprompter (Ctrl + Shift + L)"
            aria-label="Unlock Teleprompter"
          >
            <Unlock className="h-2.5 w-2.5" />
            <span>Unlock</span>
          </button>
        </div>
      )}
    </div>
  )
}
