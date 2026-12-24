import type { Metadata } from "next";
import { ThemeProvider } from "next-themes";
import DebugInitializer from "@/components/DebugInitializer";
import ThemeRuntime from "@/components/ThemeRuntime";
import { themeVarsBootScript } from "@/lib/theme-store";
import localFont from "next/font/local";
import "./globals.css";
import { THEME_IDS, THEME_STORAGE_KEY, accentBootScript } from "@/lib/theme";

// Self-hosted so builds never depend on fetching Google Fonts.
const newsreader = localFont({
  src: [
    { path: "./fonts/newsreader-latin.woff2", style: "normal", weight: "400 600" },
    { path: "./fonts/newsreader-latin-italic.woff2", style: "italic", weight: "400 600" },
  ],
  variable: "--font-newsreader",
  display: "swap",
});
const inter = localFont({
  src: [{ path: "./fonts/inter-latin.woff2", style: "normal", weight: "400 700" }],
  variable: "--font-inter",
  display: "swap",
});
const plexMono = localFont({
  src: [
    { path: "./fonts/plexmono-500.woff2", style: "normal", weight: "500" },
    { path: "./fonts/plexmono-600.woff2", style: "normal", weight: "600" },
  ],
  variable: "--font-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Roleplay Studio",
  description: "AI-powered roleplay chat with multiple LLM providers and character import",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${newsreader.variable} ${inter.variable} ${plexMono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: accentBootScript() }} />
        <script dangerouslySetInnerHTML={{ __html: themeVarsBootScript }} />
      </head>
      <body
        className="antialiased font-sans bg-page"
        style={{ fontFamily: 'var(--font-sans)' }}
      >
        <ThemeProvider
          attribute="class"
          themes={THEME_IDS}
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
          storageKey={THEME_STORAGE_KEY}
        >
          <DebugInitializer />
          <ThemeRuntime />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
