import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#0f172a",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL("https://chessly-psi.vercel.app"),
  title: {
    default: "Chessley — Local-First Chess Game Analyzer",
    template: "%s · Chessley",
  },
  description:
    "Free, open-source, local-first Chess Game Analyzer powered by Stockfish 19, Classification V2, an expressive Coach Tutor, Blunder Lab drills, and an offline IndexedDB Game Library.",
  robots: {
    index: true,
    follow: true,
  },
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    siteName: "Chessley",
    title: "Chessley — Local-First Chess Game Analyzer",
    description:
      "Review games with Stockfish 19 (native or offline WASM), all 11 Classification V2 badges, an interactive Coach Tutor, and dedicated Blunder Lab drills.",
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: "Chessley — Local-First Chess Game Analyzer",
    description:
      "Free, offline-first Stockfish 19 game analyzer with Classification V2, Coach Tutor moods, and Blunder Lab drills.",
  },
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { url: "/icons/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Chessley",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans text-slate-900 selection:bg-blue-100 selection:text-blue-900">
        {children}
      </body>
    </html>
  );
}
