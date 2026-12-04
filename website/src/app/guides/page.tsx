import type { Metadata } from "next";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { getAllGuides } from "@/lib/content";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Guides",
  description:
    "Step-by-step setup and troubleshooting guides for MCP Code, Local MCP, Secure Tunnel, and ChatGPT pairing.",
  alternates: {
    canonical: absoluteUrl("/guides/"),
  },
  openGraph: {
    title: "Guides — MCP Code",
    description:
      "Step-by-step setup and troubleshooting guides for MCP Code, Local MCP, Secure Tunnel, and ChatGPT pairing.",
    url: absoluteUrl("/guides/"),
    type: "website",
  },
};

export default function GuidesIndexPage() {
  const guides = getAllGuides();
  const [first, ...rest] = guides;

  return (
    <div className="flex min-h-screen flex-col bg-black text-[#f5f5f7]">
      <Navbar />
      <main className="flex-1 pb-28 pt-40">
        <div className="mx-auto max-w-4xl px-6">
          <h1 className="text-5xl font-semibold tracking-[-0.04em] sm:text-7xl">Guides.</h1>
          <p className="mt-5 text-lg text-[#86868b] sm:text-xl">Set up MCP Code and get unstuck.</p>

          {first && (
            <Link href={`/guides/${first.slug}/`} className="group mt-20 block rounded-[28px] bg-[#1c1c1e] p-8 sm:p-12">
              <p className="text-[15px] text-[#86868b]">Start here, {first.readingTime}</p>
              <h2 className="mt-4 text-3xl font-semibold leading-[1.1] tracking-[-0.03em] sm:text-5xl">{first.title}</h2>
              <p className="mt-5 max-w-2xl text-[19px] leading-relaxed text-[#a1a1a6]">{first.description}</p>
              <span className="mt-6 inline-block text-[17px] text-[#2997ff] group-hover:underline">Read the guide</span>
            </Link>
          )}

          {rest.length > 0 && (
            <ul className="mt-16 border-t border-white/[0.1]">
              {rest.map((g) => (
                <li key={g.slug} className="border-b border-white/[0.1]">
                  <Link href={`/guides/${g.slug}/`} className="group flex items-baseline justify-between gap-8 py-8">
                    <span>
                      <span className="block text-2xl font-semibold tracking-tight group-hover:text-white">{g.title}</span>
                      <span className="mt-2 block text-[17px] leading-relaxed text-[#86868b]">{g.description}</span>
                    </span>
                    <span className="shrink-0 text-[15px] text-[#6e6e73]">{g.readingTime}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
