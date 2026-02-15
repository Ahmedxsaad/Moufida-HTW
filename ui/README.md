# UI (Next.js + Tauri)

Desktop overlay frontend and install/deployment web surface.

## Responsibilities

- Render the overlay shell and panels (graph, files, copilot, organisation, settings, digest).
- Integrate backend APIs and websocket events.
- Provide Tauri-native behavior (hotkeys, overlay window control, mic recording bridge).
- Serve install/download experience for web users.

## Runtime modes

- **Web dev mode**: Next.js app on `3000`
- **Desktop mode**: Tauri wrapper + Next frontend

## Hosted install website

- https://medtech.ahmedxsaad.me

## Setup

```bash
cd ui
npm install
```

Run web mode:

```bash
npm run dev
```

Run desktop overlay:

```bash
npm run tauri:dev
```

Build production artifacts:

```bash
npm run build
npm run tauri:build
```

## Scripts

From `package.json`:

- `npm run dev`
- `npm run build`
- `npm run start`
- `npm run lint`
- `npm run tauri:dev`
- `npm run tauri:build`
- `npm run cf:build`
- `npm run cf:deploy`
- `npm run cf:dev`
- `npm run smoke:overlay`

## Tauri integration

The Rust side (`src-tauri/src/lib.rs`) provides commands for:

- Overlay visibility/click-through control.
- Global shortcut registration and runtime updates.
- Microphone recording start/stop and audio return.

## Backend dependencies

Expected local endpoints:

- Retrieval: `http://localhost:8100`
- Organisation: `http://localhost:8200`
- Copilot: `http://localhost:8300`
- Search: `http://localhost:8400`
- Knowledge gap (if used from UI): `http://localhost:8000`

## Notes

- Browser mode intentionally routes toward install UX for non-Tauri contexts.
- Linux desktop mode requires Tauri/WebKitGTK prerequisites (see `scripts/setup.sh`).
