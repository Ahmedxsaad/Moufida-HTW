# COPP Desktop UI

**Transparent overlay interface** for the COPP (Cognitive Organization & Processing Platform) built with Next.js, React, and Tauri.

---

## 🌟 Overview

The COPP UI is a desktop application that provides a seamless, always-accessible interface to your knowledge base. It runs as a **transparent overlay** on top of your existing workflow, allowing you to search, organize, and visualize your content without switching contexts.

### Key Features

✅ **Transparent Overlay** – Tauri-powered desktop app with customizable transparency  
✅ **Graph Visualization** – Interactive similarity graph using Sigma.js with force-directed layout  
✅ **Semantic Search** – Search across all your content with LLM-powered explanations  
✅ **File Management** – Browse and preview your organized files  
✅ **Agent Panel** – Chat with AI agents for intelligent file organization  
✅ **Weekly Digest** – AI-generated summaries of your knowledge base activity  
✅ **Bottom HUD** – Quick access to all features via docked interface  
✅ **Web Fallback** – Automatically redirects to installation page when not in Tauri

---

## 🏗️ Architecture

```
ui/
├── app/                          # Next.js App Router
│   ├── page.tsx                  # Main overlay interface
│   ├── layout.tsx                # Root layout with global styles
│   ├── globals.css               # Tailwind + custom styles
│   ├── favicon.ico               # App icon
│   └── install/                  # Installation page (web fallback)
│       └── page.tsx
├── components/                   # React Components
│   ├── OverlayShell.tsx         # Main overlay container
│   ├── Dock.tsx                 # Bottom HUD with feature toggles
│   ├── GraphPanel.tsx           # Sigma.js graph visualization
│   ├── FilesPanel.tsx           # File browser with preview
│   ├── AgentsPanel.tsx          # AI chat interface
│   ├── CopilotPanel.tsx         # Copilot interactions
│   ├── DigestPanel.tsx          # Weekly digest viewer
│   ├── SettingsPanel.tsx        # App settings
│   ├── FilePreview.tsx          # Multi-format file preview
│   └── BottomHUD.tsx            # HUD implementation
├── lib/                          # Core Libraries
│   ├── api.ts                   # Backend API client
│   ├── store.ts                 # Zustand state management
│   ├── ws.ts                    # WebSocket client
│   ├── tauri.ts                 # Tauri IPC helpers
│   └── types.ts                 # TypeScript types
├── src-tauri/                    # Rust Tauri Backend
│   ├── src/
│   │   ├── main.rs              # Tauri app entry point
│   │   └── lib.rs               # Command handlers
│   ├── Cargo.toml               # Rust dependencies
│   ├── tauri.conf.json          # Tauri configuration
│   ├── capabilities/            # Security permissions
│   └── icons/                   # App icons (all platforms)
├── public/                       # Static Assets
│   ├── file.svg
│   ├── globe.svg
│   ├── next.svg
│   ├── vercel.svg
│   └── window.svg
├── worker/                       # Cloudflare Worker (optional)
│   └── index.ts                 # Edge deployment
├── package.json                 # Node.js dependencies
├── tsconfig.json                # TypeScript configuration
├── next.config.ts               # Next.js configuration
├── postcss.config.mjs           # PostCSS for Tailwind
├── eslint.config.mjs            # ESLint rules
└── wrangler.toml                # Cloudflare config

```

---

## 🚀 Getting Started

### Prerequisites

- **Node.js 18+** and **npm**
- **Rust** (for Tauri) – Install from [rustup.rs](https://rustup.rs/)
- **Backend Services** – Retrieval, Search, Organisation, and Knowledge Gap services running

### Development Mode

#### Option 1: Tauri Desktop App (Recommended)

```bash
cd ui
npm install
npm run tauri:dev
```

This will:
1. Start the Next.js dev server
2. Build the Rust backend
3. Launch the transparent overlay application

#### Option 2: Web Browser (Development)

```bash
cd ui
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000). You'll be redirected to `/install` since Tauri APIs are not available in the browser.

### Production Build

#### Desktop Application

```bash
cd ui
npm run tauri:build
```

Outputs platform-specific installers in `src-tauri/target/release/bundle/`:
- **macOS**: `.dmg`, `.app`
- **Windows**: `.exe`, `.msi`
- **Linux**: `.AppImage`, `.deb`

#### Web Deployment (Cloudflare)

```bash
cd ui
npm run cf:deploy
```

---

## 🎨 UI Components

### OverlayShell
Main container that manages panel visibility and routing.

**Features:**
- Transparent background support
- Panel state management
- Smooth animations
- Keyboard shortcuts

### Dock (Bottom HUD)
Quick-access toolbar for all features.

**Buttons:**
- 🔍 Search Panel
- 📊 Graph Panel
- 📁 Files Panel
- 🤖 Agents Panel
- 📰 Digest Panel
- ⚙️ Settings Panel

### GraphPanel
Interactive force-directed graph visualization.

**Features:**
- Sigma.js renderer
- ForceAtlas2 layout
- Node colors by modality (image=blue, text=green, pdf=orange)
- Click to view node details
- Zoom and pan controls

### FilesPanel
File browser with multi-format preview.

**Supported Formats:**
- Images (PNG, JPG, GIF, WebP)
- Text (TXT, MD)
- PDFs (inline viewer)
- Audio (inline player)
- Video (inline player)
- DOCX (text extraction preview)

### AgentsPanel
Chat interface for AI-powered organization.

**Capabilities:**
- Natural language file organization
- Query understanding and reformulation
- Dry-run previews
- Confirmation workflows

### DigestPanel
Weekly AI-generated summaries of knowledge base activity.

**Contents:**
- Top topics
- Most connected files
- Knowledge gaps identified
- Activity timeline

---

## 🔧 Configuration

### Tauri Configuration (`src-tauri/tauri.conf.json`)

```json
{
  "windows": [{
    "title": "COPP",
    "width": 1200,
    "height": 800,
    "transparent": true,
    "decorations": false,
    "alwaysOnTop": true
  }]
}
```

### Backend API URLs (`lib/api.ts`)

```typescript
const API_BASE = {
  retrieval: 'http://localhost:8100',
  search: 'http://localhost:8400',
  organisation: 'http://localhost:8200',
  knowledgeGap: 'http://localhost:8000'
}
```

Update these to match your backend service URLs.

---

## 📦 State Management

Uses **Zustand** for global state:

```typescript
// lib/store.ts
interface AppState {
  // Panel visibility
  searchOpen: boolean;
  graphOpen: boolean;
  filesOpen: boolean;
  
  // Data
  graph: GraphData | null;
  selectedNode: Node | null;
  searchResults: SearchResult[];
  
  // Actions
  toggleSearch: () => void;
  setGraph: (graph: GraphData) => void;
  selectNode: (node: Node) => void;
}
```

---

## 🎯 API Integration

### Example: Search

```typescript
import { search } from '@/lib/api';

const results = await search({
  query: "machine learning papers",
  limit: 10,
  file_type: "pdf"
});
```

### Example: Fetch Graph

```typescript
import { fetchGraph } from '@/lib/api';

const graph = await fetchGraph();
// Returns: { nodes: [...], edges: [...] }
```

### Example: Organize Files

```typescript
import { organizeFiles } from '@/lib/api';

const result = await organizeFiles({
  directory: "/path/to/files",
  query: "organize by topic",
  dry_run: true
});
```

---

## 🎨 Styling

Uses **TailwindCSS 4** with custom configuration:

```css
/* app/globals.css */
:root {
  --background: #0a0a0a;
  --foreground: #ededed;
  --primary: #3b82f6;
  --secondary: #8b5cf6;
}
```

**Dark mode by default** with glassmorphism effects for overlay panels.

---

## 🔐 Security

Tauri provides built-in security features:

- **IPC whitelist** – Only allowed commands can be called
- **CSP headers** – Content Security Policy enforcement
- **Capability system** – Fine-grained permission control
- **No eval()** – No dynamic code execution

See `src-tauri/capabilities/` for permission definitions.

---

## 🧪 Development Scripts

```bash
# Development
npm run dev              # Next.js dev server (web)
npm run tauri:dev        # Tauri desktop app (recommended)

# Build
npm run build            # Next.js production build
npm run tauri:build      # Desktop app installer

# Cloudflare
npm run cf:build         # Build for edge deployment
npm run cf:deploy        # Deploy to Cloudflare Pages
npm run cf:dev           # Local Cloudflare dev server

# Testing
npm run smoke:overlay    # Run smoke tests (bash script)

# Linting
npm run lint             # ESLint check
```

---

## 🐛 Troubleshooting

### Tauri App Won't Start

1. **Check Rust installation:**
   ```bash
   rustc --version
   cargo --version
   ```

2. **Clear build cache:**
   ```bash
   rm -rf src-tauri/target
   npm run tauri:dev
   ```

### Backend Connection Errors

1. **Verify services are running:**
   ```bash
   curl http://localhost:8100/api/status  # Retrieval
   curl http://localhost:8400/api/status  # Search
   curl http://localhost:8200/api/status  # Organisation
   curl http://localhost:8000/api/status  # Knowledge Gap
   ```

2. **Check CORS configuration** in backend services

### Graph Not Rendering

1. **Check browser console** for Sigma.js errors
2. **Verify graph data format** from backend
3. **Clear browser cache** and reload

---

## 🚀 Deployment

### Desktop Distribution

After running `npm run tauri:build`, distribute the installer from `src-tauri/target/release/bundle/`.

**Auto-update** can be configured in `tauri.conf.json`:

```json
{
  "updater": {
    "active": true,
    "endpoints": ["https://releases.example.com/{{target}}/{{current_version}}"],
    "pubkey": "YOUR_PUBLIC_KEY"
  }
}
```

### Web Deployment

The UI can run as a progressive web app:

```bash
npm run cf:deploy
```

Deploys to Cloudflare Pages with edge functions.

---

## 📚 Learn More

- **[Next.js Documentation](https://nextjs.org/docs)** – App Router, Server Components
- **[Tauri Documentation](https://v2.tauri.app/)** – Rust backend, IPC, security
- **[Sigma.js](https://www.sigmajs.org/)** – Graph visualization
- **[Zustand](https://zustand-demo.pmnd.rs/)** – State management
- **[TailwindCSS](https://tailwindcss.com/)** – Utility-first CSS

---

## 🤝 Contributing

When adding new features:

1. **Add TypeScript types** in `lib/types.ts`
2. **Create reusable components** in `components/`
3. **Update state management** in `lib/store.ts`
4. **Add API methods** in `lib/api.ts`
5. **Test in both web and Tauri** modes

---

## 📄 License

Part of the AI-Minds-HTW project at HTW Berlin.

---

**Built with ❤️ using Next.js 16, React 19, and Tauri 2**
