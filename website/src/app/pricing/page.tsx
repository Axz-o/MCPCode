import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { PricingSection } from "@/components/PricingSection";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Pricing",
  description: "MCP Code is free. No plans, no trial, no account.",
  alternates: { canonical: absoluteUrl("/pricing/") },
};

export default function PricingPage() {
  return (
    <div className="flex min-h-screen flex-col bg-black text-[#f5f5f7]">
      <Navbar />
      <main className="flex-1 pt-16">
        <PricingSection />
      </main>
      <Footer />
    </div>
  );
}
