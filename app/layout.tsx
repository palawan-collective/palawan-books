import type { Metadata } from "next";
import { Geist, Geist_Mono, Playfair_Display } from "next/font/google";
import { SessionProvider } from "next-auth/react";
import { RootProvider } from "fumadocs-ui/provider/next";
import { Toaster } from "sonner";
import { ThemeProvider } from "@/components/shared/theme-provider";
import { APP_NAME, APP_URL } from "@/config/brand";
import "fumadocs-ui/style.css";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const playfairDisplay = Playfair_Display({
  variable: "--font-display",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: `${APP_NAME} · BIR-Compliant Accounting for Philippine Businesses`,
    template: `%s · ${APP_NAME}`,
  },
  description:
    "BIR-compliant accounting for Philippine small businesses: track sales and expenses, issue sequential invoices, and generate Sales Books, Purchase Books and 2550Q data in one click.",
  metadataBase: new URL(APP_URL),
  keywords: [
    "Philippine accounting software",
    "BIR compliant accounting",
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
    title: `${APP_NAME} · BIR-Compliant Accounting for Philippine Businesses`,
    description:
      "Track sales and expenses, issue BIR-sequenced invoices, and generate Sales Books, Purchase Books and 2550Q data. Accounting clarity for Philippine MSMEs.",
    images: [
      {
        url: "/og.jpg",
        width: 1200,
        height: 630,
        alt: `${APP_NAME} — BIR-compliant accounting for Philippine businesses`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${APP_NAME} · BIR-Compliant Accounting for Philippine Businesses`,
    description:
      "Track sales and expenses, issue BIR-sequenced invoices, and generate Sales Books, Purchase Books and 2550Q data. Accounting clarity for Philippine MSMEs.",
    images: [
      {
        url: "/og.jpg",
        width: 1200,
        height: 630,
        alt: `${APP_NAME} — BIR-compliant accounting for Philippine businesses`,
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
