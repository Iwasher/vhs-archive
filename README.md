# VHS Archive — 3D Interactive Library & Local File Manager

A standalone Windows desktop application (Electron + React + Three.js + GSAP) inspired by minimalist cinema archive galleries (`discarchive.art`), presenting local media files, executables, ROMs, and folders inside tactile, hollow 3D VHS cases with interactive unboxing animations.

![VHS Archive 3D Inspection View](docs/preview.png)

## Download

Go to the **[Releases](https://github.com/Iwasher/vhs-archive/releases)** page and grab the latest release:

- **`VHS-Archive-1.4.0-x64-Portable.exe`** — Standalone portable app (double-click to run, no install required).
- **`VHS-Archive-1.4.0-x64-Setup.exe`** — Full Windows installer with Start Menu & desktop shortcuts.
- **Source code (`zip` / `tar.gz`)** — Full source archive if you want to run or modify it locally.
- **AI Zip Pack Format:** See [`AI_ZIP_FORMAT.md`](AI_ZIP_FORMAT.md) to import custom VHS packs (covers, logo decal, album stills, summary, IMDb, trailer & links) in one `.zip`.

> **Note on Windows SmartScreen:** Because release builds are unsigned, Windows may display *"Windows protected your PC"* on first launch. Click **More info → Run anyway** if you trust the build, or build it yourself from source below.

## Features

- **Minimalist Dark-Gallery Shelf (Browse Mode)**
  - Matte dark gallery aesthetic (`#121212`), customizable top-center brand logo (PNG/SVG or styled text), hairline filter tabs, centered serif metadata stack, and subtle arrow navigation.
  - Smooth vertical-wheel-to-horizontal scrolling with inertia/damping (`lerp`), click-and-drag scrubbing, keyboard Left/Right navigation, and subtle mouse parallax.
  - Active hero tape slides forward, rotates dynamically to reveal the front cover, and subtly peeks the black VHS cassette out of slipcases.

- **Hollow 3D VHS Inspection & Unboxing Stage**
  - Physically accurate VHS proportions (~104mm × 188mm × 25mm), constructed from hollow multi-panel geometry (never solid cubes).
  - **3 Selectable Case Styles with Unique GSAP Animations:**
    1. **Cardboard Slipcase** — Hollow 5-sided matte sleeve with kraft interior lining; cassette slides out cleanly.
    2. **Plastic Clamshell Case** — Hinged two-piece glossy library case; cover swings open 180°.
    3. **Collector's Rigid Box** — Two-part telescoping box; outer lid lifts straight off.
  - **Detailed 3D VHS Cassette:** Matte black ABS shell, recessed clear acrylic reel windows with spinning white toothed spools and magnetic oxide tape pancakes, front adhesive sticker label, edge spine label, hinged magnetic tape flap, and molded rear screw bosses.
  - **Tactile Camera Controls:** 360° damped `OrbitControls`, free zoom, plus smart GSAP zoom presets (`Front`, `Back`, `Spine`, `Cassette`, `Both`). Textures use max WebGL `anisotropy` for razor-sharp small print.

- **Local File Manager & Launcher**
  - Link any VHS tape to a local file or folder via native Windows file dialogs.
  - Safe Electron `contextBridge` / IPC integration for `shell.openPath` (with optional cassette play animation) and `shell.showItemInFolder`.
  - Metadata stored locally in `database.json` inside Electron's `app.getPath('userData')` with all uploaded artwork saved inside `assets/` and served securely via a custom `vhs-asset://` protocol.

- **Built-In Upload & Customization Studio**
  - Drag-and-drop image uploaders with live previews for Front Cover, Back Cover, Spine, Cassette Face Label, and Cassette Edge Label.
  - Crisp automatic procedural canvas fallbacks whenever a side is skipped.
  - Global Settings modal for custom header logo, brand text, category CRUD/reordering, sleeve wear level, and full library folder backup export/import.

## Quick Start (Development)

Requires **Node.js 20 or 22 LTS**.

```bash
git clone https://github.com/Iwasher/vhs-archive.git
cd vhs-archive
npm install
npm run dev
```

*(If npm 12+ prompts that install scripts for `electron` or `esbuild` were blocked, run `npm install-scripts approve electron esbuild && npm rebuild electron esbuild`.)*

## Build Windows `.exe` Locally

```bash
npm run typecheck
npm run build:win

# Or build a single target:
npm run build:win:nsis
npm run build:win:portable
```

Outputs are written to `release/`.

## Project Structure

```
vhs-archive/
├── .github/workflows/
│   └── build-windows.yml       # Automated Windows .exe build & release upload
├── electron/
│   ├── main.ts                 # Electron main process, vhs-asset:// protocol, IPC handlers
│   ├── preload.ts              # Safe contextBridge exposing window.vhsApi
│   ├── storage.ts              # Local JSON DB, assets directory & folder backup/restore
│   └── types.ts                # Shared Electron DB types
├── src/
│   ├── components/
│   │   ├── three/
│   │   │   ├── CassetteModel.tsx
│   │   │   ├── VhsCaseModel.tsx
│   │   │   ├── ShelfScene.tsx
│   │   │   ├── InspectionStage.tsx
│   │   │   └── StudioLighting.tsx
│   │   ├── ui/
│   │   │   ├── Header.tsx
│   │   │   ├── FilterBar.tsx
│   │   │   ├── MetadataBar.tsx
│   │   │   ├── Footer.tsx
│   │   │   ├── InspectionHud.tsx
│   │   │   ├── AddEditModal.tsx
│   │   │   ├── SettingsModal.tsx
│   │   │   └── LibraryDrawer.tsx
│   │   └── ErrorBoundary.tsx
│   ├── data/
│   │   └── sampleLibrary.ts    # 6 pre-loaded classic cinema sample tapes
│   ├── types/
│   │   └── vhs.ts
│   ├── utils/
│   │   ├── proceduralTextures.ts
│   │   ├── textureCache.ts
│   │   └── storageBridge.ts
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
├── build/icon.svg
├── docs/preview.png
├── electron-builder.yml
├── index.html
├── package.json
├── tailwind.config.js
├── tsconfig.json
├── tsconfig.electron.json
└── vite.config.ts
```

## License

MIT
