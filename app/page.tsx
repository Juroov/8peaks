import { HeaderNav } from "@/components/HeaderNav";
import { ConstructionJourney } from "@/components/ConstructionJourney";
import { CapabilitiesSection } from "@/components/CapabilitiesSection";
import { TimelineComparison } from "@/components/TimelineComparison";
import { InquirySection } from "@/components/InquirySection";
import { BrutalistFooter } from "@/components/BrutalistFooter";

export default function HomePage() {
  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-[#e85d1a] focus:text-white focus:px-4 focus:py-2.5 focus:font-mono focus:text-xs focus:font-semibold focus:uppercase focus:tracking-[0.14em]"
      >
        Skip to content
      </a>

      <HeaderNav />

      <main id="main-content" className="relative flex-1">
        {/* Sharp, Zero-Shake Blender Cycles Raytraced Scroll Journey */}
        <ConstructionJourney />

        {/* Neat & Clean Light Architectural Editorial Gallery */}
        <div className="relative z-10 bg-[#f6f5f2] text-[#111318]">
          <CapabilitiesSection />
          <TimelineComparison />
          <InquirySection />
          <BrutalistFooter />
        </div>
      </main>
    </>
  );
}
