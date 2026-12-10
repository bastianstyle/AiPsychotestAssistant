import { Plus, Trash2, X } from 'lucide-react'
import { useTeleprompterStore } from '../../store/useTeleprompterStore'

export function ScriptEditor() {
  const isEditorOpen = useTeleprompterStore((s) => s.isEditorOpen)
  const isLocked = useTeleprompterStore((s) => s.isLocked)
  const scripts = useTeleprompterStore((s) => s.scripts)
  const activeScriptId = useTeleprompterStore((s) => s.activeScriptId)

  const setEditorOpen = useTeleprompterStore((s) => s.setEditorOpen)
  const setActiveScript = useTeleprompterStore((s) => s.setActiveScript)
  const createScript = useTeleprompterStore((s) => s.createScript)
  const updateScript = useTeleprompterStore((s) => s.updateScript)
  const deleteScript = useTeleprompterStore((s) => s.deleteScript)

  if (!isEditorOpen || isLocked) {
    return null
  }

  const activeScript =
    scripts.find((s) => s.id === activeScriptId) ?? scripts[0]

  return (
    <aside className="no-drag absolute inset-x-0 bottom-0 top-[41px] z-20 flex bg-zinc-950/95 backdrop-blur-lg">
      {/* Left Sidebar: Script List */}
      <div className="flex w-44 shrink-0 flex-col border-r border-white/10 bg-zinc-900/50">
        <div className="flex items-center justify-between border-b border-white/10 px-2.5 py-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Scripts
          </span>
          <button
            type="button"
            onClick={createScript}
            className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/30"
            title="New script"
          >
            <Plus className="h-3 w-3" />
            New
          </button>
        </div>

        <div className="editor-scrollbar flex-1 space-y-1 overflow-y-auto p-1.5">
          {scripts.map((script) => {
            const isActive = script.id === activeScript?.id
            return (
              <div
                key={script.id}
                className={`group flex items-center justify-between rounded-md px-2 py-1.5 text-xs transition ${
                  isActive
                    ? 'bg-white/15 text-white'
                    : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveScript(script.id)}
                  className="flex-1 truncate text-left"
                >
                  {script.title || 'Untitled'}
                </button>
                {scripts.length > 1 && (
                  <button
                    type="button"
                    onClick={() => deleteScript(script.id)}
                    className="ml-1 text-zinc-500 opacity-0 transition group-hover:opacity-100 hover:text-rose-400"
                    title="Delete script"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Right Pane: Title & Markdown Editor */}
      {activeScript && (
        <div className="flex flex-1 flex-col p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <input
              type="text"
              value={activeScript.title}
              onChange={(e) =>
                updateScript(activeScript.id, { title: e.target.value })
              }
              placeholder="Script title..."
              className="flex-1 rounded-md border border-white/10 bg-zinc-900/80 px-2.5 py-1 text-xs font-medium text-zinc-100 outline-none focus:border-emerald-400/50"
            />
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="rounded-md p-1 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
              title="Close editor"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <textarea
            value={activeScript.content}
            onChange={(e) =>
              updateScript(activeScript.id, { content: e.target.value })
            }
            placeholder="Write your script using Markdown (# Heading, **bold**, *italic*, - bullet)..."
            className="editor-scrollbar flex-1 resize-none rounded-md border border-white/10 bg-zinc-900/70 p-2.5 font-mono text-xs leading-relaxed text-zinc-100 outline-none focus:border-emerald-400/50"
          />

          <div className="mt-1.5 flex items-center justify-between text-[10px] text-zinc-500">
            <span>Markdown: # Heading, **bold**, *italic*, - list, ---</span>
            <span>Auto-saved locally</span>
          </div>
        </div>
      )}
    </aside>
  )
}
