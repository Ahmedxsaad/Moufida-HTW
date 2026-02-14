import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "COPP — AI File Explorer",
  description: "NVIDIA-inspired overlay with AI-powered file management",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="bg-transparent dark">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-transparent text-white overflow-hidden w-screen h-screen`}
      >
        {children}
      </body>
    </html>
  );
}
