git clone <repo> && cd copp
./scripts/setup.sh --ui    # installs Node + npm deps only
cd ui && npm run dev        # hot reload at localhost:3000

./scripts/setup.sh          # installs Node + Rust + GTK/WebKit + npm deps
cd ui && npm run tauri:dev  