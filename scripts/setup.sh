#!/usr/bin/env bash
set -euo pipefail

# ─── COPP Developer Setup ─────────────────────────────────────
# Detects your distro and installs everything needed.
#
# Usage:
#   ./scripts/setup.sh        # Full setup (UI dev + Tauri overlay)
#   ./scripts/setup.sh --ui   # UI development only (no Rust/Tauri)
# ──────────────────────────────────────────────────────────────

UI_ONLY=false
if [[ "${1:-}" == "--ui" ]]; then
  UI_ONLY=true
fi

RED='\033[0;31m'
GREEN='\033[0;32m'
CYAN='\033[0;36m'
NC='\033[0m'

info()  { echo -e "${CYAN}[INFO]${NC} $1"; }
ok()    { echo -e "${GREEN}[OK]${NC} $1"; }
err()   { echo -e "${RED}[ERROR]${NC} $1"; exit 1; }

# ─── Detect distro ────────────────────────────────────────────
detect_distro() {
  if [ -f /etc/os-release ]; then
    . /etc/os-release
    echo "$ID"
  else
    echo "unknown"
  fi
}

DISTRO=$(detect_distro)
info "Detected distro: $DISTRO"

# ─── Install Node.js if missing ───────────────────────────────
install_node() {
  if command -v node &>/dev/null; then
    ok "Node.js $(node --version) already installed"
    return
  fi
  info "Installing Node.js..."
  case "$DISTRO" in
    arch|manjaro|endeavouros)
      sudo pacman -S --noconfirm nodejs npm ;;
    ubuntu|debian|pop|linuxmint)
      curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
      sudo apt-get install -y nodejs ;;
    fedora|rhel|centos)
      sudo dnf install -y nodejs npm ;;
    *)
      err "Unknown distro. Install Node.js 18+ manually: https://nodejs.org" ;;
  esac
  ok "Node.js installed"
}

# ─── Install Rust if missing ──────────────────────────────────
install_rust() {
  if command -v cargo &>/dev/null; then
    ok "Rust $(rustc --version | cut -d' ' -f2) already installed"
    return
  fi
  info "Installing Rust via rustup..."
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
  source "$HOME/.cargo/env"
  ok "Rust installed"
}

# ─── Install Tauri system dependencies ────────────────────────
install_tauri_deps() {
  info "Installing Tauri system dependencies..."
  case "$DISTRO" in
    arch|manjaro|endeavouros)
      sudo pacman -S --noconfirm --needed \
        webkit2gtk-4.1 gtk3 libappindicator-gtk3 librsvg ;;
    ubuntu|debian|pop|linuxmint)
      sudo apt-get update
      sudo apt-get install -y \
        libwebkit2gtk-4.1-dev libgtk-3-dev libappindicator3-dev \
        librsvg2-dev patchelf build-essential curl wget ;;
    fedora|rhel|centos)
      sudo dnf install -y \
        webkit2gtk4.1-devel gtk3-devel libappindicator-gtk3-devel \
        librsvg2-devel ;;
    *)
      err "Unknown distro. See https://v2.tauri.app/start/prerequisites/#linux" ;;
  esac
  ok "Tauri system deps installed"
}

# ─── Setup UI (npm install) ───────────────────────────────────
setup_ui() {
  SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
  PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
  UI_DIR="$PROJECT_DIR/ui"

  if [ ! -d "$UI_DIR" ]; then
    err "ui/ directory not found at $UI_DIR"
  fi

  info "Installing UI dependencies..."
  cd "$UI_DIR"
  npm install
  ok "UI dependencies installed"
}

# ─── Main ─────────────────────────────────────────────────────
echo ""
echo "  ┌─────────────────────────────────────┐"
echo "  │   COPP — Developer Environment Setup │"
if $UI_ONLY; then
echo "  │   Mode: UI development only          │"
else
echo "  │   Mode: Full (UI + Tauri overlay)    │"
fi
echo "  └─────────────────────────────────────┘"
echo ""

install_node

if ! $UI_ONLY; then
  install_rust
  install_tauri_deps
fi

setup_ui

echo ""
echo "  ┌─────────────────────────────────────────────────────┐"
echo "  │   Setup complete!                                    │"
echo "  │                                                      │"
echo "  │   UI development (hot reload in browser):            │"
echo "  │     cd ui && npm run dev                             │"
echo "  │     → http://localhost:3000                          │"
echo "  │                                                      │"
if ! $UI_ONLY; then
echo "  │   Tauri overlay (native desktop):                    │"
echo "  │     cd ui && npm run tauri:dev                       │"
echo "  │     → Ctrl+Space to toggle                          │"
echo "  │                                                      │"
fi
echo "  └─────────────────────────────────────────────────────┘"
echo ""
