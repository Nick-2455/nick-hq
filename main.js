const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron')
const { exec } = require('child_process')
const path = require('path')
const fs = require('fs')
const os = require('os')
const https = require('https')
const pty = require('node-pty')

// HTTPS agent that trusts Obsidian's self-signed cert on localhost
const obsidianAgent = new https.Agent({ rejectUnauthorized: false })

// Load .env
const envPath = path.join(__dirname, '.env')
if (fs.existsSync(envPath)) {
  fs.readFileSync(envPath, 'utf8').split('\n').forEach(line => {
    const m = line.match(/^([A-Z_]+)=(.+)$/)
    if (m) process.env[m[1]] = m[2].trim()
  })
}

const CONFIG_DIR       = path.join(os.homedir(), '.nick-hq')
const RECENTS_FILE     = path.join(CONFIG_DIR, 'recents.json')
const CONFIG_FILE      = path.join(CONFIG_DIR, 'config.json')
const LAYOUT_FILE      = path.join(CONFIG_DIR, 'layout.json')
const WORKSPACES_FILE  = path.join(CONFIG_DIR, 'workspaces.json')

if (!fs.existsSync(CONFIG_DIR)) fs.mkdirSync(CONFIG_DIR)

const DEFAULT_WORKSPACES = [
  {
    id: 'dev',
    name: 'DEV',
    icon: '⌨',
    accent: '#4da6ff',
    panels: {
      left:  [{ id: 'claude', visible: true }, { id: 'projects', visible: true }],
      right: [{ id: 'codeviewer', visible: true }, { id: 'obsidian', visible: true }]
    },
    leftWidthPct: 35
  },
  {
    id: 'clase',
    name: 'CLASE',
    icon: '✎',
    accent: '#50fa7b',
    panels: {
      left:  [{ id: 'projects', visible: false }, { id: 'claude', visible: false }],
      right: [{ id: 'obsidian', visible: true }, { id: 'codeviewer', visible: false }]
    },
    leftWidthPct: 35
  },
  {
    id: 'focus',
    name: 'FOCUS',
    icon: '◎',
    accent: '#ffb86c',
    panels: {
      left:  [{ id: 'claude', visible: true }, { id: 'projects', visible: false }],
      right: [{ id: 'codeviewer', visible: false }, { id: 'obsidian', visible: false }]
    },
    leftWidthPct: 100
  }
]

let mainWindow = null
let clockInterval = null
const ptyProcesses = {}

// ─── Window ────────────────────────────────────────────────

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200, height: 750,
    minWidth: 800, minHeight: 500,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 13 },
    transparent: true,
    vibrancy: 'under-window',
    visualEffectState: 'active',
    backgroundColor: '#00000000',
    resizable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  mainWindow.loadFile('renderer/index.html')
}

const VIBRANCY_LEVELS = [null, 'under-window', 'hud']

app.whenReady().then(() => {
  createWindow()
  clockInterval = setInterval(() => {
    try {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('clock:tick', new Date().toISOString())
      }
    } catch (e) {}
  }, 1000)
})

app.on('window-all-closed', () => {
  if (clockInterval) { clearInterval(clockInterval); clockInterval = null }
  Object.values(ptyProcesses).forEach(p => { try { p.kill() } catch (e) {} })
  mainWindow = null
  if (process.platform !== 'darwin') app.quit()
})

// ─── Config ────────────────────────────────────────────────

function readConfig() {
  try {
    if (!fs.existsSync(CONFIG_FILE)) return getDefaultConfig()
    return { ...getDefaultConfig(), ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) }
  } catch (e) { return getDefaultConfig() }
}

function getDefaultConfig() {
  return {
    projectsFolder: path.join(os.homedir(), 'Documents/Proyectos'),
    extraProjects: [],
    obsidianVault: '',
    projectOverrides: {}
  }
}

ipcMain.handle('config:get', () => readConfig())
ipcMain.handle('config:set', (_, data) => {
  const current = readConfig()
  fs.writeFileSync(CONFIG_FILE, JSON.stringify({ ...current, ...data }, null, 2))
  return true
})

// ─── Workspaces ────────────────────────────────────────────

function readWorkspaces() {
  try {
    if (!fs.existsSync(WORKSPACES_FILE)) return { active: 'dev', list: DEFAULT_WORKSPACES }
    const data = JSON.parse(fs.readFileSync(WORKSPACES_FILE, 'utf8'))
    // Merge: ensure default workspaces exist
    const ids = data.list.map(w => w.id)
    for (const dw of DEFAULT_WORKSPACES) {
      if (!ids.includes(dw.id)) data.list.unshift(dw)
    }
    return data
  } catch { return { active: 'dev', list: DEFAULT_WORKSPACES } }
}

ipcMain.handle('workspaces:get', () => readWorkspaces())
ipcMain.handle('workspaces:save', (_, data) => {
  fs.writeFileSync(WORKSPACES_FILE, JSON.stringify(data, null, 2))
  return true
})

// ─── Layout ────────────────────────────────────────────────

ipcMain.handle('layout:save', (_, layout) => {
  fs.writeFileSync(LAYOUT_FILE, JSON.stringify(layout, null, 2))
  return true
})
ipcMain.handle('layout:load', () => {
  try {
    if (!fs.existsSync(LAYOUT_FILE)) return null
    return JSON.parse(fs.readFileSync(LAYOUT_FILE, 'utf8'))
  } catch { return null }
})

// ─── PTY Terminal ──────────────────────────────────────────

ipcMain.handle('pty:create', (event, { id, cwd, cols, rows }) => {
  if (ptyProcesses[id]) { try { ptyProcesses[id].kill() } catch (e) {} }
  const shell = process.env.SHELL || '/bin/zsh'
  const resolvedCwd = (cwd || os.homedir()).replace('~', os.homedir())

  const ptyProcess = pty.spawn(shell, [], {
    name: 'xterm-256color', cols: cols || 80, rows: rows || 24,
    cwd: resolvedCwd,
    env: { ...process.env, TERM: 'xterm-256color' }
  })
  ptyProcesses[id] = ptyProcess

  ptyProcess.onData(data => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(`pty:data:${id}`, data)
  })
  ptyProcess.onExit(() => {
    delete ptyProcesses[id]
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(`pty:exit:${id}`)
  })
  return true
})

ipcMain.on('pty:write',  (_, { id, data }) => { if (ptyProcesses[id]) ptyProcesses[id].write(data) })
ipcMain.on('pty:resize', (_, { id, cols, rows }) => { if (ptyProcesses[id]) ptyProcesses[id].resize(cols, rows) })
ipcMain.handle('pty:kill', (_, { id }) => { if (ptyProcesses[id]) { try { ptyProcesses[id].kill() } catch (e) {} ; delete ptyProcesses[id] } })
ipcMain.handle('pty:cd', (_, { id, dir }) => {
  if (ptyProcesses[id]) ptyProcesses[id].write(`cd "${dir.replace('~', os.homedir())}"\r`)
})

// ─── File System ───────────────────────────────────────────

const IGNORE = new Set(['node_modules', '.git', '__pycache__', '.env', 'venv', '.DS_Store', 'dist', 'build', '.next'])

function readDirTree(dirPath, depth = 0, maxDepth = 2) {
  if (depth >= maxDepth) return []
  let entries = []
  try {
    const items = fs.readdirSync(dirPath, { withFileTypes: true })
    for (const item of items) {
      if (IGNORE.has(item.name)) continue
      const fullPath = path.join(dirPath, item.name)
      if (item.isDirectory()) {
        entries.push({ name: item.name, type: 'dir', path: fullPath, children: readDirTree(fullPath, depth + 1, maxDepth) })
      } else {
        entries.push({ name: item.name, type: 'file', path: fullPath })
      }
    }
  } catch (e) {}
  return entries
}

ipcMain.handle('fs:readDir', (_, p) => readDirTree(p.replace('~', os.homedir())))
ipcMain.handle('fs:readFile', (_, p) => {
  try { const c = fs.readFileSync(p, 'utf8'); return { content: c, lines: c.split('\n').length } }
  catch (e) { return { content: `Error: ${e.message}`, lines: 0 } }
})

// ─── Recents ───────────────────────────────────────────────

ipcMain.handle('recents:get', () => {
  try { if (!fs.existsSync(RECENTS_FILE)) return []; return JSON.parse(fs.readFileSync(RECENTS_FILE, 'utf8')) }
  catch (e) { return [] }
})
ipcMain.handle('recents:add', (_, p) => {
  try {
    let r = fs.existsSync(RECENTS_FILE) ? JSON.parse(fs.readFileSync(RECENTS_FILE, 'utf8')) : []
    r = [p, ...r.filter(x => x !== p)].slice(0, 5)
    fs.writeFileSync(RECENTS_FILE, JSON.stringify(r, null, 2))
    return r
  } catch (e) { return [] }
})

// ─── Projects ──────────────────────────────────────────────

function detectStack(projPath) {
  const has = f => fs.existsSync(path.join(projPath, f))
  if (has('package.json')) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(projPath, 'package.json'), 'utf8'))
      const d = { ...pkg.dependencies, ...pkg.devDependencies }
      if (d.next)     return 'Next.js'
      if (d.react)    return 'React'
      if (d.vue)      return 'Vue'
      if (d.electron) return 'Electron'
      if (d.express || d.fastify) return 'Express'
      return 'Node'
    } catch { return 'Node' }
  }
  if (has('requirements.txt') || has('pyproject.toml') || has('setup.py')) return 'Python'
  if (has('Cargo.toml')) return 'Rust'
  if (has('go.mod'))     return 'Go'
  if (has('pom.xml') || has('build.gradle')) return 'Java'
  try { if (fs.readdirSync(projPath).some(f => f.endsWith('.swift'))) return 'Swift' } catch {}
  return 'Other'
}

ipcMain.handle('projects:scan', async (_, folderPath) => {
  const resolved = (folderPath || '').replace('~', os.homedir())
  try {
    const entries = fs.readdirSync(resolved, { withFileTypes: true })
    const projects = []
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue
      const projPath = path.join(resolved, entry.name)
      try {
        const stat = fs.statSync(projPath)
        projects.push({
          name: entry.name,
          path: projPath,
          stack: detectStack(projPath),
          lastModified: stat.mtime.toISOString(),
        })
      } catch {}
    }
    return projects.sort((a, b) => new Date(b.lastModified) - new Date(a.lastModified))
  } catch (e) { return [] }
})

ipcMain.handle('projects:gitStatus', (_, projPath) => {
  return new Promise(resolve => {
    exec(`cd "${projPath}" && git symbolic-ref --short HEAD 2>/dev/null`, (err, branch) => {
      if (err || !branch.trim()) { resolve({ branch: null, dirty: false, lastCommit: '' }); return }
      exec(`cd "${projPath}" && git status --short 2>/dev/null | wc -l`, (_, count) => {
        exec(`cd "${projPath}" && git log -1 --format="%s" 2>/dev/null`, (_, msg) => {
          resolve({ branch: branch.trim(), dirty: parseInt(count.trim()) > 0, lastCommit: (msg || '').trim().slice(0, 50) })
        })
      })
    })
  })
})

ipcMain.handle('projects:readme', (_, projPath) => {
  for (const name of ['README.md', 'readme.md', 'README.txt', 'README']) {
    const full = path.join(projPath, name)
    if (fs.existsSync(full)) {
      try {
        return fs.readFileSync(full, 'utf8').split('\n')
          .filter(l => l.trim() && !l.startsWith('#') && !l.startsWith('!'))
          .slice(0, 2).join(' ').slice(0, 120)
      } catch {}
    }
  }
  return null
})

// ─── Obsidian proxy (bypasses self-signed cert in renderer) ─

ipcMain.handle('obsidian:fetch', (_, { url, method = 'GET', headers = {}, body = null }) => {
  return new Promise((resolve) => {
    const u = new URL(url)
    const opts = {
      hostname: u.hostname, port: u.port, path: u.pathname + u.search,
      method, headers, agent: obsidianAgent
    }
    const req = https.request(opts, res => {
      let data = ''
      res.on('data', chunk => { data += chunk })
      res.on('end', () => resolve({ status: res.statusCode, body: data }))
    })
    req.on('error', e => resolve({ status: 0, body: '', error: e.message }))
    req.setTimeout(3000, () => { req.destroy(); resolve({ status: 0, body: '', error: 'timeout' }) })
    if (body) req.write(body)
    req.end()
  })
})

// ─── Shell / External ──────────────────────────────────────

ipcMain.handle('dialog:openDir', async () => {
  const r = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] })
  return r.canceled ? null : r.filePaths[0]
})
ipcMain.handle('shell:openPath', (_, p) => shell.openPath(p.replace('~', os.homedir())))
ipcMain.handle('shell:openURL',  (_, url) => shell.openExternal(url))
ipcMain.handle('exec:command', (_, dir, cmd) => {
  const d = dir.replace('~', os.homedir())
  const s = cmd ? `tell app "Terminal" to do script "cd '${d}' && ${cmd}"`
                : `tell app "Terminal" to do script "cd '${d}'"`
  exec(`osascript -e '${s}'`)
  return true
})

ipcMain.handle('pgrep:check', (_, pattern) => new Promise(resolve => {
  exec(`pgrep -f "${pattern}"`, (err, stdout) => resolve(!err && stdout.trim().length > 0))
}))

ipcMain.handle('window:toggleOnTop', () => {
  if (mainWindow) {
    const v = !mainWindow.isAlwaysOnTop()
    mainWindow.setAlwaysOnTop(v)
    return v
  }
  return false
})

ipcMain.handle('window:setVibrancy', (_, level) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setVibrancy(level || null)
  }
})
