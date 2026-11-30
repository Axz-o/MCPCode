import { Navbar } from "@/components/Navbar";
import { Hero } from "@/components/Hero";
import { BentoFeatures } from "@/components/BentoFeatures";
import { WorkflowSection } from "@/components/WorkflowSection";
import { DownloadSection } from "@/components/DownloadSection";
import { FaqSection } from "@/components/FaqSection";
import { Footer } from "@/components/Footer";

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#0d0e12] text-[#f0f0f4]">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <Navbar />
      {/* Story order: what it is, how it works, get it, questions. */}
      <main id="main" className="flex-1">
        <Hero />
        <BentoFeatures />
        <WorkflowSection />
        <DownloadSection />
        <FaqSection />
      </main>
      <Footer />
    </div>
  );
}
