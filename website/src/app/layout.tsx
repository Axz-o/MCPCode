import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Inter } from "next/font/google";
import "./globals.css";
import { SITE_CONFIG, withBasePath, absoluteUrl } from "@/lib/site";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const codeFont = IBM_Plex_Mono({
  weight: ["400", "500"],
  subsets: ["latin"],
  variable: "--font-code",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#0b0c0f",
  colorScheme: "dark",
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_CONFIG.siteUrl),
  title: {
    default: `${SITE_CONFIG.name} | Connect your local project to ChatGPT`,
    template: `%s | ${SITE_CONFIG.name}`,
  },
  description: SITE_CONFIG.description,
  icons: {
    icon: withBasePath("/app-icon.png"),
    apple: withBasePath("/app-icon.png"),
  },
  alternates: {
    canonical: absoluteUrl("/"),
  },
  openGraph: {
    title: `${SITE_CONFIG.name} | Connect your local project to ChatGPT`,
    description: SITE_CONFIG.description,
    url: absoluteUrl("/"),
    siteName: SITE_CONFIG.name,
    type: "website",
    images: [
      {
        url: absoluteUrl("/social-preview.png"),
        width: 1200,
        height: 600,
        alt: "MCP Code desktop workspace with Mico chat",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_CONFIG.name} | Connect your local project to ChatGPT`,
    description: SITE_CONFIG.description,
    images: [absoluteUrl("/social-preview.png")],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${inter.variable} ${codeFont.variable}`}>
      <body className="min-h-screen bg-[#0b0c0f] text-[#f2f3f7] font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
