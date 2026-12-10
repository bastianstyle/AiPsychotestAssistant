const {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  screen,
  session,
  Tray,
} = require('electron')
const { spawn, spawnSync } = require('node:child_process')
const fs = require('node:fs')
const http = require('node:http')
const net = require('node:net')
const path = require('node:path')
const zlib = require('node:zlib')

const {
  cancelActiveAiRequest,
  processQuestionAudio,
  processTranscriptText,
} = require('./aiService.cjs')
const {
  registerGlobalShortcuts,
  unregisterAllShortcuts,
} = require('./shortcuts.cjs')
const {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_PSYCHOTEST_BOUNDS,
  DEFAULT_TELEPROMPTER_HEIGHT,
  DEFAULT_TELEPROMPTER_WIDTH,
  PROVIDER_IDS,
  clamp,
  getAiStatus,
  getDecryptedApiKey,
  getStoredSettings,
  normalizeProviderId,
  readEnvConfig,
  saveEncryptedApiKey,
  updateStoredSettings,
} = require('./store.cjs')

let mainWindow = null
let tray = null
let sidecarProcess = null
let pendingDisplayRequest = null
let isQuitting = false
let boundsSaveTimer = null
let activeSidecarPort = 8000
let activeSidecarEnvFile = null

function crc32(buf) {
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i]
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crcBuf])
}

/**
 * Generates a crisp 16x16 RGBA PNG icon in-memory for the System Tray.
 */
function createTrayIcon() {
  const size = 16
  const raw = Buffer.alloc(size * (1 + size * 4))

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4)
    raw[rowStart] = 0

    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4
      const inFrame = x >= 1 && x <= 14 && y >= 2 && y <= 13
      const isCorner = (x === 1 || x === 14) && (y === 2 || y === 13)

      if (!inFrame || isCorner) {
        raw[px] = 0
        raw[px + 1] = 0
        raw[px + 2] = 0
        raw[px + 3] = 0
        continue
      }

      const isBorder = x === 1 || x === 14 || y === 2 || y === 13
      const isPromptBar = y === 5 && x >= 4 && x <= 11
      const isSecondBar = y === 8 && x >= 4 && x <= 9
      const isShieldDot = x >= 10 && x <= 12 && y >= 9 && y <= 11

      if (isShieldDot) {
        raw[px] = 52
        raw[px + 1] = 211
        raw[px + 2] = 153
        raw[px + 3] = 255
      } else if (isPromptBar || isSecondBar) {
        raw[px] = 244
        raw[px + 1] = 244
        raw[px + 2] = 245
        raw[px + 3] = 255
      } else if (isBorder) {
        raw[px] = 161
        raw[px + 1] = 161
        raw[px + 2] = 170
        raw[px + 3] = 255
      } else {
        raw[px] = 24
        raw[px + 1] = 24
        raw[px + 2] = 27
        raw[px + 3] = 240
      }
    }
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])

  return nativeImage.createFromBuffer(png)
}

function getTopCenterPosition(width) {
  const { workArea } = screen.getPrimaryDisplay()
  const x = Math.round(workArea.x + (workArea.width - width) / 2)
  const y = workArea.y + 12
  return { x, y }
}

function getCenteredPosition(width, height) {
  const { workArea } = screen.getPrimaryDisplay()
  const x = Math.round(workArea.x + (workArea.width - width) / 2)
  const y = Math.round(workArea.y + (workArea.height - height) / 2)
  return { x, y }
}

function isBoundsVisible(bounds) {
  if (typeof bounds.x !== 'number' || typeof bounds.y !== 'number') {
    return false
  }
  const display = screen.getDisplayMatching({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
  })
  const area = display.workArea
  return (
    bounds.x + bounds.width > area.x + 40 &&
    bounds.x < area.x + area.width - 40 &&
    bounds.y + bounds.height > area.y + 40 &&
    bounds.y < area.y + area.height - 40
  )
}

function getSafeModeBounds(mode, settings) {
  if (mode === 'teleprompter') {
    const saved = settings.teleprompterBounds || {}
    const width = saved.width || DEFAULT_TELEPROMPTER_WIDTH
    const height = saved.height || DEFAULT_TELEPROMPTER_HEIGHT
    if (isBoundsVisible({ x: saved.x, y: saved.y, width, height })) {
      return { x: saved.x, y: saved.y, width, height }
    }
    return { ...getTopCenterPosition(width), width, height }
  }

  const saved = settings.psychotestBounds || {}
  const width = saved.width || DEFAULT_PSYCHOTEST_BOUNDS.width
  const height = saved.height || DEFAULT_PSYCHOTEST_BOUNDS.height
  if (isBoundsVisible({ x: saved.x, y: saved.y, width, height })) {
    return { x: saved.x, y: saved.y, width, height }
  }
  return { ...getCenteredPosition(width, height), width, height }
}

function applyPrivacyShield(enabled) {
  if (!mainWindow || mainWindow.isDestroyed()) return
  mainWindow.setContentProtection(Boolean(enabled))
}

function applyInteractionMode(locked, mode) {
  if (!mainWindow || mainWindow.isDestroyed()) return
  const isTeleprompterLocked = mode === 'teleprompter' && Boolean(locked)
  const isPsychotestLocked = mode === 'psychotest' && Boolean(locked)

  if (isTeleprompterLocked) {
    mainWindow.setIgnoreMouseEvents(true, { forward: true })
    mainWindow.setFocusable(false)
  } else {
    mainWindow.setIgnoreMouseEvents(false)
    mainWindow.setFocusable(true)
  }

  if (mode === 'psychotest') {
    mainWindow.setAlwaysOnTop(isPsychotestLocked, 'screen-saver')
  }

  applyPrivacyShield(getStoredSettings().privacyShield)
}

function syncRendererState(partial) {
  if (!mainWindow || mainWindow.isDestroyed()) return
  mainWindow.webContents.send('clearcue:state-sync', partial)
}

function setLockedState(locked) {
  const current = getStoredSettings()
  const effectiveLocked = Boolean(locked)
  const updated = updateStoredSettings({ isLocked: effectiveLocked })
  applyInteractionMode(updated.isLocked, updated.appMode)
  syncRendererState({ isLocked: updated.isLocked })
  rebuildTrayMenu()
}

function setPrivacyShieldState(enabled) {
  const updated = updateStoredSettings({ privacyShield: Boolean(enabled) })
  applyPrivacyShield(updated.privacyShield)
  syncRendererState({ privacyShield: updated.privacyShield })
  rebuildTrayMenu()
}

function applyAppMode(nextMode, options = {}) {
  if (nextMode !== 'psychotest' && nextMode !== 'teleprompter') return
  const current = getStoredSettings()

  const boundsPatch = {}
  if (
    mainWindow &&
    !mainWindow.isDestroyed() &&
    current.appMode !== nextMode &&
    !mainWindow.isMaximized() &&
    !mainWindow.isMinimized()
  ) {
    const currentBounds = mainWindow.getBounds()
    if (current.appMode === 'teleprompter') {
      boundsPatch.teleprompterBounds = currentBounds
    } else {
      boundsPatch.psychotestBounds = currentBounds
    }
  }

  const nextLocked =
    nextMode === 'psychotest'
      ? false
      : typeof options.forceLock === 'boolean'
        ? options.forceLock
        : current.isLocked

  const updated = updateStoredSettings({
    ...boundsPatch,
    appMode: nextMode,
    isLocked: nextLocked,
  })

  if (mainWindow && !mainWindow.isDestroyed()) {
    const targetBounds = getSafeModeBounds(nextMode, updated)

    if (nextMode === 'psychotest') {
      mainWindow.setIgnoreMouseEvents(false)
      mainWindow.setFocusable(true)
      mainWindow.setSkipTaskbar(false)
      mainWindow.setAlwaysOnTop(false)
      mainWindow.setVisibleOnAllWorkspaces(false)
      mainWindow.setOpacity(clamp(updated.opacity, 0.25, 1))
      mainWindow.setMinimumSize(760, 580)
      mainWindow.setBounds(targetBounds)
      if (mainWindow.isVisible()) {
        mainWindow.show()
        mainWindow.focus()
      }
    } else {
      if (mainWindow.isMaximized()) {
        mainWindow.unmaximize()
      }
      mainWindow.setMinimumSize(360, 130)
      mainWindow.setBounds(targetBounds)
      mainWindow.setAlwaysOnTop(true, 'screen-saver')
      mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
      mainWindow.setSkipTaskbar(true)
      mainWindow.setOpacity(clamp(updated.opacity, 0.25, 1))
      applyInteractionMode(updated.isLocked, 'teleprompter')
      if (mainWindow.isVisible()) {
        if (updated.isLocked) {
          mainWindow.showInactive()
        } else {
          mainWindow.show()
        }
      }
    }

    applyPrivacyShield(updated.privacyShield)
  }

  syncRendererState({
    appMode: updated.appMode,
    isLocked: updated.isLocked,
    opacity: updated.opacity,
  })
  rebuildTrayMenu()
}

function toggleWindowVisibility() {
  if (!mainWindow || mainWindow.isDestroyed()) return

  if (mainWindow.isVisible()) {
    mainWindow.hide()
  } else {
    const { appMode, isLocked, privacyShield } = getStoredSettings()
    if (appMode === 'teleprompter' && isLocked) {
      mainWindow.showInactive()
    } else {
      mainWindow.show()
      mainWindow.focus()
    }
    if (appMode === 'teleprompter') {
      mainWindow.setAlwaysOnTop(true, 'screen-saver')
    }
    applyPrivacyShield(privacyShield)
  }
  rebuildTrayMenu()
}

function resetPositionToTopCenter() {
  if (!mainWindow || mainWindow.isDestroyed()) return
  const settings = getStoredSettings()
  const width = settings.teleprompterBounds?.width || DEFAULT_TELEPROMPTER_WIDTH
  const height = settings.teleprompterBounds?.height || DEFAULT_TELEPROMPTER_HEIGHT
  const { x, y } = getTopCenterPosition(width)
  const bounds = { x, y, width, height }
  updateStoredSettings({ teleprompterBounds: bounds })

  if (settings.appMode === 'teleprompter') {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize()
    }
    mainWindow.setBounds(bounds)
  }
}

function rebuildTrayMenu() {
  if (!tray) return

  const settings = getStoredSettings()
  const isVisible = mainWindow ? mainWindow.isVisible() : false

  const menu = Menu.buildFromTemplate([
    {
      label: isVisible ? 'Sembunyikan Jendela' : 'Tampilkan Jendela',
      accelerator: 'CommandOrControl+Shift+H',
      click: () => toggleWindowVisibility(),
    },
    {
      label:
        settings.appMode === 'psychotest'
          ? 'Beralih ke Mode Teleprompter'
          : 'Beralih ke Mode Psychotest',
      accelerator: 'CommandOrControl+Shift+M',
      click: () =>
        applyAppMode(
          getStoredSettings().appMode === 'psychotest'
            ? 'teleprompter'
            : 'psychotest',
        ),
    },
    {
      label: 'Click-Through Lock (Mode Aktif)',
      type: 'checkbox',
      checked: settings.isLocked,
      accelerator: 'CommandOrControl+Shift+L',
      click: () => {
        const current = getStoredSettings()
        setLockedState(!current.isLocked)
      },
    },
    {
      label: 'Privacy Shield (Hide from Capture)',
      type: 'checkbox',
      checked: settings.privacyShield,
      click: () => setPrivacyShieldState(!getStoredSettings().privacyShield),
    },
    {
      label: 'Push-to-Listen AI Q&A',
      accelerator: 'CommandOrControl+Shift+A',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return
        if (getStoredSettings().appMode !== 'teleprompter') {
          applyAppMode('teleprompter')
        }
        if (!mainWindow.isVisible()) {
          toggleWindowVisibility()
        }
        mainWindow.webContents.send('clearcue:shortcut-action', 'toggle-listen')
      },
    },
    { type: 'separator' },
    {
      label: 'Reset Posisi Teleprompter (Top-Center)',
      click: () => resetPositionToTopCenter(),
    },
    { type: 'separator' },
    {
      label: 'Keluar Aplikasi',
      click: () => {
        isQuitting = true
        app.quit()
      },
    },
  ])

  tray.setContextMenu(menu)
}

function createTray() {
  if (tray) return
  tray = new Tray(createTrayIcon())
  tray.setToolTip('AI Psychotest & ClearCue Teleprompter')
  tray.on('click', () => {
    toggleWindowVisibility()
  })
  rebuildTrayMenu()
}

function scheduleBoundsSave() {
  if (boundsSaveTimer) {
    clearTimeout(boundsSaveTimer)
  }
  boundsSaveTimer = setTimeout(() => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    if (mainWindow.isMaximized() || mainWindow.isMinimized()) return

    const bounds = mainWindow.getBounds()
    const { appMode } = getStoredSettings()
    if (appMode === 'teleprompter') {
      updateStoredSettings({ teleprompterBounds: bounds })
    } else {
      updateStoredSettings({ psychotestBounds: bounds })
    }
  }, 250)
}

function pushProviderSettingsToBackend({ provider, apiKey, model }) {
  if (!activeSidecarPort) return Promise.resolve()

  const payload = {}
  if (typeof provider === 'string' && provider.trim()) {
    payload.provider = normalizeProviderId(provider, 'gemini')
  }
  if (typeof apiKey === 'string') {
    payload.api_key = apiKey
  }
  if (typeof model === 'string' && model.trim()) {
    payload.model = model.trim()
  }
  if (Object.keys(payload).length === 0) {
    return Promise.resolve()
  }

  return new Promise((resolve) => {
    const body = JSON.stringify(payload)
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: activeSidecarPort,
        path: '/api/settings',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
        timeout: 3000,
      },
      (res) => {
        res.resume()
        resolve()
      },
    )
    req.on('error', () => resolve())
    req.on('timeout', () => {
      req.destroy()
      resolve()
    })
    req.write(body)
    req.end()
  })
}

async function syncProvidersOnStartup() {
  const settings = getStoredSettings()
  const envCfg = readEnvConfig(activeSidecarEnvFile)
  const activeProvider = normalizeProviderId(
    envCfg.provider || settings.ai.llmProvider,
    'gemini',
  )

  const mergedProviderModels = {
    ...(settings.ai.providerModels || {}),
  }

  for (const id of PROVIDER_IDS) {
    if (envCfg.models[id]) {
      mergedProviderModels[id] = envCfg.models[id]
    }

    const safeKey = getDecryptedApiKey(id)
    const envKey = envCfg.apiKeys[id]

    if (!safeKey && envKey) {
      try {
        saveEncryptedApiKey(id, envKey)
      } catch {
        // Ignore if OS encryption is unavailable
      }
    } else if (safeKey && !envKey && id !== activeProvider) {
      await pushProviderSettingsToBackend({
        provider: id,
        apiKey: safeKey,
        model: mergedProviderModels[id],
      })
    }
  }

  const activeSafeKey = getDecryptedApiKey(activeProvider)
  const activeEnvKey = envCfg.apiKeys[activeProvider]
  if ((activeSafeKey && !activeEnvKey) || envCfg.provider !== activeProvider) {
    await pushProviderSettingsToBackend({
      provider: activeProvider,
      ...(activeSafeKey && !activeEnvKey ? { apiKey: activeSafeKey } : {}),
      model:
        mergedProviderModels[activeProvider] ||
        (activeProvider === 'gemini' ? DEFAULT_GEMINI_MODEL : undefined),
    })
  }

  const updated = updateStoredSettings({
    ai: {
      llmProvider: activeProvider,
      llmModel: mergedProviderModels[activeProvider],
      providerModels: mergedProviderModels,
    },
  })
  syncRendererState({ ai: updated.ai })
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 8000
      server.close(() => resolve(port))
    })
  })
}

function waitForHealth(port, timeoutMs = 30_000) {
  const startedAt = Date.now()

  return new Promise((resolve, reject) => {
    const attempt = () => {
      if (sidecarProcess && sidecarProcess.exitCode !== null) {
        reject(
          new Error(
            `Backend sidecar berhenti lebih awal (exit code ${sidecarProcess.exitCode}).`,
          ),
        )
        return
      }

      const request = http.get(
        `http://127.0.0.1:${port}/api/health`,
        (response) => {
          response.resume()
          if (response.statusCode === 200) {
            resolve()
            return
          }
          retry()
        },
      )

      request.on('error', retry)
      request.setTimeout(1500, () => {
        request.destroy()
        retry()
      })
    }

    const retry = () => {
      if (Date.now() - startedAt > timeoutMs) {
        reject(new Error('Backend sidecar tidak merespons tepat waktu.'))
        return
      }
      setTimeout(attempt, 350)
    }

    attempt()
  })
}

function resolveDefaultEnvFile() {
  if (app.isPackaged) {
    return path.join(app.getPath('userData'), '.env')
  }
  const repoRoot = path.resolve(__dirname, '..', '..')
  return path.join(repoRoot, 'backend', '.env')
}

function resolveSidecarLaunch(port) {
  const host = '127.0.0.1'

  if (app.isPackaged) {
    const backendDir = path.join(process.resourcesPath, 'backend')
    const exeName =
      process.platform === 'win32'
        ? 'psychotest-backend.exe'
        : 'psychotest-backend'
    const executable = path.join(backendDir, exeName)
    const staticDir = path.join(process.resourcesPath, 'frontend')
    const envFile = path.join(app.getPath('userData'), '.env')

    return {
      command: executable,
      args: [
        '--host',
        host,
        '--port',
        String(port),
        '--static-dir',
        staticDir,
        '--env-file',
        envFile,
      ],
      cwd: backendDir,
      envFile,
    }
  }

  const repoRoot = path.resolve(__dirname, '..', '..')
  const backendDir = path.join(repoRoot, 'backend')
  const staticDir = path.join(repoRoot, 'frontend', 'dist')
  const envFile = path.join(backendDir, '.env')
  const venvPython =
    process.platform === 'win32'
      ? path.join(backendDir, '.venv', 'Scripts', 'python.exe')
      : path.join(backendDir, '.venv', 'bin', 'python')
  const command = fs.existsSync(venvPython) ? venvPython : 'python'
  const sidecarScript = path.join(backendDir, 'sidecar.py')

  const args = [
    sidecarScript,
    '--host',
    host,
    '--port',
    String(port),
    '--env-file',
    envFile,
  ]
  if (
    !process.env.ELECTRON_DEV_URL &&
    fs.existsSync(path.join(staticDir, 'index.html'))
  ) {
    args.push('--static-dir', staticDir)
  }

  return {
    command,
    args,
    cwd: backendDir,
    envFile,
  }
}

function startSidecar(port) {
  const { command, args, cwd, envFile } = resolveSidecarLaunch(port)
  activeSidecarEnvFile = envFile

  const child = spawn(command, args, {
    cwd,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  child.stdout?.on('data', (chunk) => {
    process.stdout.write(`[sidecar] ${chunk}`)
  })
  child.stderr?.on('data', (chunk) => {
    process.stderr.write(`[sidecar] ${chunk}`)
  })
  child.on('exit', (code) => {
    if (!isQuitting) {
      console.error(`[sidecar] exited unexpectedly with code ${code}`)
    }
  })

  sidecarProcess = child
}

function stopSidecar() {
  if (!sidecarProcess || sidecarProcess.killed) {
    sidecarProcess = null
    return
  }

  const pid = sidecarProcess.pid
  sidecarProcess = null

  if (!pid) return

  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore',
    })
  } else {
    try {
      process.kill(pid, 'SIGTERM')
    } catch {
      // Process already exited.
    }
  }
}

function createWindow(startUrl) {
  nativeTheme.themeSource = 'dark'
  const settings = getStoredSettings()
  const isTeleprompter = settings.appMode === 'teleprompter'
  const initialBounds = getSafeModeBounds(settings.appMode, settings)

  mainWindow = new BrowserWindow({
    width: initialBounds.width,
    height: initialBounds.height,
    x: initialBounds.x,
    y: initialBounds.y,
    minWidth: isTeleprompter ? 360 : 760,
    minHeight: isTeleprompter ? 130 : 580,
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    alwaysOnTop: isTeleprompter,
    skipTaskbar: isTeleprompter,
    resizable: true,
    title: 'AI Psychotest & ClearCue',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  if (isTeleprompter) {
    mainWindow.setAlwaysOnTop(true, 'screen-saver')
    mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    mainWindow.setOpacity(clamp(settings.opacity, 0.25, 1))
    applyInteractionMode(settings.isLocked, 'teleprompter')
  } else {
    mainWindow.setOpacity(clamp(settings.opacity, 0.25, 1))
    applyInteractionMode(settings.isLocked, 'psychotest')
  }

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      const parsed = new URL(targetUrl)
      if (
        (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') &&
        (parsed.protocol === 'http:' || parsed.protocol === 'https:')
      ) {
        return
      }
    } catch {
      // Block malformed URLs
    }
    event.preventDefault()
  })

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    const latest = getStoredSettings()
    if (latest.appMode === 'teleprompter' && latest.isLocked) {
      mainWindow.showInactive()
    } else {
      mainWindow.show()
      mainWindow.focus()
    }
    if (latest.appMode === 'teleprompter') {
      mainWindow.setAlwaysOnTop(true, 'screen-saver')
    }
    applyPrivacyShield(latest.privacyShield)
    rebuildTrayMenu()
  })

  mainWindow.on('move', scheduleBoundsSave)
  mainWindow.on('resize', scheduleBoundsSave)

  mainWindow.on('close', (event) => {
    const latest = getStoredSettings()
    if (!isQuitting && latest.appMode === 'teleprompter') {
      event.preventDefault()
      mainWindow?.hide()
      rebuildTrayMenu()
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  void mainWindow.loadURL(startUrl)
}

function registerIpcHandlers() {
  ipcMain.handle('desktop:get-sources', async () => {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 320, height: 180 },
      fetchWindowIcons: false,
    })

    return sources
      .filter((source) => source.name && source.name.trim().length > 0)
      .map((source) => ({
        id: source.id,
        name: source.name,
        kind: source.id.startsWith('screen:') ? 'screen' : 'window',
        thumbnailDataUrl: source.thumbnail.toDataURL(),
      }))
  })

  ipcMain.handle('desktop:select-source', (_event, sourceId) => {
    pendingDisplayRequest =
      typeof sourceId === 'string' && sourceId
        ? { kind: 'screen', sourceId }
        : null
  })

  ipcMain.handle('desktop:clear-source', () => {
    pendingDisplayRequest = null
  })

  ipcMain.handle('desktop:window-minimize', () => {
    mainWindow?.minimize()
  })

  ipcMain.handle('desktop:window-toggle-maximize', () => {
    if (!mainWindow) return
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize()
    } else {
      mainWindow.maximize()
    }
  })

  ipcMain.handle('desktop:window-close', () => {
    isQuitting = true
    app.quit()
  })

  ipcMain.handle('clearcue:set-app-mode', (_event, mode) => {
    if (mode === 'psychotest' || mode === 'teleprompter') {
      applyAppMode(mode)
    }
  })

  ipcMain.handle('clearcue:prepare-system-audio', () => {
    pendingDisplayRequest = { kind: 'audio-loopback' }
  })

  ipcMain.handle('clearcue:toggle-click-through', (_event, locked) => {
    if (typeof locked !== 'boolean') return
    setLockedState(locked)
  })

  ipcMain.handle('clearcue:unlock-hover', (_event, hovering) => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    const current = getStoredSettings()
    if (current.appMode !== 'teleprompter' || !current.isLocked) return
    if (hovering === true) {
      mainWindow.setIgnoreMouseEvents(false)
    } else {
      mainWindow.setIgnoreMouseEvents(true, { forward: true })
    }
  })

  ipcMain.handle('clearcue:toggle-content-protection', (_event, enabled) => {
    if (typeof enabled !== 'boolean') return
    setPrivacyShieldState(enabled)
  })

  ipcMain.handle('clearcue:set-opacity', (_event, value) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return
    const clamped = clamp(value, 0.25, 1)
    const updated = updateStoredSettings({ opacity: clamped })
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setOpacity(clamped)
      applyPrivacyShield(updated.privacyShield)
    }
  })

  ipcMain.handle('clearcue:get-settings', () => {
    return getStoredSettings()
  })

  ipcMain.handle('clearcue:save-settings', async (_event, partial) => {
    if (!partial || typeof partial !== 'object') return
    const prev = getStoredSettings()
    const updated = updateStoredSettings(partial)

    if (partial.appMode !== undefined && partial.appMode !== prev.appMode) {
      applyAppMode(updated.appMode)
    } else {
      if (partial.isLocked !== undefined) {
        applyInteractionMode(updated.isLocked, updated.appMode)
      }
      if (partial.privacyShield !== undefined) {
        applyPrivacyShield(updated.privacyShield)
      }
      if (
        partial.opacity !== undefined &&
        mainWindow &&
        !mainWindow.isDestroyed()
      ) {
        mainWindow.setOpacity(updated.opacity)
      }
      rebuildTrayMenu()
    }

    if (partial.ai && typeof partial.ai === 'object') {
      const providerChanged = updated.ai.llmProvider !== prev.ai.llmProvider
      const modelChanged = updated.ai.llmModel !== prev.ai.llmModel
      if (providerChanged || modelChanged) {
        await pushProviderSettingsToBackend({
          provider: updated.ai.llmProvider,
          model: updated.ai.llmModel,
        })
      }
    }
  })

  ipcMain.handle('clearcue:reset-position', () => {
    resetPositionToTopCenter()
  })

  ipcMain.handle('clearcue:ai-status', () => {
    return getAiStatus()
  })

  ipcMain.handle('clearcue:save-api-keys', async (_event, keys) => {
    if (keys && typeof keys === 'object') {
      const current = getStoredSettings()
      const keyUpdates = {}

      const fieldToProvider = {
        geminiApiKey: 'gemini',
        groqApiKey: 'groq',
        openaiApiKey: 'openai',
        openrouterApiKey: 'openrouter',
        anthropicApiKey: 'anthropic',
      }

      for (const [field, providerId] of Object.entries(fieldToProvider)) {
        if (typeof keys[field] === 'string') {
          keyUpdates[providerId] = keys[field].trim()
        }
      }

      if (typeof keys.provider === 'string' && typeof keys.apiKey === 'string') {
        const normalized = normalizeProviderId(keys.provider, '')
        if (normalized) {
          keyUpdates[normalized] = keys.apiKey.trim()
        }
      }

      for (const [providerId, val] of Object.entries(keyUpdates)) {
        saveEncryptedApiKey(providerId, val)
      }

      const targetActiveProvider =
        keys.activateProvider !== false && typeof keys.provider === 'string'
          ? normalizeProviderId(keys.provider, current.ai.llmProvider)
          : current.ai.llmProvider

      let nextSettings = current
      if (
        targetActiveProvider !== current.ai.llmProvider ||
        (typeof keys.model === 'string' && keys.model.trim())
      ) {
        const trimmedModel =
          typeof keys.model === 'string' && keys.model.trim()
            ? keys.model.trim()
            : current.ai.providerModels?.[targetActiveProvider]
        nextSettings = updateStoredSettings({
          ai: {
            llmProvider: targetActiveProvider,
            ...(trimmedModel
              ? {
                  llmModel: trimmedModel,
                  providerModels: { [targetActiveProvider]: trimmedModel },
                }
              : {}),
          },
        })
      }

      for (const [providerId, val] of Object.entries(keyUpdates)) {
        if (providerId !== targetActiveProvider) {
          await pushProviderSettingsToBackend({
            provider: providerId,
            apiKey: val,
            model: nextSettings.ai.providerModels?.[providerId],
          })
        }
      }

      if (
        Object.prototype.hasOwnProperty.call(keyUpdates, targetActiveProvider) ||
        Object.keys(keyUpdates).length > 0 ||
        targetActiveProvider !== current.ai.llmProvider ||
        (typeof keys.model === 'string' && keys.model.trim())
      ) {
        await pushProviderSettingsToBackend({
          provider: targetActiveProvider,
          ...(Object.prototype.hasOwnProperty.call(
            keyUpdates,
            targetActiveProvider,
          )
            ? { apiKey: keyUpdates[targetActiveProvider] }
            : {}),
          model:
            nextSettings.ai.providerModels?.[targetActiveProvider] ||
            nextSettings.ai.llmModel,
        })
      }
    }
    return getAiStatus()
  })

  const emitAiEvent = (payload) => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.webContents.send('clearcue:ai-stream', payload)
  }

  ipcMain.handle(
    'clearcue:process-question-audio',
    (_event, audioBuffer, mimeType, mode) => {
      if (!audioBuffer || typeof mimeType !== 'string') return
      const bytes =
        audioBuffer instanceof ArrayBuffer
          ? Buffer.from(audioBuffer)
          : ArrayBuffer.isView(audioBuffer)
            ? Buffer.from(
                audioBuffer.buffer,
                audioBuffer.byteOffset,
                audioBuffer.byteLength,
              )
            : null
      if (!bytes) return

      const resolvedMode =
        mode === 'summarize' || mode === 'answer' ? mode : undefined

      void processQuestionAudio(bytes, mimeType, resolvedMode, emitAiEvent)
    },
  )

  ipcMain.handle(
    'clearcue:process-transcript-text',
    (_event, transcriptText, mode) => {
      if (typeof transcriptText !== 'string') return
      const resolvedMode = mode === 'summarize' ? 'summarize' : 'answer'
      void processTranscriptText(transcriptText, resolvedMode, emitAiEvent)
    },
  )

  ipcMain.handle('clearcue:cancel-ai-stream', () => {
    cancelActiveAiRequest()
  })
}

function configureMediaPermissions() {
  const allowedPermissions = new Set([
    'media',
    'display-capture',
    'audioCapture',
  ])

  session.defaultSession.setPermissionRequestHandler(
    (_webContents, permission, callback) => {
      callback(allowedPermissions.has(permission))
    },
  )

  session.defaultSession.setDisplayMediaRequestHandler(
    async (request, callback) => {
      const pending = pendingDisplayRequest
      pendingDisplayRequest = null

      try {
        if (pending && pending.kind === 'screen') {
          const sources = await desktopCapturer.getSources({
            types: ['screen', 'window'],
            thumbnailSize: { width: 1, height: 1 },
          })
          const chosen = sources.find(
            (source) => source.id === pending.sourceId,
          )
          if (!chosen) {
            callback({})
            return
          }
          callback({ video: chosen })
          return
        }

        if (
          (pending && pending.kind === 'audio-loopback') ||
          request.audioRequested
        ) {
          const sources = await desktopCapturer.getSources({
            types: ['screen'],
            thumbnailSize: { width: 1, height: 1 },
          })
          const primary = sources[0]
          if (!primary) {
            callback({})
            return
          }
          callback({
            video: primary,
            audio: process.platform === 'win32' ? 'loopback' : undefined,
          })
          return
        }

        callback({})
      } catch (error) {
        console.error('Failed to resolve desktop capture source:', error)
        callback({})
      }
    },
    { useSystemPicker: false },
  )
}

function configureProductionCsp() {
  if (process.env.ELECTRON_DEV_URL) return

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' http://127.0.0.1:* http://localhost:*;",
        ],
      },
    })
  })
}

const gotSingleInstanceLock = app.requestSingleInstanceLock()
if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    if (!mainWindow.isVisible()) {
      toggleWindowVisibility()
    }
    if (getStoredSettings().appMode === 'psychotest') {
      mainWindow.focus()
    }
  })

  app
    .whenReady()
    .then(async () => {
      configureProductionCsp()
      configureMediaPermissions()
      registerIpcHandlers()
      createTray()

      registerGlobalShortcuts({
        onToggleMode: () => {
          const current = getStoredSettings()
          applyAppMode(
            current.appMode === 'psychotest' ? 'teleprompter' : 'psychotest',
          )
        },
        onToggleVisibility: toggleWindowVisibility,
        onToggleLock: () => {
          const current = getStoredSettings()
          setLockedState(!current.isLocked)
        },
        onAction: (action) => {
          if (!mainWindow || mainWindow.isDestroyed()) return
          if (action === 'toggle-listen') {
            if (getStoredSettings().appMode !== 'teleprompter') {
              applyAppMode('teleprompter')
            }
            if (!mainWindow.isVisible()) {
              toggleWindowVisibility()
            }
          }
          mainWindow.webContents.send('clearcue:shortcut-action', action)
        },
      })

      try {
        const devUrl = process.env.ELECTRON_DEV_URL
        if (devUrl) {
          activeSidecarPort = 8000
          activeSidecarEnvFile = resolveDefaultEnvFile()
          await syncProvidersOnStartup()
          createWindow(devUrl)
          return
        }

        const port = await findFreePort()
        activeSidecarPort = port
        startSidecar(port)
        await waitForHealth(port)
        await syncProvidersOnStartup()
        createWindow(`http://127.0.0.1:${port}/`)
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Gagal memulai backend lokal AI Psychotest.'
        dialog.showErrorBox('AI Psychotest & ClearCue', message)
        stopSidecar()
        app.quit()
      }
    })
    .catch((err) => {
      console.error('[Desktop] Startup failed:', err)
    })

  app.on('before-quit', () => {
    isQuitting = true
    stopSidecar()
  })

  app.on('will-quit', () => {
    cancelActiveAiRequest()
    unregisterAllShortcuts()
    stopSidecar()
  })

  app.on('window-all-closed', () => {
    isQuitting = true
    stopSidecar()
    app.quit()
  })
}
