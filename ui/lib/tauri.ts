"use client";

import { useEffect, useCallback, useRef } from "react";

/**
 * Hook that calls Tauri's set_ignore_cursor_events command.
 * 
 * By default the entire overlay is click-through (ignore = true).
 * When the mouse enters a HUD element, we set ignore = false so
 * the user can interact. When leaving, we set it back to true so
 * clicks pass through to the desktop.
 * 
 * Usage: attach onMouseEnter={enableCursor} and onMouseLeave={disableCursor}
 * to every interactive HUD container.
 */
export function useClickThrough() {
  const tauriInvoke = useRef<typeof import("@tauri-apps/api/core").invoke | null>(null);

  useEffect(() => {
    // Dynamically import so it doesn't break in browser dev mode
    import("@tauri-apps/api/core")
      .then((mod) => {
        tauriInvoke.current = mod.invoke;
      })
      .catch(() => {
        // Not running in Tauri — ignore
      });
  }, []);

  const setIgnoreCursor = useCallback((ignore: boolean) => {
    tauriInvoke.current?.("set_ignore_cursor", { ignore }).catch(() => {});
  }, []);

  const enableCursor = useCallback(() => setIgnoreCursor(false), [setIgnoreCursor]);
  const disableCursor = useCallback(() => setIgnoreCursor(true), [setIgnoreCursor]);

  return { enableCursor, disableCursor, setIgnoreCursor };
}

/**
 * Calls hide_overlay to hide the window (keeps running in background).
 */
export function useHideOverlay() {
  const tauriInvoke = useRef<typeof import("@tauri-apps/api/core").invoke | null>(null);

  useEffect(() => {
    import("@tauri-apps/api/core")
      .then((mod) => {
        tauriInvoke.current = mod.invoke;
      })
      .catch(() => {});
  }, []);

  const hideOverlay = useCallback(() => {
    tauriInvoke.current?.("hide_overlay").catch(() => {});
  }, []);

  return hideOverlay;
}

export async function updateOverlayShortcuts(shortcuts: string[]): Promise<string[]> {
  try {
    const mod = await import("@tauri-apps/api/core");
    const result = await mod.invoke<string[]>("set_overlay_shortcuts", { shortcuts });
    return result;
  } catch {
    return [];
  }
}
