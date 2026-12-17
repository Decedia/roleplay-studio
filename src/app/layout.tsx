import type { Metadata } from "next";
import { ThemeProvider } from "next-themes";
import DebugInitializer from "@/components/DebugInitializer";
import localFont from "next/font/local";
import "./globals.css";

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
      <body
        className="antialiased font-sans bg-page"
        style={{ fontFamily: 'var(--font-sans)' }}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem={false}
          disableTransitionOnChange={false}
          storageKey="theme-preference"
        >
          <DebugInitializer />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
