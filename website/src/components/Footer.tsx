import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, BookOpen } from "lucide-react";
import { SITE_CONFIG, withBasePath } from "@/lib/site";
import { DownloadButton } from "./DownloadButton";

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
] as const;

export function Footer() {
  return (
    <footer className="relative overflow-hidden border-t border-white/[0.07] bg-[#07080a]">
      <div className="relative z-10 mx-auto max-w-6xl px-5 pb-6 pt-10 md:px-8 md:pb-8 md:pt-12">
        <div className="flex flex-col gap-6 border-b border-white/[0.07] pb-8 sm:flex-row sm:items-center sm:justify-between">
          <Link href="/" className="group inline-flex w-fit items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 rounded-lg">
            <Image
              src={withBasePath("/app-icon.png")}
              alt=""
              width={34}
              height={34}
              className="h-[34px] w-[34px] rounded-[10px] object-cover shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:scale-[1.04]"
            />
            <span>
              <span className="block text-sm font-semibold tracking-[-0.015em] text-[#f2f3f7]">
                {SITE_CONFIG.name}
              </span>
              <span className="mt-0.5 block text-[11px] text-[#757884]">
                Local workspace for AI coding
              </span>
            </span>
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/guides/connect-chatgpt/"
              className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.025] px-4 py-1.5 text-xs font-medium text-[#c5c7ce] transition-[background-color,border-color,color,transform] duration-150 hover:border-white/[0.18] hover:bg-white/[0.06] hover:text-white active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35"
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              Setup guide
            </Link>
            <DownloadButton label={`Download ${SITE_CONFIG.releaseTag}`} compact />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-6 gap-y-10 py-12 sm:grid-cols-3 md:grid-cols-5 md:gap-x-8 md:py-16">
          {footerGroups.map((group) => (
            <FooterGroup key={group.title} title={group.title} links={group.links} />
          ))}

          <div>
            <p className="mb-4 text-[10px] font-semibold uppercase tracking-[0.13em] text-[#5c5f6b]">
              Repository
            </p>
            <ul className="space-y-2.5">
              {repositoryLinks.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex items-center gap-1 text-xs leading-5 text-[#9598a4] transition-colors hover:text-[#f2f3f7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 rounded"
                  >
                    {link.label}
                    <ArrowUpRight className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-60" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="col-span-2 sm:col-span-1">
            <p className="mb-4 text-[10px] font-semibold uppercase tracking-[0.13em] text-[#5c5f6b]">
              Built around
            </p>
            <p className="max-w-[196px] text-xs leading-5 text-[#9598a4]">
              Local projects, explicit permissions, and approval-gated file writes.
            </p>
          </div>
        </div>

        {/* Monumental brand wordmark */}
        <div className="relative border-t border-white/[0.06] pt-10 sm:pt-12">
          <div className="group relative flex min-h-[140px] items-end justify-center overflow-hidden sm:min-h-[200px] md:min-h-[260px]">
            <div
              aria-hidden="true"
              className="pointer-events-none select-none whitespace-nowrap text-center font-semibold leading-[0.84] tracking-[-0.068em] text-transparent transition-opacity duration-500 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:opacity-100 opacity-90 text-[clamp(3.75rem,16.5vw,13.5rem)] pb-2"
              style={{
                backgroundImage:
                  "linear-gradient(180deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.04) 68%, rgba(255,255,255,0.008) 100%)",
                backgroundClip: "text",
                WebkitBackgroundClip: "text",
              }}
            >
              MCP Code
            </div>
          </div>

          <div className="mt-4 flex w-full flex-col items-center justify-between gap-2 border-t border-white/[0.05] pt-4 text-[11px] text-[#5c5f6b] sm:flex-row tabular-nums">
            <span>© {new Date().getFullYear()} AX Labs</span>
            <span className="hidden sm:inline">MCP Code · {SITE_CONFIG.releaseTag}</span>
            <span className="hidden sm:inline">Local MCP · Secure Tunnel · Approvals</span>
          </div>
        </div>
      </div>
    </footer>
  );
}

function FooterGroup({
  title,
  links,
}: {
  title: string;
  links: readonly { label: string; href: string }[];
}) {
  return (
    <div>
      <p className="mb-4 text-[10px] font-semibold uppercase tracking-[0.13em] text-[#5c5f6b]">
        {title}
      </p>
      <ul className="space-y-2.5">
        {links.map((link) => (
          <li key={link.label}>
            <Link
              href={link.href}
              className="text-xs leading-5 text-[#9598a4] transition-colors hover:text-[#f2f3f7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 rounded"
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
