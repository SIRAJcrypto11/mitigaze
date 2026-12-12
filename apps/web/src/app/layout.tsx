import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import "maplibre-gl/dist/maplibre-gl.css";
import { AppProvider } from "@/lib/store";
import { AppShell } from "@/components/AppShell";

const geist = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex", display: "swap" });
const geistMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap" });

// SNIJaga ownership verification for mitigaze.pages.dev (public token; override with NEXT_PUBLIC_SNIJAGA_VERIFY_TOKEN)
const SNIJAGA_TOKEN = /^[0-9a-f]{32}$/i.test(process.env.NEXT_PUBLIC_SNIJAGA_VERIFY_TOKEN || "") ? String(process.env.NEXT_PUBLIC_SNIJAGA_VERIFY_TOKEN).toLowerCase() : "0c5f1f5056a96afc18e26073f2207752";

export const metadata: Metadata = {
  title: { default: "MitiGaze · Peta risiko banjir dan gempa live", template: "%s · MitiGaze" },
  description: "Peta live Indonesia: radar hujan, gempa BMKG, debit sungai GloFAS, citra Sentinel-1/2, dan laporan banjir warga.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/icon.svg", apple: "/icons/icon-192.png" },
  appleWebApp: { capable: true, title: "MitiGaze", statusBarStyle: "black-translucent" },
  other: { "snijaga-verify": SNIJAGA_TOKEN },
};

export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: dark)", color: "#0F1419" }, { media: "(prefers-color-scheme: light)", color: "#F4F6F8" }],
};

const themeInit = "try{var p=localStorage.getItem('mg:theme')||'light';var r=p==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):p;document.documentElement.dataset.theme=r}catch(e){document.documentElement.dataset.theme='light'}";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" data-theme="light" className={geist.variable + " " + geistMono.variable} suppressHydrationWarning>
      <head><link rel="preconnect" href="https://tiles.openfreemap.org" crossOrigin="" /><link rel="dns-prefetch" href="https://tiles.openfreemap.org" /><script dangerouslySetInnerHTML={{ __html: themeInit }} /></head>
      <body>
        <AppProvider><AppShell>{children}</AppShell></AppProvider>
      </body>
    </html>
  );
}
