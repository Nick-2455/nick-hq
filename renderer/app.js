// ============================================================
// NICK HQ — renderer/app.js
// ============================================================

// === GLOBALS ===
let activeDir = null
let alwaysOnTop = false
let obsidianConnected = false
let scratchpadContent = ''
let obsidianRefreshTimer = null
let obsidianActiveTimer = null
let obsidianVaultFiles = []       // cached vault file list
let obsidianEditMode = false      // true when textarea is open
let config = {}

// Workspace state
let workspacesData = { active: 'dev', list: [] }
let currentWs = null

// Panel layout: order + visibility per column
let panelLayout = {
  leftWidthPct: 35,
  left:  [{ id: 'claude', visible: true }, { id: 'projects', visible: true }],
  right: [{ id: 'codeviewer', visible: true }, { id: 'obsidian', visible: true }]
}

// ─── CLOCK ────────────────────────────────────────────────

function initClock() {
  window.hq.onClockTick(iso => {
    const d = new Date(iso)
    const pad = n => String(n).padStart(2, '0')
    document.getElementById('clock').textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    const days   = ['SUN','MON','TUE','WED','THU','FRI','SAT']
    const months = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC']
    document.getElementById('date-display').textContent =
      `${days[d.getDay()]} ${pad(d.getDate())} ${months[d.getMonth()]} ${d.getFullYear()}`
  })
}

// ─── PANEL SYSTEM ─────────────────────────────────────────

const PANEL_DEFS = {
  claude:      { title: 'CLAUDE CODE', col: 'left' },
  projects:    { title: 'PROJECTS',    col: 'left' },
  codeviewer:  { title: 'CODE VIEWER', col: 'right' },
  obsidian:    { title: 'OBSIDIAN',    col: 'right' },
}

function clonePanel(id) {
  const tpl = document.getElementById(`tpl-${id}`)
  if (!tpl) return null
  return tpl.content.cloneNode(true).firstElementChild
}

function renderColumns() {
  const leftEl  = document.getElementById('col-left')
  const rightEl = document.getElementById('col-right')
  leftEl.innerHTML = ''
  rightEl.innerHTML = ''

  for (const item of panelLayout.left) {
    const el = clonePanel(item.id)
    if (!el) continue
    if (!item.visible) el.classList.add('hidden')
    leftEl.appendChild(el)
    initPanelBehavior(el, item.id)
  }
  for (const item of panelLayout.right) {
    const el = clonePanel(item.id)
    if (!el) continue
    if (!item.visible) el.classList.add('hidden')
    rightEl.appendChild(el)
    initPanelBehavior(el, item.id)
  }

  // Apply saved flex sizes
  applyPanelSizes()
  // Setup resize handles
  setupPanelResizeHandles(leftEl)
  setupPanelResizeHandles(rightEl)
  // Apply column width
  document.getElementById('col-left').style.flex = `0 0 ${panelLayout.leftWidthPct}%`
}

function initPanelBehavior(el, id) {
  // Panel-specific initialization after DOM insertion
  switch (id) {
    case 'claude':     initClaudePanel(el); break
    case 'projects':   initProjectsPanel(el); break
    case 'codeviewer': initCodeViewerPanel(el); break
    case 'obsidian':   initObsidianPanel(el); break
  }
}

function applyPanelSizes() {
  if (!panelLayout.sizes) return
  for (const [id, px] of Object.entries(panelLayout.sizes)) {
    const el = document.querySelector(`[data-panel-id="${id}"]`)
    if (el && px) {
      el.style.flex = `0 0 ${px}px`
      el.style.minHeight = '80px'
    }
  }
}

function saveLayout() {
  // Capture current panel sizes
  const sizes = {}
  document.querySelectorAll('.panel').forEach(el => {
    const id = el.dataset.panelId
    const h  = el.getBoundingClientRect().height
    if (h > 0) sizes[id] = Math.round(h)
  })
  panelLayout.sizes = sizes
  window.hq.saveLayout(panelLayout)
}

// ─── PANEL RESIZE (vertical within column) ──────────────

function setupPanelResizeHandles(colEl) {
  const handles = colEl.querySelectorAll('.panel-resize-handle')
  handles.forEach(handle => {
    const panel = handle.closest('.panel')
    handle.addEventListener('mousedown', e => {
      e.preventDefault()
      const startY  = e.clientY
      const startH  = panel.getBoundingClientRect().height
      const sibling = getNextVisiblePanel(panel)
      const sibStartH = sibling ? sibling.getBoundingClientRect().height : 0

      handle.classList.add('dragging')
      document.body.style.cursor = 'row-resize'

      const onMove = e => {
        const delta = e.clientY - startY
        const newH  = Math.max(80, startH + delta)
        panel.style.flex = `0 0 ${newH}px`
        panel.style.minHeight = '80px'
        if (sibling) {
          const newSibH = Math.max(80, sibStartH - delta)
          sibling.style.flex = `0 0 ${newSibH}px`
          sibling.style.minHeight = '80px'
        }
        // Refit terminal if visible
        if (fitAddon && panel.dataset.panelId === 'claude') fitAddon.fit()
      }
      const onUp = () => {
        handle.classList.remove('dragging')
        document.body.style.cursor = ''
        document.removeEventListener('mousemove', onMove)
        document.removeEventListener('mouseup', onUp)
        saveLayout()
        if (fitAddon) fitAddon.fit()
      }
      document.addEventListener('mousemove', onMove)
      document.addEventListener('mouseup', onUp)
    })
  })
}

function getNextVisiblePanel(panelEl) {
  let next = panelEl.nextElementSibling
  while (next) {
    if (next.classList.contains('panel') && !next.classList.contains('hidden')) return next
    next = next.nextElementSibling
  }
  return null
}

// ─── COLUMN RESIZE (horizontal) ─────────────────────────

function setupColumnResize() {
  const handle  = document.getElementById('col-resize-handle')
  const colLeft = document.getElementById('col-left')
  const ws      = document.getElementById('workspace')

  handle.addEventListener('mousedown', e => {
    e.preventDefault()
    handle.classList.add('dragging')
    document.body.style.cursor = 'col-resize'

    const onMove = e => {
      const wsRect = ws.getBoundingClientRect()
      const pct    = Math.max(15, Math.min(70, (e.clientX - wsRect.left) / wsRect.width * 100))
      colLeft.style.flex = `0 0 ${pct}%`
      panelLayout.leftWidthPct = pct
      if (fitAddon) fitAddon.fit()
    }
    const onUp = () => {
      handle.classList.remove('dragging')
      document.body.style.cursor = ''
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      saveLayout()
      if (fitAddon) fitAddon.fit()
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  })
}

// ─── PANEL MANAGER ────────────────────────────────────────

function openPanelManager() {
  document.getElementById('panel-manager-overlay').classList.remove('hidden')
  document.getElementById('panel-manager').classList.remove('hidden')
  renderPanelManager()
}
function closePanelManager() {
  document.getElementById('panel-manager-overlay').classList.add('hidden')
  document.getElementById('panel-manager').classList.add('hidden')
}

function renderPanelManager() {
  const list = document.getElementById('pm-list')
  const allPanels = [...panelLayout.left, ...panelLayout.right]

  list.innerHTML = allPanels.map(item => {
    const def = PANEL_DEFS[item.id]
    const isOn = item.visible
    return `
      <div class="pm-item" data-panel-id="${item.id}" draggable="true">
        <span class="pm-drag-handle">⠿</span>
        <span class="pm-item-label">${def.title}</span>
        <span class="pm-item-col">${def.col}</span>
        <button class="pm-toggle ${isOn ? 'on' : ''}" data-panel-id="${item.id}" onclick="togglePanel('${item.id}')"></button>
      </div>
    `
  }).join('')

  // Drag-to-reorder within panel manager list
  setupPmDrag(list)
}

function togglePanel(id) {
  const item = findPanelItem(id)
  if (!item) return
  item.visible = !item.visible
  // Update DOM
  const el = document.querySelector(`[data-panel-id="${id}"]`)
  if (el) el.classList.toggle('hidden', !item.visible)
  // Re-render toggle button
  const btn = document.querySelector(`.pm-toggle[data-panel-id="${id}"]`)
  if (btn) btn.classList.toggle('on', item.visible)
  if (fitAddon) fitAddon.fit()
  saveLayout()
}

function findPanelItem(id) {
  return panelLayout.left.find(x => x.id === id) || panelLayout.right.find(x => x.id === id)
}

function setupPmDrag(list) {
  let draggingEl = null

  list.querySelectorAll('.pm-item').forEach(item => {
    item.addEventListener('dragstart', () => { draggingEl = item; setTimeout(() => item.classList.add('dragging'), 0) })
    item.addEventListener('dragend',   () => { draggingEl = null; item.classList.remove('dragging'); applyPmOrder() })
    item.addEventListener('dragover', e => {
      e.preventDefault()
      if (!draggingEl || draggingEl === item) return
      const rect = item.getBoundingClientRect()
      const mid  = rect.top + rect.height / 2
      if (e.clientY < mid) list.insertBefore(draggingEl, item)
      else list.insertBefore(draggingEl, item.nextSibling)
    })
  })
}

function applyPmOrder() {
  const items  = document.querySelectorAll('#pm-list .pm-item')
  const newLeft = [], newRight = []
  items.forEach(el => {
    const id   = el.dataset.panelId
    const item = findPanelItem(id)
    const col  = PANEL_DEFS[id].col
    if (col === 'left') newLeft.push(item)
    else newRight.push(item)
  })
  panelLayout.left  = newLeft
  panelLayout.right = newRight
  // Re-render columns
  const terminalState = captureTerminalState()
  renderColumns()
  restoreTerminalState(terminalState)
  saveLayout()
}

// Preserve xterm instance across re-renders
let term = null, fitAddon = null, ptyReady = false

function captureTerminalState()  { return { term, fitAddon, ptyReady } }
function restoreTerminalState(s) {
  if (s.term) {
    term = s.term; fitAddon = s.fitAddon; ptyReady = s.ptyReady
    const container = document.querySelector('.cc-terminal-container')
    if (container && term) {
      container.innerHTML = ''
      term.open(container)
      setTimeout(() => fitAddon && fitAddon.fit(), 50)
    }
  }
}

// ─── PANEL 1: CLAUDE CODE TERMINAL ───────────────────────

const PTY_ID = 'claude'

async function initClaudePanel(panelEl) {
  const container = panelEl.querySelector('.cc-terminal-container')
  if (!container) return

  // If xterm already created, just mount it
  if (term) {
    container.innerHTML = ''
    term.open(container)
    setTimeout(() => fitAddon && fitAddon.fit(), 50)
    bindClaudePanelButtons(panelEl)
    return
  }

  term = new Terminal({
    fontFamily: '"Share Tech Mono", "Courier New", monospace',
    fontSize: 12, lineHeight: 1.4,
    cursorBlink: true, cursorStyle: 'block',
    theme: {
      // Warp Dark
      background:          '#00000000',
      foreground:          '#e2e4e9',
      cursor:              '#4da6ff',
      cursorAccent:        '#16171d',
      selectionBackground: '#4da6ff33',
      black:               '#16171d',
      red:                 '#ff5555',
      green:               '#50fa7b',
      yellow:              '#ffb86c',
      blue:                '#8be9fd',
      magenta:             '#bd93f9',
      cyan:                '#8be9fd',
      white:               '#f8f8f2',
      brightBlack:         '#44475a',
      brightRed:           '#ff6e6e',
      brightGreen:         '#69ff94',
      brightYellow:        '#ffffa5',
      brightBlue:          '#d6acff',
      brightMagenta:       '#ff92df',
      brightCyan:          '#a4ffff',
      brightWhite:         '#ffffff',
    },
    scrollback: 3000, allowTransparency: true,
  })
  fitAddon = new FitAddon.FitAddon()
  term.loadAddon(fitAddon)
  term.open(container)
  fitAddon.fit()

  const recents = await window.hq.getRecents()
  const startDir = recents && recents.length > 0 ? recents[0] : null
  if (startDir) { activeDir = startDir; loadFileTree(startDir) }

  await window.hq.ptyCreate(PTY_ID, startDir, term.cols, term.rows)
  ptyReady = true

  window.hq.onPtyData(PTY_ID, data => term.write(data))
  window.hq.onPtyExit(PTY_ID, () => {
    term.write('\r\n\x1b[33m[exited — press any key to restart]\x1b[0m\r\n')
    const once = term.onKey(async () => {
      once.dispose()
      await window.hq.ptyCreate(PTY_ID, activeDir, term.cols, term.rows)
    })
  })

  term.onData(data => window.hq.ptyWrite(PTY_ID, data))
  term.onResize(({ cols, rows }) => window.hq.ptyResize(PTY_ID, cols, rows))

  // Resize observer to keep xterm sized correctly
  const ro = new ResizeObserver(() => fitAddon && fitAddon.fit())
  ro.observe(container)

  panelEl.addEventListener('click', () => term.focus())
  term.focus()
  bindClaudePanelButtons(panelEl)
}

function bindClaudePanelButtons(panelEl) {
  if (panelEl.dataset.claudeBound) return
  panelEl.dataset.claudeBound = '1'
  panelEl.querySelector('[data-action="browse"]')?.addEventListener('click', async () => {
    const dir = await window.hq.openDir()
    if (dir) {
      activeDir = dir
      await window.hq.addRecent(dir)
      await window.hq.ptyCd(PTY_ID, dir)
      loadFileTree(dir)
      term.focus()
    }
  })
  panelEl.querySelector('[data-action="launch-claude"]')?.addEventListener('click', () => {
    window.hq.ptyWrite(PTY_ID, 'claude\r')
    term.focus()
  })
}

// ─── PANEL 2: PROJECTS ────────────────────────────────────

let allProjects = [] // scanned + extras

async function initProjectsPanel(panelEl) {
  await loadProjects(panelEl)

  panelEl.querySelector('[data-action="proj-settings"]')?.addEventListener('click', () => openProjectSettings(panelEl))
  panelEl.querySelector('[data-action="proj-dashboard"]')?.addEventListener('click', openDashboard)
}

async function loadProjects(panelEl) {
  const listEl = panelEl.querySelector('.projects-list')
  if (!listEl) return

  // Config bar
  const configBar = document.createElement('div')
  configBar.className = 'projects-config-bar'
  configBar.innerHTML = `
    <span class="config-folder-label" id="proj-folder-label">${escHtml(config.projectsFolder || '...')}</span>
    <button class="btn-config-small" id="btn-change-folder">change</button>
    <button class="btn-config-small" id="btn-add-project">+ add</button>
  `
  listEl.parentElement.insertBefore(configBar, listEl)

  configBar.querySelector('#btn-change-folder').addEventListener('click', () => openProjectSettings(panelEl))
  configBar.querySelector('#btn-add-project').addEventListener('click', () => addManualProject(panelEl))

  await refreshProjects(panelEl)
}

async function refreshProjects(panelEl) {
  const listEl = panelEl.querySelector('.projects-list')
  if (!listEl) return

  const scanned = config.projectsFolder
    ? await window.hq.scanProjects(config.projectsFolder)
    : []

  const extras  = (config.extraProjects || []).map(p => ({ ...p, extra: true }))
  allProjects   = [...scanned, ...extras]

  if (allProjects.length === 0) {
    listEl.innerHTML = '<div style="padding:16px;text-align:center;color:#1a2a35;font-size:10px">no projects found</div>'
    return
  }

  listEl.innerHTML = allProjects.map((proj, i) =>
    renderProjectCard(proj, i)
  ).join('')

  // Load git status async for each project
  allProjects.forEach((proj, i) => {
    window.hq.gitStatus(proj.path).then(git => {
      const el = listEl.querySelector(`[data-proj-idx="${i}"]`)
      if (el) updateProjectGit(el, git)
    })
  })

  // Bind actions
  listEl.querySelectorAll('[data-proj-action]').forEach(btn => {
    btn.addEventListener('click', e => {
      const action = btn.dataset.projAction
      const idx    = parseInt(btn.closest('[data-proj-idx]').dataset.projIdx)
      handleProjectAction(action, allProjects[idx])
    })
  })
}

function renderProjectCard(proj, idx) {
  const overrides = (config.projectOverrides || {})[proj.name] || {}
  const startCmd  = overrides.startCmd || proj.startCmd || null
  const stack     = proj.stack || 'Other'
  const stackCls  = { 'Node': 'node', 'React': 'react', 'Next.js': 'react', 'Python': 'python', 'Electron': 'electron', 'Rust': 'rust' }[stack] || ''

  const modDate = proj.lastModified ? timeAgo(new Date(proj.lastModified)) : ''

  return `
    <div class="proj-card" data-proj-idx="${idx}">
      <div class="proj-card-top">
        <span class="proj-dot" id="pdot-${idx}"></span>
        <span class="proj-name" title="${escHtml(proj.path)}">${escHtml(proj.name)}</span>
        <span class="proj-stack ${stackCls}">${stack}</span>
      </div>
      <div class="proj-git" id="pgit-${idx}"><span class="branch">—</span></div>
      <div class="proj-actions">
        <button class="btn-proj-action" data-proj-action="cd">[CD]</button>
        <button class="btn-proj-action" data-proj-action="finder">[DIR]</button>
        <button class="btn-proj-action" data-proj-action="obsidian">[OBS]</button>
        <button class="btn-proj-action" data-proj-action="vscode">[CODE]</button>
        ${startCmd ? `<button class="btn-proj-action" data-proj-action="launch">[LAUNCH]</button>` : ''}
      </div>
    </div>
  `
}

function updateProjectGit(cardEl, git) {
  const gitEl = cardEl.querySelector('.proj-git')
  if (!gitEl) return
  if (!git.branch) { gitEl.innerHTML = '<span style="color:#1a2535">no git</span>'; return }
  gitEl.innerHTML = `<span class="branch">${escHtml(git.branch)}</span>${git.dirty ? '<span class="dirty"> ●</span>' : ''}`
}

async function handleProjectAction(action, proj) {
  const overrides = (config.projectOverrides || {})[proj.name] || {}
  const startCmd  = overrides.startCmd || proj.startCmd || null

  switch (action) {
    case 'cd':
      activeDir = proj.path
      await window.hq.addRecent(proj.path)
      await window.hq.ptyCd(PTY_ID, proj.path)
      loadFileTree(proj.path)
      term && term.focus()
      break
    case 'finder':
      window.hq.openPath(proj.path)
      break
    case 'obsidian':
      openProjectInObsidian(proj)
      break
    case 'vscode':
      window.hq.runInTerminal(proj.path, `code "${proj.path}"`)
      break
    case 'launch':
      if (startCmd) window.hq.runInTerminal(proj.path, startCmd)
      break
  }
}

function openProjectInObsidian(proj) {
  if (config.obsidianVault) {
    const file = `Projects/${proj.name}`
    window.hq.openURL(`obsidian://open?vault=${encodeURIComponent(config.obsidianVault)}&file=${encodeURIComponent(file)}`)
  } else {
    // Try to create/open note via REST API if connected
    if (obsidianConnected) {
      appendObsidianNote(`Projects/${proj.name}.md`, `# ${proj.name}\n\npath: ${proj.path}\nstack: ${proj.stack || 'unknown'}\n`)
    } else {
      alert('Set obsidianVault in config to open project notes. Current config: ~/.nick-hq/config.json')
    }
  }
}

async function appendObsidianNote(path, content) {
  try {
    await window.hq.obsidianFetch({
      url: `https://127.0.0.1:27124/vault/${path}`,
      method: 'PUT',
      headers: obsidianHeaders({ 'Content-Type': 'text/plain' }),
      body: content
    })
    window.hq.openURL(`obsidian://open?path=${encodeURIComponent(path)}`)
  } catch (e) {}
}

async function openProjectSettings(panelEl) {
  const dir = await window.hq.openDir()
  if (!dir) return
  config.projectsFolder = dir
  await window.hq.setConfig({ projectsFolder: dir })
  const label = document.getElementById('proj-folder-label')
  if (label) label.textContent = dir
  await refreshProjects(panelEl)
}

async function addManualProject(panelEl) {
  const dir = await window.hq.openDir()
  if (!dir) return
  const parts = dir.split('/')
  const name  = parts[parts.length - 1]
  const extras = config.extraProjects || []
  if (extras.some(p => p.path === dir)) return
  extras.push({ name, path: dir, stack: 'Other' })
  config.extraProjects = extras
  await window.hq.setConfig({ extraProjects: extras })
  await refreshProjects(panelEl)
}

// ─── PANEL 3: CODE VIEWER ─────────────────────────────────

function initCodeViewerPanel(panelEl) {
  if (activeDir) loadFileTree(activeDir, panelEl)
}

async function loadFileTree(dir, panelEl) {
  activeDir = dir
  if (!panelEl) panelEl = document.querySelector('[data-panel-id="codeviewer"]')
  if (!panelEl) return

  const treeEl = panelEl.querySelector('.file-tree')
  treeEl.innerHTML = '<div class="tree-item file" style="color:#1a3040;padding:10px">loading...</div>'

  const tree = await window.hq.readDir(dir)
  if (!tree || tree.length === 0) {
    treeEl.innerHTML = '<div class="tree-item file" style="color:#1a3040;padding:10px">empty directory</div>'
    return
  }
  treeEl.innerHTML = renderTreeHTML(tree, 0)
  treeEl.querySelectorAll('.tree-item.file').forEach(item => {
    item.addEventListener('click', () => {
      treeEl.querySelectorAll('.tree-item').forEach(el => el.classList.remove('selected'))
      item.classList.add('selected')
      loadFilePreview(item.dataset.path, item.dataset.name, panelEl)
    })
  })
}

function renderTreeHTML(nodes, depth) {
  return nodes.map(node => {
    const cls = `tree-item ${node.type} i${depth}`
    if (node.type === 'dir') {
      const children = node.children?.length ? renderTreeHTML(node.children, depth + 1) : ''
      return `<div class="${cls}"><span class="tree-type">[D]</span>${escHtml(node.name)}</div>${children}`
    }
    return `<div class="${cls}" data-path="${escHtml(node.path)}" data-name="${escHtml(node.name)}"><span class="tree-type">[F]</span>${escHtml(node.name)}</div>`
  }).join('')
}

async function loadFilePreview(filePath, fileName, panelEl) {
  const { content, lines } = await window.hq.readFile(filePath)
  const infoEl = panelEl.querySelector('.cv-file-info')
  if (infoEl) infoEl.textContent = `${fileName}  [${lines}L]`
  const contentEl = panelEl.querySelector('.file-content')
  if (contentEl) contentEl.innerHTML = colorize(content)
}

function colorize(text) {
  return text.split('\n').map(line => {
    const e = escHtml(line)
    const t = line.trimStart()
    if (t.startsWith('#') || t.startsWith('//') || t.startsWith('/*') || t.startsWith('*')) return `<span class="line-comment">${e}</span>`
    if (/^(import |from |require\(|const .* = require)/.test(t)) return `<span class="line-import">${e}</span>`
    if (/^(def |class |async def |export |function |const |let |var )/.test(t)) return `<span class="line-def">${e}</span>`
    return e
  }).join('\n')
}

// ─── PANEL 4: OBSIDIAN ────────────────────────────────────

async function initObsidianPanel(panelEl) {
  // Stop existing timers
  if (obsidianRefreshTimer) { clearInterval(obsidianRefreshTimer); obsidianRefreshTimer = null }
  if (obsidianActiveTimer)  { clearInterval(obsidianActiveTimer);  obsidianActiveTimer  = null }

  obsidianConnected = await checkObsidianAPI()
  renderObsidianBody(panelEl)

  // Update global status dot
  const dot = document.getElementById('dot-obsidian')
  if (dot) dot.classList.toggle('online', obsidianConnected)
  const status = panelEl.querySelector('.obsidian-status')
  if (status) {
    status.textContent = obsidianConnected ? '● CONNECTED' : '○ OFFLINE'
    status.className   = `conn-status ${obsidianConnected ? 'online' : 'offline'} obsidian-status`
  }

  if (obsidianConnected) {
    // Load vault file list once (for search)
    fetchVaultFiles()
    // Start active-note polling every 2s
    loadActiveNote(panelEl)
    obsidianActiveTimer = setInterval(() => {
      if (!obsidianEditMode) loadActiveNote(panelEl)
    }, 2000)
  }
}

function obsidianHeaders(extra = {}) {
  const key = config.obsidianApiKey
  const h = { ...extra }
  if (key) h['Authorization'] = `Bearer ${key}`
  return h
}

async function checkObsidianAPI() {
  try {
    const r = await window.hq.obsidianFetch({ url: 'https://127.0.0.1:27124/', headers: obsidianHeaders() })
    return r.status === 200 || r.status === 401
  } catch (e) {
    console.warn('[obsidian] check failed:', e)
    return false
  }
}

async function fetchVaultFiles() {
  try {
    const r = await window.hq.obsidianFetch({
      url: 'https://127.0.0.1:27124/vault/',
      headers: obsidianHeaders()
    })
    if (r.status === 200 && r.body) {
      const data = JSON.parse(r.body)
      obsidianVaultFiles = (data.files || []).filter(f => f.endsWith('.md'))
    }
  } catch (e) { console.warn('[obsidian] vault list failed:', e) }
}

async function loadActiveNote(panelEl) {
  const nameEl    = panelEl.querySelector('.obs-active-name')
  const contentEl = panelEl.querySelector('.obs-active-content')
  if (!nameEl || !contentEl) return
  try {
    const r = await window.hq.obsidianFetch({
      url: 'https://127.0.0.1:27124/active/',
      headers: obsidianHeaders({ accept: 'application/vnd.olrapi.note+json' })
    })
    if (r.status === 200 && r.body) {
      const data = JSON.parse(r.body)
      const fname = (data.path || '').split('/').pop() || data.path || '—'
      nameEl.textContent = fname
      nameEl.title = data.path || ''
      contentEl.textContent = data.content || '(empty)'
    } else if (r.status === 404) {
      nameEl.textContent = '(no active note)'
      contentEl.textContent = ''
    }
  } catch (e) { console.warn('[obsidian] active note failed:', e) }
}

async function saveActiveNote(panelEl) {
  const textarea = panelEl.querySelector('.obs-edit-textarea')
  if (!textarea) return
  const content = textarea.value
  try {
    await window.hq.obsidianFetch({
      url: 'https://127.0.0.1:27124/active/',
      method: 'PUT',
      headers: obsidianHeaders({ 'Content-Type': 'text/markdown' }),
      body: content
    })
    flashPanel(panelEl)
    obsidianEditMode = false
    renderObsidianConnectedBody(panelEl)
    loadActiveNote(panelEl)
  } catch (e) { console.warn('[obsidian] save failed:', e) }
}

function renderObsidianBody(panelEl) {
  const body = panelEl.querySelector('.obsidian-body')
  if (!body) return
  if (obsidianConnected) {
    renderObsidianConnectedBody(panelEl)
  } else {
    renderObsidianOfflineBody(panelEl)
  }
}

function renderObsidianConnectedBody(panelEl) {
  obsidianEditMode = false
  const body = panelEl.querySelector('.obsidian-body')
  body.innerHTML = `
    <div class="obs-search-bar">
      <input class="obs-search-input" type="text" placeholder="search vault...">
      <div class="obs-search-results hidden"></div>
    </div>
    <div class="obs-active-header">
      <span class="obs-active-name">loading...</span>
      <div class="obs-active-actions">
        <button class="btn-obs-new" title="New note">[NEW]</button>
        <button class="btn-obs-edit" title="Edit note">[EDIT]</button>
      </div>
    </div>
    <div class="obs-new-note-row hidden">
      <input class="obs-new-note-input" type="text" placeholder="note name (e.g. Folder/Note)">
      <button class="btn-obs-new-confirm">[OK]</button>
      <button class="btn-obs-new-cancel">[X]</button>
    </div>
    <div class="obs-active-content"></div>`

  // Search — matches full path so carpetas incluidas
  const searchInput   = body.querySelector('.obs-search-input')
  const searchResults = body.querySelector('.obs-search-results')

  const renderResults = (q) => {
    const lower = q.toLowerCase().trim()
    const matches = lower
      ? obsidianVaultFiles.filter(f => f.toLowerCase().includes(lower)).slice(0, 20)
      : obsidianVaultFiles.slice(0, 20)
    searchResults.innerHTML = matches.length
      ? matches.map(f => {
          const name = f.split('/').pop()
          const dir  = f.includes('/') ? f.substring(0, f.lastIndexOf('/')) : ''
          return `<div class="obs-result-item" data-path="${escHtml(f)}">
            <span class="obs-result-name">${escHtml(name)}</span>
            ${dir ? `<span class="obs-result-path">${escHtml(dir)}</span>` : ''}
          </div>`
        }).join('')
      : '<div class="obs-result-empty">no results</div>'
    searchResults.querySelectorAll('.obs-result-item').forEach(el => {
      el.addEventListener('mousedown', async () => {
        searchInput.value = ''
        searchResults.classList.add('hidden')
        await openVaultFile(panelEl, el.dataset.path)
      })
    })
  }

  searchInput.addEventListener('focus', async () => {
    if (obsidianVaultFiles.length === 0) await fetchVaultFiles()
    renderResults(searchInput.value)
    searchResults.classList.remove('hidden')
  })
  searchInput.addEventListener('blur', () => {
    setTimeout(() => searchResults.classList.add('hidden'), 200)
  })
  searchInput.addEventListener('input', () => renderResults(searchInput.value))

  // New note
  const newRow    = body.querySelector('.obs-new-note-row')
  const newInput  = body.querySelector('.obs-new-note-input')
  body.querySelector('.btn-obs-new').addEventListener('click', () => {
    newRow.classList.toggle('hidden')
    if (!newRow.classList.contains('hidden')) newInput.focus()
  })
  const confirmNew = () => createNewNote(panelEl, newInput.value.trim())
  newInput.addEventListener('keydown', e => { if (e.key === 'Enter') confirmNew(); if (e.key === 'Escape') newRow.classList.add('hidden') })
  body.querySelector('.btn-obs-new-confirm').addEventListener('click', confirmNew)
  body.querySelector('.btn-obs-new-cancel').addEventListener('click', () => newRow.classList.add('hidden'))

  // Edit button
  body.querySelector('.btn-obs-edit').addEventListener('click', () => enterEditMode(panelEl))
}

function enterEditMode(panelEl) {
  obsidianEditMode = true
  const contentEl = panelEl.querySelector('.obs-active-content')
  const actionsEl = panelEl.querySelector('.obs-active-actions')
  const currentText = contentEl.textContent

  // Replace content area with textarea
  const textarea = document.createElement('textarea')
  textarea.className = 'obs-edit-textarea'
  textarea.value = currentText
  contentEl.replaceWith(textarea)
  textarea.focus()

  // Replace button with Save / Cancel
  actionsEl.innerHTML = `
    <button class="btn-obs-save-edit">[SAVE]</button>
    <button class="btn-obs-cancel-edit">[X]</button>`
  actionsEl.querySelector('.btn-obs-save-edit').addEventListener('click', () => saveActiveNote(panelEl))
  actionsEl.querySelector('.btn-obs-cancel-edit').addEventListener('click', () => {
    obsidianEditMode = false
    renderObsidianConnectedBody(panelEl)
    loadActiveNote(panelEl)
  })
}

async function openVaultFile(panelEl, filePath) {
  const nameEl    = panelEl.querySelector('.obs-active-name')
  const contentEl = panelEl.querySelector('.obs-active-content')
  if (!nameEl || !contentEl) return
  nameEl.textContent = filePath.split('/').pop()
  contentEl.textContent = 'loading...'
  try {
    const encoded = filePath.split('/').map(encodeURIComponent).join('/')
    const r = await window.hq.obsidianFetch({
      url: `https://127.0.0.1:27124/vault/${encoded}`,
      headers: obsidianHeaders({ accept: 'text/plain' })
    })
    contentEl.textContent = r.status === 200 ? (r.body || '(empty)') : `(error ${r.status})`
  } catch (e) { contentEl.textContent = `(failed: ${e})` }
}

async function createNewNote(panelEl, name) {
  if (!name) return
  const path = name.endsWith('.md') ? name : `${name}.md`
  try {
    const encoded = path.split('/').map(encodeURIComponent).join('/')
    await window.hq.obsidianFetch({
      url: `https://127.0.0.1:27124/vault/${encoded}`,
      method: 'PUT',
      headers: obsidianHeaders({ 'Content-Type': 'text/markdown' }),
      body: `# ${name.split('/').pop()}\n`
    })
    flashPanel(panelEl)
    obsidianVaultFiles = [] // invalidate cache
    await fetchVaultFiles()
    const newRow = panelEl.querySelector('.obs-new-note-row')
    if (newRow) newRow.classList.add('hidden')
    await openVaultFile(panelEl, path)
  } catch (e) { console.warn('[obsidian] create note failed:', e) }
}

function renderObsidianOfflineBody(panelEl) {
  const body = panelEl.querySelector('.obsidian-body')
  const savedKey = config.obsidianApiKey || ''
  body.innerHTML = `
    <div class="offline-msg">
      <div class="offline-title">OBSIDIAN API OFFLINE</div>
      <div class="offline-instructions">
        1. Abre Obsidian<br>
        2. Settings → Community plugins → Local REST API<br>
        3. Enable plugin · port 27124<br>
        4. Copia el API key y pégalo abajo
      </div>
      <div class="obs-key-row">
        <input class="obs-key-input" type="password" placeholder="API key" value="${escHtml(savedKey)}">
        <button class="btn-obs-save-key">SET</button>
      </div>
      <button class="btn-retry" id="obs-retry">[ RETRY ]</button>
    </div>
    <textarea class="scratchpad" placeholder="// scratch pad — lost on close">${escHtml(scratchpadContent)}</textarea>`

  body.querySelector('.btn-obs-save-key').addEventListener('click', async () => {
    const key = body.querySelector('.obs-key-input').value.trim()
    config.obsidianApiKey = key
    await window.hq.setConfig({ obsidianApiKey: key })
    await initObsidianPanel(panelEl)
  })
  body.querySelector('#obs-retry').addEventListener('click', async () => {
    const key = body.querySelector('.obs-key-input').value.trim()
    if (key) { config.obsidianApiKey = key; await window.hq.setConfig({ obsidianApiKey: key }) }
    await initObsidianPanel(panelEl)
  })
  const sp = body.querySelector('.scratchpad')
  if (sp) sp.addEventListener('input', () => { scratchpadContent = sp.value })
}

function todayPath() {
  const d = new Date()
  return `Daily Notes/${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}.md`
}

// ─── PROJECTS DASHBOARD ───────────────────────────────────

async function openDashboard() {
  const overlay = document.getElementById('dashboard-overlay')
  overlay.classList.remove('hidden')
  const grid = document.getElementById('dashboard-grid')
  grid.innerHTML = '<div style="color:#1a3040;padding:24px;font-size:11px">loading...</div>'

  // Load git status for all
  const cards = await Promise.all(allProjects.map(async proj => {
    const [git, readme] = await Promise.all([
      window.hq.gitStatus(proj.path),
      window.hq.projectReadme(proj.path)
    ])
    return { proj, git, readme }
  }))

  grid.innerHTML = cards.map(({ proj, git, readme }, i) => {
    const mod   = proj.lastModified ? timeAgo(new Date(proj.lastModified)) : ''
    const stack = proj.stack || 'Other'
    const overrides = (config.projectOverrides || {})[proj.name] || {}
    const startCmd  = overrides.startCmd || proj.startCmd || null

    return `
      <div class="db-card" data-proj-idx="${i}">
        <div class="db-card-top">
          <span class="db-card-name" title="${escHtml(proj.path)}">${escHtml(proj.name)}</span>
          <span class="db-stack">${stack}</span>
        </div>
        <div class="db-git">
          ${git.branch
            ? `<span class="branch">${escHtml(git.branch)}</span>${git.dirty ? '<span class="dirty"> ● dirty</span>' : ''}
               <span class="commit">${escHtml(git.lastCommit || '')}</span>`
            : '<span style="color:#1a2535">no git</span>'}
        </div>
        ${readme ? `<div class="db-readme">${escHtml(readme)}</div>` : '<div class="db-readme" style="color:#111a22">no readme</div>'}
        <div class="db-path">${escHtml(proj.path)}</div>
        <div class="db-actions">
          <button class="btn-db" onclick="dbAction('cd','${escHtml(proj.path)}')">[CD]</button>
          <button class="btn-db" onclick="dbAction('finder','${escHtml(proj.path)}')">[DIR]</button>
          <button class="btn-db" onclick="dbAction('obsidian','${i}')">[OBS]</button>
          <button class="btn-db" onclick="dbAction('vscode','${escHtml(proj.path)}')">[CODE]</button>
          ${startCmd ? `<button class="btn-db" onclick="dbAction('launch','${escHtml(proj.path)}','${escHtml(startCmd)}')">[LAUNCH]</button>` : ''}
        </div>
        <div class="db-modified">${mod}</div>
      </div>
    `
  }).join('')

  // Search filter
  document.getElementById('dashboard-search').addEventListener('input', e => {
    const q = e.target.value.toLowerCase()
    document.querySelectorAll('.db-card').forEach(card => {
      const name = card.querySelector('.db-card-name').textContent.toLowerCase()
      card.classList.toggle('filtered', q.length > 0 && !name.includes(q))
    })
  })
}

function closeDashboard() {
  document.getElementById('dashboard-overlay').classList.add('hidden')
  document.getElementById('dashboard-search').value = ''
  document.querySelectorAll('.db-card').forEach(c => c.classList.remove('filtered'))
}

async function dbAction(action, arg1, arg2) {
  switch (action) {
    case 'cd':
      activeDir = arg1
      await window.hq.addRecent(arg1)
      await window.hq.ptyCd(PTY_ID, arg1)
      loadFileTree(arg1)
      closeDashboard()
      term && term.focus()
      break
    case 'finder':  window.hq.openPath(arg1); break
    case 'obsidian':
      openProjectInObsidian(allProjects[parseInt(arg1)])
      break
    case 'vscode':  window.hq.runInTerminal(arg1, `code "${arg1}"`); break
    case 'launch':  window.hq.runInTerminal(arg1, arg2); break
  }
}

// ─── WORKSPACES ───────────────────────────────────────────

function applyAccent(color) {
  const root = document.documentElement
  root.style.setProperty('--accent', color)
  root.style.setProperty('--accent-dim', color + 'cc')   // 80% alpha
  root.style.setProperty('--accent-muted', color + '33') // 20% alpha
}

function renderWsTabs() {
  const bar = document.getElementById('ws-tabs')
  bar.innerHTML = ''
  for (const ws of workspacesData.list) {
    const btn = document.createElement('button')
    btn.className = 'ws-tab' + (ws.id === workspacesData.active ? ' active' : '')
    btn.dataset.wsId = ws.id
    btn.style.setProperty('--tab-accent', ws.accent)
    btn.innerHTML = `<span class="ws-tab-icon">${ws.icon}</span><span class="ws-tab-name">${ws.name}</span>`
    btn.addEventListener('click', () => switchWorkspace(ws.id))
    btn.addEventListener('contextmenu', e => { e.preventDefault(); showWsContextMenu(ws.id, e.clientX, e.clientY) })
    bar.appendChild(btn)
  }
}

async function switchWorkspace(wsId, skipSave = false) {
  // Save current panel sizes before switching
  if (currentWs && !skipSave) {
    currentWs.panels = {
      left:  panelLayout.left.map(p => ({ id: p.id, visible: p.visible })),
      right: panelLayout.right.map(p => ({ id: p.id, visible: p.visible }))
    }
    currentWs.leftWidthPct = panelLayout.leftWidthPct
    workspacesData.active = wsId
    await window.hq.saveWorkspaces(workspacesData)
  }

  const ws = workspacesData.list.find(w => w.id === wsId)
  if (!ws) return
  currentWs = ws
  workspacesData.active = wsId

  // Apply panel layout
  panelLayout.left  = (ws.panels.left  || []).map(p => ({ ...p }))
  panelLayout.right = (ws.panels.right || []).map(p => ({ ...p }))
  panelLayout.leftWidthPct = ws.leftWidthPct ?? 35

  // Kill existing PTY before rerender
  if (term) { try { term.dispose() } catch {} term = null; fitAddon = null }
  await window.hq.ptyKill(PTY_ID).catch(() => {})

  // Re-render panels
  renderColumns()
  setupColumnResize()

  // Apply accent color
  applyAccent(ws.accent)

  // Update tab UI
  document.querySelectorAll('.ws-tab').forEach(t => t.classList.toggle('active', t.dataset.wsId === wsId))

  // Animate
  const workspace = document.getElementById('workspace')
  workspace.classList.add('ws-switching')
  setTimeout(() => workspace.classList.remove('ws-switching'), 250)
}

// ── Workspace context menu ──

function showWsContextMenu(wsId, x, y) {
  document.querySelectorAll('.ws-ctx-menu').forEach(m => m.remove())
  const menu = document.createElement('div')
  menu.className = 'ws-ctx-menu'
  menu.style.cssText = `left:${x}px;top:${y}px`
  const builtIn = ['dev', 'clase', 'focus']
  menu.innerHTML = `
    <button class="ws-ctx-item" data-action="edit">Edit workspace</button>
    <button class="ws-ctx-item" data-action="new">New workspace</button>
    ${!builtIn.includes(wsId) ? `<div class="ws-ctx-sep"></div><button class="ws-ctx-item danger" data-action="delete">Delete</button>` : ''}
  `
  menu.addEventListener('click', async e => {
    const action = e.target.closest('[data-action]')?.dataset.action
    menu.remove()
    if (action === 'edit')   openWsEditor(wsId)
    if (action === 'new')    openWsEditor(null)
    if (action === 'delete') {
      workspacesData.list = workspacesData.list.filter(w => w.id !== wsId)
      if (workspacesData.active === wsId) workspacesData.active = workspacesData.list[0]?.id || 'dev'
      await window.hq.saveWorkspaces(workspacesData)
      renderWsTabs()
      if (workspacesData.active !== wsId) await switchWorkspace(workspacesData.active, true)
    }
  })
  document.body.appendChild(menu)
  // Close on outside click
  setTimeout(() => document.addEventListener('click', () => menu.remove(), { once: true }), 0)
}

// ── Workspace editor modal ──

let wsEditorTarget = null  // null = new, string = id to edit
let wsSelectedIcon  = '⌨'
let wsSelectedColor = '#4da6ff'

function openWsEditor(wsId) {
  wsEditorTarget = wsId
  const modal   = document.getElementById('ws-modal')
  const overlay = document.getElementById('ws-modal-overlay')
  const title   = document.getElementById('ws-modal-title')
  const nameIn  = document.getElementById('ws-input-name')
  const delBtn  = document.getElementById('ws-btn-delete')

  if (wsId) {
    const ws = workspacesData.list.find(w => w.id === wsId)
    if (!ws) return
    title.textContent = 'EDIT WORKSPACE'
    nameIn.value = ws.name
    wsSelectedIcon  = ws.icon
    wsSelectedColor = ws.accent
    // Can't delete built-in workspaces
    const builtIn = ['dev', 'clase', 'focus']
    delBtn.classList.toggle('hidden', builtIn.includes(wsId))
    // Check panels
    const allPanels = (ws.panels.left || []).concat(ws.panels.right || [])
    document.querySelectorAll('#ws-panel-picker input').forEach(cb => {
      cb.checked = allPanels.some(p => p.id === cb.value && p.visible)
    })
  } else {
    title.textContent = 'NEW WORKSPACE'
    nameIn.value = ''
    wsSelectedIcon  = '⌨'
    wsSelectedColor = '#4da6ff'
    delBtn.classList.add('hidden')
    document.querySelectorAll('#ws-panel-picker input').forEach(cb => { cb.checked = true })
  }

  // Reflect selections in UI
  document.querySelectorAll('.ws-icon-opt').forEach(b => b.classList.toggle('selected', b.dataset.icon === wsSelectedIcon))
  document.querySelectorAll('.ws-color-opt').forEach(b => b.classList.toggle('selected', b.dataset.color === wsSelectedColor))

  modal.classList.remove('hidden')
  overlay.classList.remove('hidden')
  nameIn.focus()
}

function closeWsEditor() {
  document.getElementById('ws-modal').classList.add('hidden')
  document.getElementById('ws-modal-overlay').classList.add('hidden')
}
window.closeWsEditor = closeWsEditor

function initWsEditorEvents() {
  document.getElementById('ws-modal-close').addEventListener('click', closeWsEditor)
  document.getElementById('ws-modal-overlay').addEventListener('click', closeWsEditor)
  // Stop clicks inside modal from reaching overlay (they're siblings but just in case)
  document.getElementById('ws-modal').addEventListener('click', e => e.stopPropagation())

  document.getElementById('ws-icon-picker').addEventListener('click', e => {
    const btn = e.target.closest('.ws-icon-opt')
    if (!btn) return
    wsSelectedIcon = btn.dataset.icon
    document.querySelectorAll('.ws-icon-opt').forEach(b => b.classList.toggle('selected', b === btn))
  })

  document.getElementById('ws-color-picker').addEventListener('click', e => {
    const btn = e.target.closest('.ws-color-opt')
    if (!btn) return
    wsSelectedColor = btn.dataset.color
    document.querySelectorAll('.ws-color-opt').forEach(b => b.classList.toggle('selected', b === btn))
  })

  document.getElementById('ws-btn-save').addEventListener('click', async () => {
    const name = document.getElementById('ws-input-name').value.trim().toUpperCase()
    if (!name) return

    const enabledPanels = [...document.querySelectorAll('#ws-panel-picker input:checked')].map(cb => cb.value)
    const allPanelIds = ['claude', 'projects', 'codeviewer', 'obsidian']
    const leftIds     = ['claude', 'projects']
    const rightIds    = ['codeviewer', 'obsidian']

    const panels = {
      left:  leftIds.map(id => ({ id, visible: enabledPanels.includes(id) })),
      right: rightIds.map(id => ({ id, visible: enabledPanels.includes(id) }))
    }

    if (wsEditorTarget) {
      // Edit existing
      const ws = workspacesData.list.find(w => w.id === wsEditorTarget)
      if (ws) { ws.name = name; ws.icon = wsSelectedIcon; ws.accent = wsSelectedColor; ws.panels = panels }
    } else {
      // New workspace
      const id = 'ws_' + Date.now()
      workspacesData.list.push({ id, name, icon: wsSelectedIcon, accent: wsSelectedColor, panels, leftWidthPct: 35 })
    }

    await window.hq.saveWorkspaces(workspacesData)
    renderWsTabs()
    closeWsEditor()

    // If editing current workspace, re-apply accent
    if (wsEditorTarget === workspacesData.active) {
      const ws = workspacesData.list.find(w => w.id === wsEditorTarget)
      if (ws) applyAccent(ws.accent)
    }
  })

  document.getElementById('ws-btn-delete').addEventListener('click', async () => {
    if (!wsEditorTarget) return
    workspacesData.list = workspacesData.list.filter(w => w.id !== wsEditorTarget)
    if (workspacesData.active === wsEditorTarget) {
      workspacesData.active = workspacesData.list[0]?.id || 'dev'
    }
    await window.hq.saveWorkspaces(workspacesData)
    renderWsTabs()
    closeWsEditor()
    if (workspacesData.active !== wsEditorTarget) return
    await switchWorkspace(workspacesData.active, true)
  })
}

// ─── UTILS ────────────────────────────────────────────────

function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
}

function flashPanel(panelEl) {
  panelEl.classList.remove('panel-flash')
  void panelEl.offsetWidth
  panelEl.classList.add('panel-flash')
  setTimeout(() => panelEl.classList.remove('panel-flash'), 400)
}

function timeAgo(date) {
  const sec = Math.floor((Date.now() - date) / 1000)
  if (sec < 60)     return `${sec}s ago`
  if (sec < 3600)   return `${Math.floor(sec/60)}m ago`
  if (sec < 86400)  return `${Math.floor(sec/3600)}h ago`
  return `${Math.floor(sec/86400)}d ago`
}

// ─── INIT ─────────────────────────────────────────────────

async function init() {
  // Load config
  config = await window.hq.getConfig()

  // Load workspaces
  workspacesData = await window.hq.getWorkspaces()
  currentWs = workspacesData.list.find(w => w.id === workspacesData.active) || workspacesData.list[0]
  if (currentWs) {
    panelLayout.left  = currentWs.panels.left.map(p => ({ ...p }))
    panelLayout.right = currentWs.panels.right.map(p => ({ ...p }))
    panelLayout.leftWidthPct = currentWs.leftWidthPct ?? 35
  }

  // Render
  initClock()
  renderColumns()
  setupColumnResize()
  renderWsTabs()
  initWsEditorEvents()
  if (currentWs) applyAccent(currentWs.accent)

  // Topbar buttons
  document.getElementById('btn-ontop').addEventListener('click', async () => {
    alwaysOnTop = await window.hq.toggleOnTop()
    document.getElementById('btn-ontop').classList.toggle('active', alwaysOnTop)
  })

  // Settings modal
  const settingsModal   = document.getElementById('settings-modal')
  const settingsOverlay = document.getElementById('settings-overlay')
  const openSettings  = () => { settingsModal.classList.remove('hidden'); settingsOverlay.classList.remove('hidden') }
  const closeSettings = () => { settingsModal.classList.add('hidden');    settingsOverlay.classList.add('hidden') }
  document.getElementById('btn-settings').addEventListener('click', openSettings)
  document.getElementById('settings-close').addEventListener('click', closeSettings)
  settingsOverlay.addEventListener('click', closeSettings)

  // Opacity slider
  const sliderT  = document.getElementById('slider-transparency')
  const valT     = document.getElementById('val-transparency')
  const applyTransparency = (val) => {
    const alpha = val / 100
    const root = document.documentElement
    root.style.setProperty('--bg-alpha', alpha)
    root.style.setProperty('--bg',       `rgba(22, 23, 29, ${alpha})`)
    root.style.setProperty('--bg2',      `rgba(28, 29, 38, ${alpha})`)
    root.style.setProperty('--bg-term',  `rgba(14, 15, 20, ${alpha})`)
    if (valT) valT.textContent = `${val}%`
  }
  sliderT.addEventListener('input', () => {
    const val = parseInt(sliderT.value)
    applyTransparency(val)
    config.opacity = val
    window.hq.setConfig({ opacity: val })
  })
  const savedOpacity = config.opacity ?? 0
  sliderT.value = savedOpacity
  applyTransparency(savedOpacity)

  // Blur slider — macOS vibrancy levels
  const VIBRANCY_LEVELS = [
    null, 'hud', 'hud', 'hud',
    'under-window', 'under-window', 'under-window', 'under-window',
    'sidebar', 'sidebar', 'under-page'
  ]
  const sliderB = document.getElementById('slider-blur')
  const valB    = document.getElementById('val-blur')
  const applyBlur = (val) => {
    window.hq.setVibrancy(VIBRANCY_LEVELS[val] || null)
    if (valB) valB.textContent = val
  }
  sliderB.addEventListener('input', () => {
    const val = parseInt(sliderB.value)
    applyBlur(val)
    config.blur = val
    window.hq.setConfig({ blur: val })
  })
  const savedBlur = config.blur ?? 4
  sliderB.value = savedBlur
  applyBlur(savedBlur)

  document.getElementById('btn-new-ws').addEventListener('click', () => openWsEditor(null))
  document.getElementById('btn-panel-manager').addEventListener('click', openPanelManager)
  document.getElementById('btn-pm-close').addEventListener('click', closePanelManager)
  document.getElementById('panel-manager-overlay').addEventListener('click', closePanelManager)
  document.getElementById('btn-dashboard-close').addEventListener('click', closeDashboard)

  // Keyboard shortcuts
  window.addEventListener('keydown', e => {
    // Escape closes any open modal
    if (e.key === 'Escape') {
      closeWsEditor()
      closePanelManager()
      closeDashboard()
      return
    }
    // Cmd+1..9 to switch workspaces
    if ((e.metaKey || e.ctrlKey) && e.key >= '1' && e.key <= '9') {
      const idx = parseInt(e.key) - 1
      const ws = workspacesData.list[idx]
      if (ws) { e.preventDefault(); switchWorkspace(ws.id) }
    }
  })

  // Global resize → refit terminal
  window.addEventListener('resize', () => { fitAddon && fitAddon.fit() })
}

init()
