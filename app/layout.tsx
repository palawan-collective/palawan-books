import type { Metadata } from "next";
import localFont from "next/font/local";
import { SessionProvider } from "next-auth/react";
import { RootProvider } from "fumadocs-ui/provider/next";
import { Toaster } from "sonner";
import { ThemeProvider } from "@/components/shared/theme-provider";
import { APP_NAME, APP_URL } from "@/config/brand";
import "fumadocs-ui/style.css";
import "./globals.css";

// Fonts are vendored as .woff2 files in ./fonts so `next build` never reaches
// out to fonts.googleapis.com — a self-hosted / offline Docker build must not
// depend on Google's CDN being reachable.
const geistSans = localFont({
  src: [
    { path: "./fonts/Geist-Regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/Geist-Medium.woff2", weight: "500", style: "normal" },
    { path: "./fonts/Geist-SemiBold.woff2", weight: "600", style: "normal" },
    { path: "./fonts/Geist-Bold.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-geist-sans",
  display: "swap",
  fallback: ["system-ui", "Segoe UI", "sans-serif"],
});

const geistMono = localFont({
  src: [
    { path: "./fonts/GeistMono-Regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/GeistMono-Medium.woff2", weight: "500", style: "normal" },
  ],
  variable: "--font-geist-mono",
  display: "swap",
  fallback: ["ui-monospace", "SFMono-Regular", "monospace"],
});

const playfairDisplay = localFont({
  src: [
    { path: "./fonts/PlayfairDisplay-SemiBold.woff2", weight: "600", style: "normal" },
    { path: "./fonts/PlayfairDisplay-Bold.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-display",
  display: "swap",
  fallback: ["Georgia", "serif"],
});

export const metadata: Metadata = {
  title: {
    default: `${APP_NAME} · BIR-Preparation Accounting for Philippine Businesses`,
    template: `%s · ${APP_NAME}`,
  },
  description:
    "BIR-preparation accounting for Philippine small businesses: track sales and expenses, create sequential invoices for your records, and generate Sales Books, Purchase Books and 2550Q data in one click.",
  metadataBase: new URL(APP_URL),
  keywords: [
    "Philippine accounting software",
    "BIR preparation accounting",
    "BIR Form 2303",
    "Sales Book Philippines",
    "Purchase Book Philippines",
    "2550Q VAT return",
    "invoice software Philippines",
    "bookkeeping for small business Philippines",
    "VAT return Philippines",
    "percentage tax Philippines",
  ],
  authors: [{ name: APP_NAME, url: APP_URL }],
  creator: APP_NAME,
  openGraph: {
    type: "website",
    locale: "en_PH",
    url: APP_URL,
    siteName: APP_NAME,
    title: `${APP_NAME} · BIR-Preparation Accounting for Philippine Businesses`,
    description:
      "Track sales and expenses, generate invoices with sequential BIR-style numbers, and generate Sales Books, Purchase Books and 2550Q data. Accounting clarity for Philippine MSMEs.",
    images: [
      {
        url: "/og.jpg",
        width: 1200,
        height: 630,
        alt: `${APP_NAME} — BIR-preparation accounting for Philippine businesses`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${APP_NAME} · BIR-Preparation Accounting for Philippine Businesses`,
    description:
      "Track sales and expenses, generate invoices with sequential BIR-style numbers, and generate Sales Books, Purchase Books and 2550Q data. Accounting clarity for Philippine MSMEs.",
    images: [
      {
        url: "/og.jpg",
        width: 1200,
        height: 630,
        alt: `${APP_NAME} — BIR-preparation accounting for Philippine businesses`,
      },
    ],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  icons: {
    icon: "/logo-mark.png",
    apple: "/web-app-manifest-192x192.png",
  },
  manifest: "/manifest.json",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="scroll-smooth" suppressHydrationWarning>
      <head>
        <meta name="apple-mobile-web-app-title" content={APP_NAME} />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${playfairDisplay.variable} font-sans antialiased`}
      >
        <ThemeProvider>
          <RootProvider>
            <SessionProvider>{children}</SessionProvider>
          </RootProvider>
          <Toaster richColors position="bottom-right" />
        </ThemeProvider>
      </body>
    </html>
  );
}
