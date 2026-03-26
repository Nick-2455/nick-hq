# Setup

## 1. Instalar dependencias
```
npm install
```

## 2. Instalar Obsidian Local REST API
1. Abre Obsidian
2. Settings (Cmd+,) → Community plugins → Turn off Safe Mode
3. Browse → buscar "Local REST API" → Install → Enable
4. El plugin corre en puerto 27123 por default

## 3. Ajustar paths de proyectos (opcional)
Edita en `renderer/app.js` la sección `PROJECTS` y actualiza
los `path` de cada proyecto a tus rutas reales.

## 4. Correr
```
npm start
```
