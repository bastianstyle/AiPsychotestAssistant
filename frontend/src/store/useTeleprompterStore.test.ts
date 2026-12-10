import { beforeEach, describe, expect, it } from 'vitest'
import { useTeleprompterStore } from './useTeleprompterStore'

describe('useTeleprompterStore', () => {
  beforeEach(() => {
    useTeleprompterStore.setState({
      isHydrated: false,
      appMode: 'psychotest',
      isPlaying: false,
      isEditorOpen: false,
      isAiSettingsOpen: false,
      viewMode: 'script',
      scrollSpeed: 42,
      fontSize: 22,
      marginX: 28,
      opacity: 0.92,
      privacyShield: true,
      isLocked: false,
      activeScriptId: 'welcome-script',
      scripts: [
        {
          id: 'welcome-script',
          title: 'Initial',
          content: '# Initial',
          updatedAt: 1,
        },
      ],
      aiPhase: 'idle',
      aiTranscript: '',
      aiAnswer: '',
      aiError: null,
      sessionTranscripts: [],
    })
  })

  it('switches modes and resets playing/drawers/lock when returning to psychotest', () => {
    const store = useTeleprompterStore.getState()
    store.setAppMode('teleprompter')
    expect(useTeleprompterStore.getState().appMode).toBe('teleprompter')

    useTeleprompterStore.setState({
      isPlaying: true,
      isEditorOpen: true,
      isLocked: true,
    })

    useTeleprompterStore.getState().setAppMode('psychotest')
    const state = useTeleprompterStore.getState()
    expect(state.appMode).toBe('psychotest')
    expect(state.isPlaying).toBe(false)
    expect(state.isEditorOpen).toBe(false)
    expect(state.isLocked).toBe(false)

    state.toggleAppMode()
    expect(useTeleprompterStore.getState().appMode).toBe('teleprompter')
  })

  it('clamps scrollSpeed, fontSize, marginX, and opacity within valid bounds', () => {
    const store = useTeleprompterStore.getState()

    store.setScrollSpeed(5)
    expect(useTeleprompterStore.getState().scrollSpeed).toBe(10)
    store.setScrollSpeed(500)
    expect(useTeleprompterStore.getState().scrollSpeed).toBe(200)

    store.setFontSize(8)
    expect(useTeleprompterStore.getState().fontSize).toBe(14)
    store.setFontSize(60)
    expect(useTeleprompterStore.getState().fontSize).toBe(36)

    store.setMarginX(0)
    expect(useTeleprompterStore.getState().marginX).toBe(12)
    store.setMarginX(250)
    expect(useTeleprompterStore.getState().marginX).toBe(120)

    store.setOpacity(0.1)
    expect(useTeleprompterStore.getState().opacity).toBe(0.25)
    store.setOpacity(1.5)
    expect(useTeleprompterStore.getState().opacity).toBe(1)
  })

  it('supports script CRUD while keeping at least one script', () => {
    useTeleprompterStore.getState().createScript()
    let state = useTeleprompterStore.getState()
    expect(state.scripts).toHaveLength(2)
    const createdId = state.activeScriptId

    state.updateScript(createdId, { title: 'Demo Pitch', content: '# Pitch' })
    state = useTeleprompterStore.getState()
    const updated = state.scripts.find((s) => s.id === createdId)
    expect(updated?.title).toBe('Demo Pitch')
    expect(updated?.content).toBe('# Pitch')

    state.deleteScript(createdId)
    state = useTeleprompterStore.getState()
    expect(state.scripts).toHaveLength(1)

    // Deleting the last remaining script should be a no-op
    state.deleteScript(state.scripts[0]!.id)
    expect(useTeleprompterStore.getState().scripts).toHaveLength(1)
  })

  it('transitions AI stream state machine and avoids duplicate session entries', () => {
    const store = useTeleprompterStore.getState()

    store.handleAiStreamEvent({ type: 'transcribing' })
    expect(useTeleprompterStore.getState().aiPhase).toBe('transcribing')
    expect(useTeleprompterStore.getState().viewMode).toBe('qa')

    store.handleAiStreamEvent({ type: 'transcript', text: 'What is SOLID?' })
    expect(useTeleprompterStore.getState().aiPhase).toBe('streaming')
    expect(useTeleprompterStore.getState().aiTranscript).toBe('What is SOLID?')

    store.handleAiStreamEvent({ type: 'delta', text: '- **Single' })
    store.handleAiStreamEvent({ type: 'delta', text: ' Responsibility**' })
    expect(useTeleprompterStore.getState().aiAnswer).toBe(
      '- **Single Responsibility**',
    )

    store.handleAiStreamEvent({
      type: 'done',
      transcript: 'What is SOLID?',
      answer: '- **Single Responsibility**',
    })
    expect(useTeleprompterStore.getState().aiPhase).toBe('ready')
    expect(useTeleprompterStore.getState().sessionTranscripts).toHaveLength(1)

    // Re-running on same transcript should not duplicate session history
    store.handleAiStreamEvent({
      type: 'done',
      transcript: 'What is SOLID?',
      answer: '- Summary',
    })
    expect(useTeleprompterStore.getState().sessionTranscripts).toHaveLength(1)

    store.handleAiStreamEvent({ type: 'error', message: 'Rate limited' })
    expect(useTeleprompterStore.getState().aiPhase).toBe('error')
    expect(useTeleprompterStore.getState().aiError).toBe('Rate limited')
  })

  it('tracks multi-provider models matching Psychotest provider catalog', () => {
    const store = useTeleprompterStore.getState()

    store.updateAiConfig({
      llmProvider: 'openai',
      llmModel: 'gpt-4o-mini',
      providerModels: { openai: 'gpt-4o-mini' },
    })

    let state = useTeleprompterStore.getState()
    expect(state.aiConfig.llmProvider).toBe('openai')
    expect(state.aiConfig.llmModel).toBe('gpt-4o-mini')
    expect(state.aiConfig.providerModels?.openai).toBe('gpt-4o-mini')

    store.updateAiConfig({ llmProvider: 'anthropic' })
    state = useTeleprompterStore.getState()
    expect(state.aiConfig.llmProvider).toBe('anthropic')
    expect(state.aiConfig.llmModel).toBe('claude-3-5-haiku-latest')
    expect(state.aiConfig.providerModels?.openai).toBe('gpt-4o-mini')
  })
})
