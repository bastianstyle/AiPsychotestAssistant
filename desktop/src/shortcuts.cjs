const { globalShortcut } = require('electron')

/**
 * Registers global keyboard shortcuts that work across both Psychotest and
 * Teleprompter modes—even while Teleprompter is click-through locked.
 */
function registerGlobalShortcuts(handlers) {
  globalShortcut.unregisterAll()

  const bindings = [
    {
      accelerators: ['CommandOrControl+Shift+M'],
      handler: handlers.onToggleMode,
    },
    {
      accelerators: ['CommandOrControl+Shift+H'],
      handler: handlers.onToggleVisibility,
    },
    {
      accelerators: ['CommandOrControl+Shift+L'],
      handler: handlers.onToggleLock,
    },
    {
      accelerators: ['CommandOrControl+Shift+Space'],
      handler: () => handlers.onAction('toggle-play'),
    },
    {
      accelerators: ['CommandOrControl+Shift+A'],
      handler: () => handlers.onAction('toggle-listen'),
    },
    {
      accelerators: ['CommandOrControl+Shift+Up'],
      handler: () => handlers.onAction('nudge-up'),
    },
    {
      accelerators: ['CommandOrControl+Shift+Down'],
      handler: () => handlers.onAction('nudge-down'),
    },
    {
      accelerators: [
        'CommandOrControl+Shift+Plus',
        'CommandOrControl+Shift+=',
        'CommandOrControl+Shift+numadd',
      ],
      handler: () => handlers.onAction('speed-up'),
    },
    {
      accelerators: [
        'CommandOrControl+Shift+-',
        'CommandOrControl+Shift+_',
        'CommandOrControl+Shift+numsub',
      ],
      handler: () => handlers.onAction('speed-down'),
    },
  ]

  for (const binding of bindings) {
    for (const accelerator of binding.accelerators) {
      try {
        if (globalShortcut.register(accelerator, binding.handler)) {
          break
        }
      } catch {
        // Ignore unsupported accelerator strings on specific OS/keyboard layouts
      }
    }
  }
}

function unregisterAllShortcuts() {
  globalShortcut.unregisterAll()
}

module.exports = {
  registerGlobalShortcuts,
  unregisterAllShortcuts,
}
