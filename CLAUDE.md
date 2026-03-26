# NICK HQ — Electron Dashboard

## Objetivo
Construir una app Electron de escritorio estilo HUD terminal (phosphor green on black) que funcione como centro de control personal. Ventana siempre visible, sin frame nativo, con 4 paneles funcionales.

---

## Stack
- Electron (sin framework de renderer, HTML/CSS/JS puro)
- Node.js built-ins: `child_process`, `fs`, `path`
- Obsidian Local REST API (puerto 27123, requiere plugin instalado)
- Sin bundler — estructura simple, zero config

---

## Estructura de archivos a crear

```
nick-hq/
├── package.json
├── main.js              ← proceso principal Electron
├── preload.js           ← bridge seguro renderer ↔ main
├── renderer/
│   ├── index.html
│   ├── style.css
│   └── app.js
└── assets/
    └── (vacío por ahora)
```

---

## Diseño visual

**Estética:** Phosphor green terminal. Inspirada en monitores CRT de los 80s y HUDs militares.

**Colores CSS (definir como variables):**
```css
--bg: #050f0a
--bg2: #060f0b
--green: #00ff88
--green-dim: #00c466
--green-muted: #00ff8855
--border: #00ff8830
--border-hover: #00ff8870
--warn: #ffaa00
--err: #ff4444
```

**Tipografía:**
- UI labels y headers: `Orbitron` (Google Fonts)
- Código y terminal: `Share Tech Mono` (Google Fonts)
- Cargar ambas desde CDN en el HTML

**Ventana:**
- Tamaño fijo: 1200 × 700px
- Sin frame nativo (`frame: false` en BrowserWindow)
- Fondo negro (`backgroundColor: '#050f0a'`)
- `alwaysOnTop: false` (toggle via tecla)
- Barra de título custom dentro del HTML con drag region (`-webkit-app-region: drag`)
- Botones de cerrar/minimizar custom en la barra

**Layout general:**
```
┌─────────────────────────────────────────────────────────┐
│  TOPBAR: NICK HQ  |  fecha/hora  |  status dots  |  X  │
├──────────────────────┬──────────────────────────────────┤
│                      │                                  │
│   CLAUDE CODE        │      VISOR DE CÓDIGO             │
│   LAUNCHER           │      (árbol de archivos +        │
│   (panel izq top)    │       preview de archivo)        │
│                      │      (panel der, fila completa)  │
├──────────────────────┤                                  │
│                      │                                  │
│   PROJECTS           ├──────────────────────────────────┤
│   LAUNCHER           │                                  │
│   (panel izq bot)    │      OBSIDIAN / NOTA RÁPIDA      │
│                      │      (panel der bot)             │
└──────────────────────┴──────────────────────────────────┘
```

Columna izquierda: 35% del ancho
Columna derecha: 65% del ancho, dividida en 2 filas

---

## Panel 1 — Claude Code Launcher (izq top)

**Header:** `CLAUDE CODE` con tag `[CC]`

**Funcionalidad:**
1. Input de texto para seleccionar directorio de proyecto
   - Botón "Browse" que abre `dialog.showOpenDialog` (solo directorios)
   - Mostrar el path seleccionado truncado
2. Lista de proyectos recientes (últimos 5, guardados en `~/.nick-hq/recents.json`)
   - Click en uno → lo carga como directorio activo
3. Botón `LAUNCH CLAUDE CODE` que ejecuta:
   ```
   cd <directorio> && claude
   ```
   Abrir en una nueva ventana de Terminal.app (macOS):
   ```js
   exec(`osascript -e 'tell app "Terminal" to do script "cd ${dir} && claude"'`)
   ```
4. Status indicator: muestra si Claude Code está disponible en PATH
   - Verificar con `which claude` al iniciar

**Visual:**
- Lista de recientes con prefijo `>` en verde dim
- El directorio activo resaltado con borde izquierdo verde
- Botón LAUNCH con borde verde, hover → fondo verde + texto negro

---

## Panel 2 — Projects Launcher (izq bot)

**Header:** `PROJECTS` con tag `[PROJ]`

**Proyectos hardcodeados inicialmente (configurables después):**

```js
const PROJECTS = [
  {
    name: 'BLACKSIGHT',
    description: 'Blackjack assistant · Claude Vision',
    path: '~/projects/blacksight',        // ajustar al path real
    startCmd: 'python main.py',
    color: 'green'
  },
  {
    name: 'POLYMARKET',
    description: 'Arbitrage scanner · py-clob-client',
    path: '~/projects/polymarket',        // ajustar al path real
    startCmd: 'python scanner.py',
    color: 'green'
  },
  {
    name: 'WHATSAPP BOT',
    description: 'Financial chatbot · Google Sheets',
    path: '~/projects/whatsapp-bot',      // ajustar al path real
    startCmd: null,                       // sin start automático
    color: 'warn'
  }
]
```

**Por cada proyecto mostrar:**
- Nombre en Orbitron + descripción en mono dim
- Dot de status: verde si el proceso corre, gris si no
- Dos botones: `[OPEN DIR]` y `[LAUNCH]`
  - OPEN DIR → `exec('open ' + path)` (abre Finder)
  - LAUNCH → abre Terminal.app con el startCmd (igual que Claude Code)
- Si `startCmd` es null → LAUNCH aparece disabled

**Status de proceso:**
- Cada 5 segundos hacer `pgrep -f <startCmd>` para saber si corre
- Actualizar el dot de color en consecuencia

---

## Panel 3 — Visor de Código (der top)

**Header:** `CODE VIEWER` con tag `[CV]`

**Funcionalidad:**
1. Árbol de archivos del directorio activo (el que se seleccionó en Panel 1)
   - Mostrar primeros 2 niveles de profundidad
   - Ignorar: `node_modules`, `.git`, `__pycache__`, `.env`, `venv`
   - Prefijos: `📁` para dirs, nada para files (usar texto `[D]` y `[F]` en mono, sin emoji)
   - Click en archivo → cargarlo en el preview
2. Preview del archivo seleccionado
   - Mostrar contenido en un `<pre>` con scroll
   - Colorización básica: líneas que empiezan con `def `, `class `, `async `, `import ` → color verde dim
   - Líneas con `#` al inicio → color muted (comentarios)
   - Sin librería de syntax highlighting — CSS puro basado en patrones simples
3. Header del preview muestra: nombre del archivo + número de líneas

**Layout interno del panel:**
- Árbol: 30% del ancho del panel, borde derecho
- Preview: 70% restante

**Si no hay directorio activo:**
- Mostrar mensaje centrado: `NO PROJECT LOADED` + instrucción para usar Panel 1

---

## Panel 4 — Obsidian / Nota Rápida (der bot)

**Header:** `OBSIDIAN` con tag `[OB]` + indicador de conexión `● CONNECTED` o `○ OFFLINE`

**Modo CONNECTED (Obsidian REST API disponible en localhost:27123):**

1. Mostrar la daily note del día actual
   - GET `http://localhost:27123/vault/Daily Notes/YYYY-MM-DD.md`
   - Renderizar como texto plano (no markdown completo, solo mostrar el contenido)
   - Refresh automático cada 30 segundos
2. Input de nota rápida al fondo
   - Textarea de una línea, al presionar Enter:
     - Hace PATCH o PUT a la API para appendear al final de la daily note
     - Formato: `\n- HH:MM — <texto ingresado>`
   - Confirmar con animación flash verde en el panel

**Modo OFFLINE (API no responde):**
- Mostrar mensaje: `OBSIDIAN API OFFLINE`
- Instrucciones en texto pequeño:
  ```
  1. Abre Obsidian
  2. Settings → Community plugins → Local REST API
  3. Enable plugin
  4. Verify port: 27123
  ```
- Botón `[RETRY CONNECTION]` que intenta reconectar
- Mientras offline: mostrar un área de scratch pad local (texto temporal en memoria, se pierde al cerrar)

**Nota sobre el plugin:**
En `main.js`, al iniciar la app, intentar fetch a `http://localhost:27123/` para detectar si el plugin está activo. Guardar el resultado en una variable global `obsidianConnected`.

---

## main.js — puntos clave

```js
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron')
const { exec } = require('child_process')
const path = require('path')
const fs = require('fs')

// Config dir
const CONFIG_DIR = path.join(require('os').homedir(), '.nick-hq')
const RECENTS_FILE = path.join(CONFIG_DIR, 'recents.json')

// Crear config dir si no existe
if (!fs.existsSync(CONFIG_DIR)) fs.mkdirSync(CONFIG_DIR)

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 700,
    frame: false,
    backgroundColor: '#050f0a',
    resizable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  win.loadFile('renderer/index.html')
}

app.whenReady().then(createWindow)
```

**IPC handlers a implementar en main.js:**
- `dialog:openDir` → `dialog.showOpenDialog({ properties: ['openDirectory'] })`
- `shell:openPath` → `shell.openPath(path)`
- `exec:command` → `exec(command)` (para abrir Terminal con comandos)
- `fs:readDir` → leer directorio y devolver árbol
- `fs:readFile` → leer contenido de archivo
- `recents:get` → leer RECENTS_FILE
- `recents:add` → agregar a RECENTS_FILE (max 5)
- `pgrep:check` → `exec('pgrep -f "pattern"')` para status de procesos

---

## preload.js — API expuesta al renderer

```js
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('hq', {
  openDir: () => ipcRenderer.invoke('dialog:openDir'),
  openPath: (p) => ipcRenderer.invoke('shell:openPath', p),
  runInTerminal: (dir, cmd) => ipcRenderer.invoke('exec:command', dir, cmd),
  readDir: (p) => ipcRenderer.invoke('fs:readDir', p),
  readFile: (p) => ipcRenderer.invoke('fs:readFile', p),
  getRecents: () => ipcRenderer.invoke('recents:get'),
  addRecent: (p) => ipcRenderer.invoke('recents:add', p),
  checkProcess: (pattern) => ipcRenderer.invoke('pgrep:check', pattern),
  onClockTick: (cb) => ipcRenderer.on('clock:tick', (_, t) => cb(t))
})
```

---

## renderer/app.js — estructura

Organizar en módulos/secciones comentadas:

```
// === CLOCK ===
// === PANEL 1: CLAUDE CODE ===
// === PANEL 2: PROJECTS ===
// === PANEL 3: CODE VIEWER ===
// === PANEL 4: OBSIDIAN ===
// === INIT ===
```

Al init:
1. Arrancar clock (setInterval 1s, actualizar topbar)
2. Cargar recents en Panel 1
3. Verificar `which claude` para status indicator
4. Check Obsidian API
5. Arrancar polling de procesos (setInterval 5s)
6. Si hay último proyecto en recents, cargarlo en Panel 3 automáticamente

---

## package.json

```json
{
  "name": "nick-hq",
  "version": "0.1.0",
  "description": "Personal HQ Dashboard",
  "main": "main.js",
  "scripts": {
    "start": "electron ."
  },
  "devDependencies": {
    "electron": "^28.0.0"
  }
}
```

---

## Comportamiento de la topbar custom

```html
<div id="topbar" style="-webkit-app-region: drag">
  <span class="logo">NICK <span>HQ</span></span>
  <div class="meta">
    <span id="clock">--:--:--</span>
    <span id="date">---</span>
  </div>
  <div class="controls" style="-webkit-app-region: no-drag">
    <button onclick="window.hq.minimize()">−</button>
    <button onclick="window.close()">×</button>
  </div>
</div>
```

El área de drag permite mover la ventana. Los botones deben estar fuera de la región drag.

---

## Detalles de UX

- **Scanlines:** overlay CSS con `repeating-linear-gradient` en cada panel para efecto CRT (opacity muy baja, 0.03)
- **Hover en paneles:** border color pasa de `--border` a `--border-hover`
- **Animación de carga:** al abrir la app, los paneles hacen fade-in con stagger de 100ms cada uno
- **Flash de confirmación:** al guardar nota en Obsidian, el panel flashea con `background: #00ff8815` por 300ms
- **Fuentes:** cargar desde Google Fonts CDN en el `<head>` del HTML
- **Scrollbars custom:** thin, color verde muted, para el árbol de archivos y el preview de código

---

## Setup que el usuario debe hacer ANTES de usar

Incluir un archivo `SETUP.md` con estos pasos:

```markdown
# Setup

## 1. Instalar dependencias
npm install

## 2. Instalar Obsidian Local REST API
1. Abre Obsidian
2. Settings (Cmd+,) → Community plugins → Turn off Safe Mode
3. Browse → buscar "Local REST API" → Install → Enable
4. El plugin corre en puerto 27123 por default

## 3. Ajustar paths de proyectos
Edita en renderer/app.js la sección PROJECTS y actualiza
los `path` de Blacksight, Polymarket y WhatsApp Bot a tus
rutas reales.

## 4. Correr
npm start
```

---

## Notas para Claude Code

- Implementar panel por panel en orden: 1 → 2 → 3 → 4
- Probar cada panel antes de continuar al siguiente
- El visor de código (Panel 3) es el más complejo por el árbol de archivos — implementar primero el árbol, luego el preview
- No usar librerías externas más allá de Electron
- Todo el estado de la app vive en `renderer/app.js`, no usar localStorage
- Si algo del Panel 4 (Obsidian) falla por el plugin no instalado, el panel debe degradar gracefully al modo OFFLINE sin crashear la app
