import { UndoToast } from "@/components/ui/UndoToast";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Suspense } from "react";
import { BottomTabBar } from "@/components/nav/BottomTabBar";
import { Footer } from "@/components/nav/Footer";
import { TopNav } from "@/components/nav/TopNav";
import { PrefsSync } from "@/components/profile/PrefsSync";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/config/site";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  metadataBase: new URL(SITE_URL),
  openGraph: { siteName: SITE_NAME, type: "website", locale: "en_KE" },
  twitter: { card: "summary_large_image" },
  // Personal site: keep search engines out (with robots.txt disallow-all).
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export const viewport: Viewport = {
  themeColor: "#191A23",
  colorScheme: "dark",
};

export default function RootLayout({ children, modal }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} antialiased`}>
      <body className="min-h-svh font-sans">
        <a
          href="#main"
          className="sr-only z-50 rounded bg-accent px-3 py-2 font-semibold text-on-accent focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to content
        </a>
        {/* The navs read the pathname, which streams in on dynamic routes (Cache Components). */}
        <Suspense fallback={null}>
          <PrefsSync />
          <TopNav />
        </Suspense>
        <main id="main">{children}</main>
        {/* Title detail modal (app/@modal/(.)title/[slug]): over the page, with its own URL. */}
        {modal}
        <Footer />
        <Suspense fallback={null}>
          <BottomTabBar />
        </Suspense>
        <UndoToast />
      </body>
    </html>
  );
}
