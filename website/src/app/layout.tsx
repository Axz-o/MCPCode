import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { SITE_CONFIG, withBasePath, absoluteUrl } from "@/lib/site";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#0d0e12",
  colorScheme: "dark",
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_CONFIG.siteUrl),
  title: {
    default: `${SITE_CONFIG.name} | Connect your local project to ChatGPT`,
    template: `%s | ${SITE_CONFIG.name}`,
  },
  description: SITE_CONFIG.description,
  applicationName: SITE_CONFIG.name,
  keywords: [
    "MCP Code",
    "Model Context Protocol",
    "local AI coding workspace",
    "ChatGPT MCP connector",
    "approval-gated file edits",
    "diff review",
    "Secure Tunnel",
    "Local MCP server",
  ],
  robots: { index: true, follow: true },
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

const structuredData = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: SITE_CONFIG.name,
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Windows 11, ChromeOS (Linux)",
  softwareVersion: SITE_CONFIG.version,
  description: SITE_CONFIG.description,
  url: absoluteUrl("/"),
  downloadUrl: SITE_CONFIG.releasesUrl,
  license: `${SITE_CONFIG.repoUrl}/blob/main/LICENSE`,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-[#0d0e12] text-[#f0f0f4] font-sans antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }}
        />
        {children}
      </body>
    </html>
  );
}
