import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, BookOpen } from "lucide-react";
import { SITE_CONFIG, withBasePath } from "@/lib/site";
import { DownloadButton } from "./DownloadButton";
import { FooterWordmark } from "./FooterWordmark";

const footerGroups = [
  {
    title: "Product",
    links: [
      { label: "Overview", href: "/" },
      { label: "Workflow", href: "/#workflow" },
      { label: "Download", href: "/#download" },
      { label: "Changelog", href: "/changelog/" },
      { label: "News & releases", href: "/news/" },
    ],
  },
  {
    title: "Guides",
    links: [
      { label: "All guides", href: "/guides/" },
      { label: "Connect to ChatGPT", href: "/guides/connect-chatgpt/" },
      { label: "Install on Chromebook", href: "/guides/install-on-chromebook/" },
      { label: "API Mode & Gemini", href: "/guides/api-mode-providers/" },
      { label: "Reviewing diffs", href: "/guides/reviewing-and-approving-diffs/" },
      { label: "Troubleshooting", href: "/guides/troubleshooting-mcp-and-tunnel/" },
    ],
  },
  {
    title: "Workspace",
    links: [
      { label: "Local MCP", href: "/guides/connect-chatgpt/#step-1-install-and-start-local-mcp" },
      { label: "Approvals", href: "/guides/reviewing-and-approving-diffs/" },
      { label: "Project permissions", href: "/guides/reviewing-and-approving-diffs/#1-per-project-permissions" },
      { label: "Mico pairing", href: "/guides/connect-chatgpt/" },
    ],
  },
] as const;

const repositoryLinks = [
  { label: "Source repository", href: SITE_CONFIG.repoUrl },
  { label: "Windows releases", href: SITE_CONFIG.releasesUrl },
  { label: "Chromebook beta", href: SITE_CONFIG.chromeOsReleaseUrl },
  { label: "Report an issue", href: `${SITE_CONFIG.repoUrl}/issues` },
  { label: "Security policy", href: `${SITE_CONFIG.repoUrl}/blob/main/SECURITY.md` },
] as const;

const groupTitle =
  "mb-4 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#6f727c]";

export function Footer() {
  return (
    <footer className="relative overflow-hidden bg-[#08090b]">
      <div className="hairline absolute inset-x-0 top-0" aria-hidden="true" />

      <div className="relative z-10 mx-auto max-w-6xl px-5 pt-14 md:px-8 md:pt-20">
        {/* Closing call to action */}
        <div className="flex flex-col gap-8 pb-12 md:flex-row md:items-end md:justify-between md:pb-16">
          <div className="max-w-xl">
            <Link href="/" className="group mb-6 inline-flex w-fit items-center gap-3">
              <Image
                src={withBasePath("/app-icon.png")}
                alt=""
                width={36}
                height={36}
                className="h-9 w-9 rounded-[10px] object-cover shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-transform duration-200 group-hover:scale-[1.04]"
              />
              <span className="text-sm font-semibold tracking-[-0.015em] text-[#f0f0f4]">
                {SITE_CONFIG.name}
              </span>
            </Link>
            <p className="text-2xl font-semibold leading-[1.15] tracking-[-0.03em] text-[#f0f0f4] sm:text-3xl">
              Keep your code local.
              <span className="block text-[#7d808c]">Let AI help on your terms.</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <DownloadButton label={`Download ${SITE_CONFIG.releaseTag}`} />
            <Link
              href="/guides/connect-chatgpt/"
              className="inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.03] px-5 py-3 text-sm font-medium text-[#f0f0f4] transition-colors hover:border-white/[0.22] hover:bg-white/[0.07]"
            >
              <BookOpen className="h-4 w-4 text-[#9496a0]" aria-hidden="true" />
              Setup guide
            </Link>
          </div>
        </div>

        <div className="hairline" aria-hidden="true" />

        <nav
          aria-label="Footer"
          className="grid grid-cols-2 gap-x-6 gap-y-10 py-12 sm:grid-cols-4 md:gap-x-8 md:py-16"
        >
          {footerGroups.map((group) => (
            <div key={group.title}>
              <p className={groupTitle}>{group.title}</p>
              <ul className="space-y-2.5">
                {group.links.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="text-[13px] leading-5 text-[#9a9ca5] transition-colors hover:text-[#f0f0f4]"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <div>
            <p className={groupTitle}>Repository</p>
            <ul className="space-y-2.5">
              {repositoryLinks.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex items-center gap-1 text-[13px] leading-5 text-[#9a9ca5] transition-colors hover:text-[#f0f0f4]"
                  >
                    {link.label}
                    <ArrowUpRight
                      className="h-3 w-3 opacity-40 transition-opacity group-hover:opacity-90"
                      aria-hidden="true"
                    />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </nav>

        {/* Release and legal meta, kept clear of the wordmark */}
        <div className="flex flex-col gap-4 border-t border-white/[0.06] py-6 text-[11px] text-[#6f727c] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <a
              href={`${SITE_CONFIG.releasesUrl}/tag/${SITE_CONFIG.releaseTag}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full border border-white/[0.09] bg-white/[0.03] px-2.5 py-1 font-mono text-[#c5c7ce] transition-colors hover:border-white/[0.2] hover:text-[#f0f0f4]"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
              {SITE_CONFIG.releaseTag}
            </a>
            <span>Windows 11</span>
            <span aria-hidden="true" className="h-3 w-px bg-white/[0.1]" />
            <span>Chromebook beta</span>
            <span aria-hidden="true" className="h-3 w-px bg-white/[0.1]" />
            <span>MIT license</span>
          </div>
          <p>
            © {new Date().getFullYear()} AX Labs. Local MCP, Secure Tunnel and approval-gated writes.
          </p>
        </div>
      </div>

      <FooterWordmark />
    </footer>
  );
}
