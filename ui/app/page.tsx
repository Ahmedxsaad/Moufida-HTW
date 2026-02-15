"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";

const OverlayShell = dynamic(() => import("@/components/OverlayShell"), {
  ssr: false,
});

export default function Home() {
  const isTauri =
    typeof window !== "undefined" &&
    ("__TAURI__" in window || "__TAURI_INTERNALS__" in window);

  useEffect(() => {
    if (!isTauri) {
      window.location.replace("/install");
    }
  }, [isTauri]);

  // Custom cursor tracking for Tauri overlay
  useEffect(() => {
    if (!isTauri) return;

    const cursor = document.querySelector('.custom-cursor') as HTMLElement;
    if (!cursor) return;

    let mouseX = 0;
    let mouseY = 0;
    let cursorX = 0;
    let cursorY = 0;

    const handleMouseMove = (e: MouseEvent) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
    };

    const animateCursor = () => {
      cursorX += (mouseX - cursorX) * 0.2;
      cursorY += (mouseY - cursorY) * 0.2;

      cursor.style.left = `${cursorX}px`;
      cursor.style.top = `${cursorY}px`;

      requestAnimationFrame(animateCursor);
    };

    window.addEventListener('mousemove', handleMouseMove);
    animateCursor();

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
    };
  }, [isTauri]);

  if (isTauri) {
    return (
      <>
        <div className="custom-cursor" />
        <OverlayShell />
      </>
    );
  }

  return null;
}
