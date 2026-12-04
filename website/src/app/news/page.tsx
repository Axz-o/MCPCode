import type { Metadata } from "next";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { getAllNews } from "@/lib/content";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "News",
  description: "Release notes, alpha announcements, and product updates for MCP Code.",
  alternates: {
    canonical: absoluteUrl("/news/"),
  },
  openGraph: {
    title: "News — MCP Code",
    description: "Release notes, alpha announcements, and product updates for MCP Code.",
    url: absoluteUrl("/news/"),
    type: "website",
  },
};

export default function NewsIndexPage() {
  const posts = getAllNews();
  const [latest, ...rest] = posts;

  return (
    <div className="flex min-h-screen flex-col bg-black text-[#f5f5f7]">
      <Navbar />
      <main className="flex-1 pb-28 pt-40">
        <div className="mx-auto max-w-4xl px-6">
          <h1 className="text-5xl font-semibold tracking-[-0.04em] sm:text-7xl">News.</h1>
          <p className="mt-5 text-lg text-[#86868b] sm:text-xl">What changed in MCP Code, newest first.</p>

          {latest && (
            <Link href={`/news/${latest.slug}/`} className="group mt-20 block border-t border-white/[0.1] pt-12">
              <p className="text-[15px] text-[#86868b]">
                {latest.date}
                {latest.version ? `, version ${latest.version}` : ""}
              </p>
              <h2 className="mt-4 text-4xl font-semibold leading-[1.08] tracking-[-0.03em] transition-colors group-hover:text-white sm:text-5xl">
                {latest.title}
              </h2>
              <p className="mt-5 max-w-2xl text-[19px] leading-relaxed text-[#a1a1a6]">{latest.summary}</p>
              <span className="mt-6 inline-block text-[17px] text-[#2997ff] group-hover:underline">Read the post</span>
            </Link>
          )}

          {rest.length > 0 && (
            <ul className="mt-20 border-t border-white/[0.1]">
              {rest.map((post) => (
                <li key={post.slug} className="border-b border-white/[0.1]">
                  <Link href={`/news/${post.slug}/`} className="group grid gap-2 py-8 sm:grid-cols-[160px_1fr] sm:gap-8">
                    <span className="text-[15px] text-[#86868b]">{post.date}</span>
                    <span>
                      <span className="block text-2xl font-semibold tracking-tight text-[#f5f5f7] group-hover:text-white">
                        {post.title}
                      </span>
                      <span className="mt-2 block text-[17px] leading-relaxed text-[#86868b]">{post.summary}</span>
                    </span>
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
