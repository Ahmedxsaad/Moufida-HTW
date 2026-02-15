import type { Metadata } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
  weight: ["300", "400", "500", "600", "700"],
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-space",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Moufida — AI Workspace",
  description: "Secure, beautiful desktop AI workspace. Local-first privacy with enterprise-grade performance.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" style={{ background: 'transparent' }}>
      <body className={`${inter.variable} ${spaceGrotesk.variable} antialiased`} style={{ background: 'transparent' }}>
        {children}
      </body>
    </html>
  );
}
