import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import Script from "next/script";
import { OnlineAnalytics } from "@/components/OnlineAnalytics";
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
    default: "Chessley | Local-First Chess Game Analyzer",
    template: "%s | Chessley",
  },
  description:
    "Free local-first Chess Game Analyzer with Stockfish 19, Classification V2, an interactive Coach Tutor, Blunder Lab drills, and an offline Game Library.",
  robots: {
    index: true,
    follow: true,
  },
  alternates: {
    canonical: "/",
  },
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.NEXT_PUBLIC_BING_VERIFICATION
      ? { "msvalidate.01": process.env.NEXT_PUBLIC_BING_VERIFICATION }
      : undefined,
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

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      name: "Chessley",
      applicationCategory: "GameApplication",
      operatingSystem: "Web, Windows",
      url: "https://chessly-psi.vercel.app",
      description:
        "Free, open-source, local-first Chess Game Analyzer powered by Stockfish 19, Classification V2, Win% accuracy, Coach Tutor moods, and Blunder Lab drills.",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
      },
    },
    {
      "@type": "FAQPage",
      mainEntity: [
        {
          "@type": "Question",
          name: "How does Chessley analyze chess games without subscriptions?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Chessley runs Stockfish 19 either natively on your local machine or via a bundled single-threaded WebAssembly worker (Stockfish 19 Lite) directly inside your browser, storing analyzed games locally in IndexedDB.",
          },
        },
        {
          "@type": "Question",
          name: "How are Accuracy % and Classification V2 calculated?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Stockfish centipawns and forced-mate scores are converted into Win Probability via a logistic curve, then scored by Expected Points loss across all 11 Classification V2 tiers including Brilliant (!!), Great (!), Tricky (!?), Miss, and Blunder (??).",
          },
        },
        {
          "@type": "Question",
          name: "What is the Chessley Blunder Lab?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Blunder Lab groups mistakes and blunders by game phase and tactical motif (such as Hanging Piece, Fork/Double Attack, or Allows Forced Mate) so you can replay refutations or practice finding Stockfish's best move interactively.",
          },
        },
      ],
    },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const rawGaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() || "";
  const gaId = /^G-[A-Z0-9]+$/i.test(rawGaId) ? rawGaId : "";

  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans text-slate-900 selection:bg-blue-100 selection:text-blue-900">
        {children}
        <OnlineAnalytics />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
        />
        {gaId && (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
              strategy="afterInteractive"
            />
            <Script id="chessley-ga4" strategy="afterInteractive">
              {`window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', '${gaId}');`}
            </Script>
          </>
        )}
      </body>
    </html>
  );
}
