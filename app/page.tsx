import { HeaderNav } from "@/components/HeaderNav";
import { ScrollContinuum } from "@/components/ScrollContinuum";
import { TimelapseSection } from "@/components/TimelapseSection";
import { AnatomySection } from "@/components/AnatomySection";
import { CapabilitiesSection } from "@/components/CapabilitiesSection";
import { TimelineComparison } from "@/components/TimelineComparison";
import { MaterialWallSection } from "@/components/MaterialWallSection";
import { InquirySection } from "@/components/InquirySection";
import { BrutalistFooter } from "@/components/BrutalistFooter";

export default function HomePage() {
  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-safety focus:text-ink-dark focus:px-4 focus:py-2.5 focus:font-mono focus:text-xs focus:font-semibold focus:uppercase focus:tracking-[0.14em] focus:outline-2 focus:outline-offset-2 focus:outline-ink-light"
      >
        Skip to content
      </a>

      <ScrollContinuum />
      <HeaderNav />

      <main
        id="main-content"
        className="continuum-stage relative z-10 flex-1"
      >
        <TimelapseSection />
        <AnatomySection />
        <CapabilitiesSection />
        <TimelineComparison />
        <MaterialWallSection />
        <InquirySection />
      </main>

      <div className="relative z-10">
        <BrutalistFooter />
      </div>
    </>
  );
}
