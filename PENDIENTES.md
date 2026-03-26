# NICK HQ — Pendientes & Roadmap

---

## 🔴 BUGS / COSAS QUE FALTAN HOY

### Paneles
- [ ] Al reordenar paneles desde el Panel Manager, el terminal xterm se desmonta y pierde el proceso PTY — hay que preservar el estado correctamente
- [ ] El `panel-resize-handle` del último panel visible se ve aunque no debería (solo aplica entre paneles, no al final)
- [ ] Si todos los paneles de una columna se ocultan, la columna queda vacía sin mensaje
- [ ] El layout no se restaura correctamente en el primer arranque si hay tamaños guardados

### Proyectos
- [ ] El botón `[OBS]` no funciona si `obsidianVault` no está configurado — falta un feedback claro al usuario (hoy sale un `alert()` feo)
- [ ] Al agregar proyecto manual (`+ add`), no se detecta el stack ni el git automáticamente
- [ ] Los `startCmd` de proyectos hardcodeados se perdieron — hay que migrarlos a `~/.nick-hq/config.json` bajo `projectOverrides`
- [ ] El polling de procesos (dot verde = corriendo) no está implementado en la nueva versión de proyectos
- [ ] El dashboard no tiene botón para quitar proyectos extras (no-folder)

### Sistema de Proyectos + Obsidian (pendiente diseñar e implementar)
- [ ] Cada proyecto tiene una nota asociada en Obsidian con frontmatter YAML como fuente de verdad:
  ```yaml
  ---
  repo: /Users/nick/Proyectos/blacksight
  stack: Python
  deploy: https://blacksight.vercel.app
  deployType: vercel   # vercel | railway | github-pages | local | custom
  startCmd: python main.py
  status: active       # active | paused | archived
  ---
  ```
- [ ] El HQ lee el frontmatter de la nota para obtener config del proyecto (stack, deployUrl, startCmd, status)
- [ ] Preview inline de la nota en el panel de proyectos (primeras 3-4 líneas sin abrir Obsidian)
- [ ] Botón `[OBS]` abre/crea la nota directamente con template pre-llenado
- [ ] **Deployment status**: ping al `deployUrl` cada 5 min → dot `● LIVE` / `○ DOWN` / `⚠ SLOW`
  - Badge por tipo: Vercel (triángulo), Railway, localhost, etc.
- [ ] Obsidian REST API: leer el frontmatter sin abrir Obsidian si está conectado

### Terminal
- [ ] Si el proceso PTY muere y se reinicia, el `activeDir` se resetea al home en vez de mantener el último directorio

### Obsidian
- [ ] El panel Obsidian no tiene botón de retry visible cuando está offline y ya se montó una vez
- [ ] `obsidianVault` hay que configurarlo a mano en el JSON — falta un input en la UI

---

## 🟡 MEJORAS PRÓXIMAS

### Paneles
- [ ] Poder mover paneles entre columna izquierda y derecha desde el Panel Manager
- [ ] Soporte para más de 2 columnas (tercera columna opcional)
- [ ] Panel flotante / pop-out: abrir un panel en ventana separada
- [ ] Panel de notas rápidas independiente de Obsidian (markdown local)

### Terminal
- [ ] Múltiples tabs de terminal (poder tener 2-3 sesiones abiertas)
- [ ] Nombre/label por tab (ej: "ai-kitting", "trading")
- [ ] Split horizontal dentro del panel de terminal
- [ ] Historial de comandos recientes visible como sidebar lateral
- [ ] Detección automática de `activeDir` cuando el usuario hace `cd` en la terminal (parsear prompt)

### Proyectos
- [ ] Agrupar proyectos por stack / tecnología
- [ ] Pin de proyectos favoritos (aparecen siempre arriba)
- [ ] Última vez activo: registrar cuándo fue el último `cd` a ese proyecto
- [ ] Buscar proyectos anidados (subcarpetas del folder base, 2 niveles)
- [ ] Sync automático de `projectOverrides` al detectar `package.json` scripts
- [ ] Abrir en otro editor: configurar editor preferido (VS Code, Cursor, Zed, etc.)
- [ ] Vista compacta / lista en el panel lateral (sin git info, solo nombre + acciones)

### Dashboard de Proyectos
- [ ] Filtrar por stack (tabs: All / Node / Python / React / etc.)
- [ ] Ordenar por: última modificación / nombre / stack
- [ ] Estadísticas del proyecto: # de archivos, tamaño total
- [ ] Preview del README completo al hacer hover/click
- [ ] Indicador de si el proyecto tiene `.env` (seguridad)
- [ ] Link a repositorio remoto (leer del `git remote get-url origin`)

### Obsidian
- [ ] Selector de vault en la UI (no solo config.json)
- [ ] Soporte para crear la daily note si no existe
- [ ] Listar y navegar otras notas del vault desde el panel
- [ ] Renderizado básico de markdown (headers, bold, listas)

### Code Viewer
- [ ] Syntax highlighting real por extensión de archivo
- [ ] Breadcrumb de navegación (ruta dentro del proyecto)
- [ ] Buscar texto dentro del archivo abierto (Ctrl+F)
- [ ] Ver diff de git del archivo actual
- [ ] Línea activa resaltada al hacer click

---

## 🟢 IDEAS A FUTURO

### Nuevos Paneles
- [ ] **Panel de Métricas del Sistema** — CPU, RAM, disco, red en tiempo real (usando `top`/`vm_stat`/`df`)
- [ ] **Panel de Git** — status, branches, commits recientes, diff visual del proyecto activo
- [ ] **Panel de Tareas** — lista de TODOs local (markdown), integración con Linear / GitHub Issues
- [ ] **Panel de AI Chat** — Claude API con contexto del proyecto activo (leer archivos, responder sobre el código)
- [ ] **Panel de Logs** — tail -f de archivos de log, con filtros por nivel (ERROR, WARN, INFO)
- [ ] **Panel HTTP** — hacer requests rápidos (tipo Insomnia mini) contra localhost
- [ ] **Panel de Base de Datos** — conectar a SQLite/PostgreSQL local, ver tablas, correr queries

### Integraciones
- [ ] **GitHub** — ver PRs abiertos, issues asignados, actions status
- [ ] **Linear** — ver tickets en progreso
- [ ] **Calendario** — próximos eventos del día (Google Calendar / Apple Calendar via AppleScript)
- [ ] **Spotify** — control de música sin salir del HQ
- [ ] **Tiempo** — widget de clima

### Sistema de Workspaces / Scenes (DISEÑADO, pendiente implementar)

Cada workspace es un "modo" completo con su propio contexto. Ejemplos:
- **DEV** — terminal + proyectos + code viewer + git panel
- **CLASE** — Obsidian (notas) + panel de tareas + quizá herramientas offline
- **FOCUS** — solo terminal, sin distracciones
- **RESEARCH** — browser embed + notas + clipboard

**Qué guarda cada workspace:**
```json
{
  "id": "dev",
  "name": "DEV",
  "icon": "⌨",
  "accentColor": "#4da6ff",
  "panels": [
    { "id": "terminal", "col": "left", "visible": true },
    { "id": "projects", "col": "left", "visible": true },
    { "id": "codeviewer", "col": "right", "visible": true },
    { "id": "git", "col": "right", "visible": true }
  ],
  "leftWidthPct": 35,
  "defaultProject": "/Users/nick/Proyectos/blacksight",
  "obsidianFolder": "Daily Notes",
  "autoLaunch": []
}
```

**UX propuesta:**
- Tabs o pills en la topbar: `[DEV] [CLASE] [FOCUS] [+]`
- Switch entre workspaces: Cmd+1, Cmd+2, Cmd+3...
- Crear/editar workspace desde un modal (nombre, icono, qué paneles, color de acento)
- El workspace activo se guarda al cerrar y se restaura al abrir
- Transición animada al cambiar (fade + rerender de paneles)

**Guardado en:** `~/.nick-hq/workspaces.json`

### UX / Sistema
- [ ] Shortcuts de teclado globales para mostrar/ocultar la ventana (hotkey)
- [ ] Modo "focus": ocultar todos los paneles menos el terminal
- [ ] Temas de color (no solo azul): rojo, verde original, amber, morado
- [ ] Exportar/importar layout como archivo
- [ ] Backup automático de configuración a iCloud / Dropbox
- [ ] Notificaciones del sistema cuando un proceso termina (build exitoso, error, etc.)
- [ ] App icon y distribución como .dmg

### Terminal Avanzado
- [ ] Soporte para SSH sessions (conectar a servidores remotos)
- [ ] Integración con tmux para sesiones persistentes
- [ ] Recording de sesiones de terminal

---

## ⚙️ CONFIG PENDIENTE (manual por ahora)

Editar `~/.nick-hq/config.json` para:

```json
{
  "projectsFolder": "/Users/nicolasperalta/Documents/Proyectos",
  "obsidianVault": "NOMBRE_DE_TU_VAULT",
  "extraProjects": [],
  "projectOverrides": {
    "blacksight":     { "startCmd": "python main.py" },
    "polymarket-bot": { "startCmd": "python scanner.py" },
    "trading-bot":    { "startCmd": "python -m main" },
    "simulador-economia": { "startCmd": "npm run dev" }
  }
}
```
