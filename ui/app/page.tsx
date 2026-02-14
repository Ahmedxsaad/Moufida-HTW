"use client";

import dynamic from "next/dynamic";

const OverlayShell = dynamic(() => import("@/components/OverlayShell"), {
  ssr: false,
});

export default function Home() {
  return <OverlayShell />;
}
