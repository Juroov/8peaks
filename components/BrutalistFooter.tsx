"use client";

import type { MouseEvent } from "react";
import { COMPANY, LEADERSHIP } from "@/lib/companyData";
import { scrollToAnchor } from "@/lib/scrollContinuum";

export function BrutalistFooter() {
  const handleLinkClick = (
    event: MouseEvent<HTMLAnchorElement>,
    href: string,
  ) => {
    if (scrollToAnchor(href)) {
      event.preventDefault();
      if (window.location.hash !== href) {
        window.history.pushState(null, "", href);
      }
    }
  };

  return (
    <footer className="border-t border-[#e2e0da] bg-[#111318] text-white">
      <div className="mx-auto max-w-7xl px-6 pb-[calc(3rem+env(safe-area-inset-bottom,0px))] pt-16 md:px-10 lg:pt-24">
        <div className="flex flex-col justify-between gap-6 border-b border-white/12 pb-10 lg:flex-row lg:items-end">
          <div className="space-y-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#ff7a3d]">
              {COMPANY.name}
            </p>
            <p className="max-w-[46ch] font-sans text-lg font-medium leading-[1.4] text-white/90">
              Civil Works, Building Construction &amp; Solar PV — built cleanly
              for nationwide field execution across the Philippines.
            </p>
          </div>

          <a
            href="#contact"
            onClick={(e) => handleLinkClick(e, "#contact")}
            className="pressable inline-flex w-fit items-center gap-2 rounded-full bg-[#e85d1a] px-6 py-2.5 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-white transition-colors hover:bg-[#cf4f12]"
          >
            Request Site Quote
            <span aria-hidden="true">↗</span>
          </a>
        </div>

        <div className="py-8 sm:py-10">
          <p className="select-none font-display text-[clamp(4.5rem,18vw,14rem)] font-extrabold uppercase leading-[0.8] tracking-[-0.04em] text-white/95">
            8PEAKS
          </p>
        </div>

        <div className="grid grid-cols-1 gap-8 border-t border-white/12 pt-9 sm:grid-cols-3">
          <div>
            <h3 className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#ff7a3d]">
              Project Footprint · {COMPANY.country}
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-white/85">
              <li>
                Luzon{" "}
                <span className="font-mono text-xs text-white/55">
                  · Bulacan, Cavite, Isabela, Nueva Ecija
                </span>
              </li>
              <li>
                Mindanao{" "}
                <span className="font-mono text-xs text-white/55">
                  · Davao del Sur, Cotabato
                </span>
              </li>
              <li className="font-mono text-xs tabular-nums text-white/55">
                DTI BN {COMPANY.dtiNumber} · {COMPANY.dtiScope} Scope
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#ff7a3d]">
              Navigation
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-white/85">
              <li>
                <a href="#civil" onClick={(e) => handleLinkClick(e, "#civil")} className="hover:text-[#ff7a3d]">
                  01 · Civil &amp; PCCP
                </a>
              </li>
              <li>
                <a href="#structure" onClick={(e) => handleLinkClick(e, "#structure")} className="hover:text-[#ff7a3d]">
                  02 · Structure
                </a>
              </li>
              <li>
                <a href="#envelope" onClick={(e) => handleLinkClick(e, "#envelope")} className="hover:text-[#ff7a3d]">
                  03 · Envelope &amp; Glass
                </a>
              </li>
              <li>
                <a href="#solar" onClick={(e) => handleLinkClick(e, "#solar")} className="hover:text-[#ff7a3d]">
                  04 · Crown &amp; Solar PV
                </a>
              </li>
              <li>
                <a href="#services" onClick={(e) => handleLinkClick(e, "#services")} className="hover:text-[#ff7a3d]">
                  Capabilities &amp; Portfolio
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#ff7a3d]">
              Leadership &amp; Registration
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-white/85">
              {LEADERSHIP.map((m) => (
                <li key={m.initials}>
                  {m.name}{" "}
                  <span className="font-mono text-[11px] uppercase text-white/55">
                    · {m.role}
                  </span>
                </li>
              ))}
              <li className="pt-1 font-mono text-[11px] tabular-nums text-white/55">
                Valid {COMPANY.dtiValidity}
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-white/12 pt-6 font-mono text-xs text-white/55">
          <p>© 2027 {COMPANY.name}</p>
          <a
            href="#overview"
            onClick={(e) => handleLinkClick(e, "#overview")}
            className="uppercase tracking-[0.14em] text-white/85 hover:text-[#ff7a3d]"
          >
            Back to Top ↑
          </a>
        </div>
      </div>
    </footer>
  );
}
