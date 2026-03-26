const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('hq', {
  // Clock
  onClockTick: (cb) => ipcRenderer.on('clock:tick', (_, t) => cb(t)),

  // Window
  toggleOnTop:   () => ipcRenderer.invoke('window:toggleOnTop'),
  setVibrancy:   (l) => ipcRenderer.invoke('window:setVibrancy', l),

  // Dialog / shell
  openDir:       ()      => ipcRenderer.invoke('dialog:openDir'),
  openPath:      (p)     => ipcRenderer.invoke('shell:openPath', p),
  openURL:       (url)   => ipcRenderer.invoke('shell:openURL', url),
  runInTerminal: (d, c)  => ipcRenderer.invoke('exec:command', d, c),

  // File system
  readDir:  (p) => ipcRenderer.invoke('fs:readDir', p),
  readFile: (p) => ipcRenderer.invoke('fs:readFile', p),

  // Recents
  getRecents: ()  => ipcRenderer.invoke('recents:get'),
  addRecent:  (p) => ipcRenderer.invoke('recents:add', p),

  // Process
  checkProcess: (pat) => ipcRenderer.invoke('pgrep:check', pat),

  // PTY
  ptyCreate: (id, cwd, cols, rows) => ipcRenderer.invoke('pty:create', { id, cwd, cols, rows }),
  ptyWrite:  (id, data)            => ipcRenderer.send('pty:write',  { id, data }),
  ptyResize: (id, cols, rows)      => ipcRenderer.send('pty:resize', { id, cols, rows }),
  ptyKill:   (id)                  => ipcRenderer.invoke('pty:kill', { id }),
  ptyCd:     (id, dir)             => ipcRenderer.invoke('pty:cd',   { id, dir }),
  onPtyData: (id, cb) => {
    ipcRenderer.removeAllListeners(`pty:data:${id}`)
    ipcRenderer.on(`pty:data:${id}`, (_, d) => cb(d))
  },
  onPtyExit: (id, cb) => {
    ipcRenderer.removeAllListeners(`pty:exit:${id}`)
    ipcRenderer.on(`pty:exit:${id}`, () => cb())
  },

  // Config
  getConfig: ()    => ipcRenderer.invoke('config:get'),
  setConfig: (d)   => ipcRenderer.invoke('config:set', d),

  // Layout
  saveLayout: (l)  => ipcRenderer.invoke('layout:save', l),
  loadLayout: ()   => ipcRenderer.invoke('layout:load'),

  // Projects
  scanProjects:   (folder) => ipcRenderer.invoke('projects:scan', folder),
  gitStatus:      (path)   => ipcRenderer.invoke('projects:gitStatus', path),
  projectReadme:  (path)   => ipcRenderer.invoke('projects:readme', path),

  // Obsidian (proxied through main to bypass self-signed cert)
  obsidianFetch: (opts) => ipcRenderer.invoke('obsidian:fetch', opts),

  // Workspaces
  getWorkspaces:  ()     => ipcRenderer.invoke('workspaces:get'),
  saveWorkspaces: (data) => ipcRenderer.invoke('workspaces:save', data),
})
