import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "COPP — AI Operating System",
  description: "Local-first AI overlay HUD",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="bg-transparent">
      <body className="bg-transparent antialiased overflow-hidden w-screen h-screen">
        {children}
      </body>
    </html>
  );
}
