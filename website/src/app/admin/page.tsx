import type { Metadata } from "next";
import { AdminDashboard } from "@/components/AdminDashboard";
import { getAllGuides, getAllNews } from "@/lib/content";
import { CHANGELOG_ENTRIES } from "@/lib/changelog";

export const metadata: Metadata = {
  title: "Admin",
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminPage() {
  // Read at build time: this is exactly what the deployed site publishes.
  const content = {
    news: getAllNews(),
    guides: getAllGuides(),
    changelog: CHANGELOG_ENTRIES,
  };

  return (
    <div className="min-h-screen bg-[#0b0c10] text-[#f0f0f4]">
      <a href="#admin-main" className="skip-link">
        Przejdź do treści
      </a>
      <AdminDashboard content={content} />
    </div>
  );
}
