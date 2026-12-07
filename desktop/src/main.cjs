const {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  ipcMain,
  nativeTheme,
  session,
} = require('electron')
const { spawn, spawnSync } = require('node:child_process')
const fs = require('node:fs')
const http = require('node:http')
const net = require('node:net')
const path = require('node:path')

let mainWindow = null
let sidecarProcess = null
let pendingDisplaySourceId = null
let isQuitting = false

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
  if (!process.env.ELECTRON_DEV_URL && fs.existsSync(path.join(staticDir, 'index.html'))) {
    args.push('--static-dir', staticDir)
  }

  return {
    command,
    args,
    cwd: backendDir,
  }
}

function startSidecar(port) {
  const { command, args, cwd } = resolveSidecarLaunch(port)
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
    pendingDisplaySourceId = typeof sourceId === 'string' ? sourceId : null
  })

  ipcMain.handle('desktop:clear-source', () => {
    pendingDisplaySourceId = null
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
    mainWindow?.close()
  })
}

function registerDisplayMediaHandler() {
  session.defaultSession.setDisplayMediaRequestHandler(
    async (_request, callback) => {
      const requestedSourceId = pendingDisplaySourceId
      pendingDisplaySourceId = null

      if (!requestedSourceId) {
        callback({})
        return
      }

      try {
        const sources = await desktopCapturer.getSources({
          types: ['screen', 'window'],
          thumbnailSize: { width: 1, height: 1 },
        })
        const chosen = sources.find((source) => source.id === requestedSourceId)
        if (!chosen) {
          callback({})
          return
        }
        callback({ video: chosen })
      } catch (error) {
        console.error('Failed to resolve desktop capture source:', error)
        callback({})
      }
    },
  )
}

function createWindow(startUrl) {
  nativeTheme.themeSource = 'dark'

  mainWindow = new BrowserWindow({
    width: 980,
    height: 760,
    minWidth: 760,
    minHeight: 580,
    show: true,
    frame: false,
    transparent: false,
    title: 'AI Psychotest Assistant',
    backgroundColor: '#00000000',
    backgroundMaterial: 'acrylic',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
    mainWindow?.focus()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  void mainWindow.loadURL(startUrl)
}

app.whenReady().then(async () => {
  registerIpcHandlers()
  registerDisplayMediaHandler()

  try {
    const devUrl = process.env.ELECTRON_DEV_URL
    if (devUrl) {
      createWindow(devUrl)
      return
    }

    const port = await findFreePort()
    startSidecar(port)
    await waitForHealth(port)
    createWindow(`http://127.0.0.1:${port}/`)
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Gagal memulai backend lokal AI Psychotest.'
    dialog.showErrorBox('AI Psychotest Assistant', message)
    stopSidecar()
    app.quit()
  }
})

app.on('before-quit', () => {
  isQuitting = true
  stopSidecar()
})

app.on('window-all-closed', () => {
  isQuitting = true
  stopSidecar()
  app.quit()
})
