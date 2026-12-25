"use client";

import { useState, type FormEvent } from "react";
import { COMPANY, LEADERSHIP } from "@/lib/companyData";

const SCOPES = [
  "Civil & PCCP Works",
  "Building Construction",
  "Rooftop Solar PV",
  "Utility / MSPV Solar Farm",
] as const;

type ScopeOption = (typeof SCOPES)[number];

interface SubmittedBrief {
  refId: string;
  selectedScope: ScopeOption;
  name: string;
  contact: string;
  location: string;
  notes: string;
}

export function InquirySection() {
  const [selectedScope, setSelectedScope] = useState<ScopeOption>(SCOPES[0]);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [submitted, setSubmitted] = useState<SubmittedBrief | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedContact = contact.trim();
    const trimmedLocation = location.trim();
    const trimmedNotes = notes.trim();
    if (!trimmedName || !trimmedContact) return;

    const suffix = String(
      Math.abs(
        (trimmedName.length * 137 +
          trimmedContact.length * 53 +
          trimmedNotes.length * 29 +
          Date.now()) %
          9000,
      ) + 1000,
    );

    setCopied(false);
    setSubmitted({
      refId: `8P-PH-${suffix}`,
      selectedScope,
      name: trimmedName,
      contact: trimmedContact,
      location: trimmedLocation || "Location to be confirmed",
      notes: trimmedNotes,
    });
  };

  const handleCopySummary = async () => {
    if (!submitted) return;
    const text = [
      `8PEAKS Site Quote Brief (${submitted.refId})`,
      `Scope: ${submitted.selectedScope}`,
      `Contact: ${submitted.name} (${submitted.contact})`,
      `Project Site: ${submitted.location}`,
      submitted.notes ? `Details: ${submitted.notes}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const handleReset = () => {
    setSubmitted(null);
    setCopied(false);
    setName("");
    setContact("");
    setLocation("");
    setNotes("");
  };

  return (
    <section
      id="contact"
      aria-labelledby="contact-heading"
      className="relative bg-transparent px-6 py-28 text-ink-light md:px-10 lg:py-40 overflow-x-clip"
    >
      {/* Atmospheric warm ember rise preparing the transition into the safety-orange monolith */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 left-1/3 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(56,66,80,0.14)_0%,rgba(12,14,18,0)_70%)] blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-[8%] top-[22%] h-[520px] w-[520px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(255,107,43,0.085)_0%,rgba(232,201,136,0.04)_42%,rgba(12,14,18,0)_72%)] blur-3xl"
      />

      <div className="relative mx-auto grid max-w-7xl grid-cols-1 gap-14 lg:grid-cols-12 lg:gap-16 items-start">
        {/* Left Editorial Column */}
        <div className="flex flex-col justify-between lg:col-span-5 lg:sticky lg:top-28">
          <div>
            <p className="inline-flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.22em] text-safety">
              <span className="inline-block h-px w-7 bg-safety/80" aria-hidden="true" />
              Site Quote &amp; Mobilization
            </p>
            <h2
              id="contact-heading"
              className="mt-5 font-display text-5xl font-bold uppercase leading-[0.88] tracking-[-0.02em] text-ink-light sm:text-6xl lg:text-[4.6rem]"
            >
              Bring 8PEAKS
              <span className="mt-1.5 block font-serif text-[0.84em] font-normal italic normal-case tracking-normal text-amber">
                onto your site.
              </span>
            </h2>
            <p className="mt-6 max-w-[46ch] text-base leading-[1.65] text-ink-light-muted">
              {COMPANY.deliveryFocus} Share your site location across Luzon,
              Visayas, or Mindanao for civil, building, or solar PV mobilization
              planning.
            </p>
          </div>

          <div className="mt-12 space-y-7 pt-8 relative">
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-white/16 via-white/7 to-transparent"
            />

            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-safety">
                Registered Business
              </p>
              <p className="mt-1.5 font-mono text-xs font-medium tabular-nums text-ink-light">
                DTI BN No. {COMPANY.dtiNumber} · {COMPANY.dtiScope} Scope
              </p>
              <p className="mt-0.5 font-mono text-[11px] tabular-nums text-ink-light-muted">
                Valid {COMPANY.dtiValidity}
              </p>
            </div>

            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-light-muted">
                Management Contacts
              </p>
              <ul className="mt-3 space-y-3 text-sm">
                {LEADERSHIP.map((member, index) => (
                  <li key={member.initials} className="relative pb-3 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-medium text-ink-light">
                        {member.name}
                      </span>
                      <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-light-muted">
                        {member.role}
                      </span>
                    </div>
                    {index < LEADERSHIP.length - 1 && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-white/10 via-white/5 to-transparent"
                      />
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Right Column: Tactile Smoked-Slate Architectural Brief Console */}
        <div className="lg:col-span-7">
          <div className="relative rounded-[4px] bg-[linear-gradient(165deg,rgba(26,31,40,0.84)_0%,rgba(16,19,25,0.9)_55%,rgba(12,14,19,0.92)_100%)] backdrop-blur-md p-7 sm:p-10 ring-1 ring-inset ring-white/[0.08] shadow-[0_44px_110px_-32px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.14)] overflow-hidden">
            {/* Subtle warm overhead specular rim */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber/40 to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(255,107,43,0.12)_0%,transparent_70%)] blur-2xl"
            />

            <div className="relative">
              {submitted ? (
                <div role="status" aria-live="polite" className="space-y-7">
                  <div className="flex flex-wrap items-center justify-between gap-4 pb-6 relative">
                    <div
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-safety/50 via-white/10 to-transparent"
                    />
                    <div>
                      <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-safety">
                        Site Brief Prepared
                      </p>
                      <h3 className="mt-1.5 font-display text-3xl sm:text-4xl font-bold uppercase tracking-[-0.015em] text-ink-light">
                        Ready for Field Review
                      </h3>
                    </div>
                    <span className="rounded-[2px] bg-obsidian/80 ring-1 ring-amber/35 px-3 py-1.5 font-mono text-xs tabular-nums text-amber shadow-[inset_0_1px_4px_rgba(0,0,0,0.5)]">
                      REF {submitted.refId}
                    </span>
                  </div>

                  <dl className="grid grid-cols-1 gap-5 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-light-muted">
                        Work Scope
                      </dt>
                      <dd className="mt-1.5 text-ink-light font-medium">
                        {submitted.selectedScope}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-light-muted">
                        Contact Person
                      </dt>
                      <dd className="mt-1.5 text-ink-light font-medium">
                        {submitted.name} ({submitted.contact})
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-light-muted">
                        Project Location
                      </dt>
                      <dd className="mt-1.5 text-ink-light font-medium">
                        {submitted.location}
                      </dd>
                    </div>
                  </dl>

                  {submitted.notes && (
                    <div className="border-l-2 border-safety/90 bg-obsidian/60 px-4 py-3.5 text-sm leading-relaxed text-ink-light-muted shadow-[inset_0_2px_8px_rgba(0,0,0,0.35)]">
                      {submitted.notes}
                    </div>
                  )}

                  <p className="font-mono text-[11px] leading-relaxed text-ink-light-muted">
                    This local brief does not transmit data externally. Copy the
                    formatted scope summary below to attach to your tender
                    invite or site inquiry with {COMPANY.name}.
                  </p>

                  <div className="flex flex-wrap items-center gap-5 pt-2">
                    <button
                      type="button"
                      onClick={() => void handleCopySummary()}
                      className="inline-flex items-center justify-center rounded-full bg-amber px-6 py-3 text-xs font-semibold uppercase tracking-[0.1em] text-ink-dark shadow-[0_10px_28px_-10px_rgba(232,201,136,0.5)] transition-all duration-200 hover:bg-amber-hover hover:shadow-[0_12px_32px_-8px_rgba(232,201,136,0.65)] cursor-pointer"
                    >
                      {copied ? "Brief Summary Copied" : "Copy Brief Summary"}
                    </button>
                    <button
                      type="button"
                      onClick={handleReset}
                      className="font-mono text-xs uppercase tracking-[0.14em] text-ink-light-muted underline underline-offset-4 transition-colors hover:text-ink-light cursor-pointer"
                    >
                      Prepare Another Brief
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-7">
                  <fieldset>
                    <legend className="font-mono text-[11px] uppercase tracking-[0.2em] text-ink-light-muted">
                      Select Work Scope
                    </legend>
                    <div className="mt-3.5 flex flex-wrap gap-2.5">
                      {SCOPES.map((option) => {
                        const active = selectedScope === option;
                        return (
                          <button
                            key={option}
                            type="button"
                            onClick={() => setSelectedScope(option)}
                            aria-pressed={active}
                            className={`rounded-full px-4 py-2 font-sans text-xs font-semibold tracking-[0.02em] transition-all duration-200 cursor-pointer ${
                              active
                                ? "bg-safety text-ink-dark shadow-[0_6px_22px_-6px_rgba(255,107,43,0.65)] ring-1 ring-safety"
                                : "bg-obsidian/70 text-ink-light/85 ring-1 ring-white/[0.1] hover:text-ink-light hover:ring-white/25 hover:bg-white/[0.04]"
                            }`}
                          >
                            {option}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>

                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="inquiry-name"
                        className="block font-mono text-[10px] uppercase tracking-[0.18em] text-ink-light-muted"
                      >
                        Name / Company *
                      </label>
                      <input
                        id="inquiry-name"
                        name="name"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Juan Dela Cruz · Project Engineer"
                        className="mt-2 w-full rounded-[3px] border border-white/[0.09] bg-[#090b0f]/85 px-4 py-3 text-sm text-ink-light placeholder:text-ink-light-muted/45 shadow-[inset_0_2px_7px_rgba(0,0,0,0.52)] transition-all duration-200 focus:border-safety/80 focus:shadow-[inset_0_2px_6px_rgba(0,0,0,0.45),0_0_0_3px_rgba(255,107,43,0.16)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="inquiry-contact"
                        className="block font-mono text-[10px] uppercase tracking-[0.18em] text-ink-light-muted"
                      >
                        Email or Mobile *
                      </label>
                      <input
                        id="inquiry-contact"
                        name="contact"
                        type="text"
                        required
                        value={contact}
                        onChange={(e) => setContact(e.target.value)}
                        placeholder="engr@company.ph or +63 9XX XXX XXXX"
                        className="mt-2 w-full rounded-[3px] border border-white/[0.09] bg-[#090b0f]/85 px-4 py-3 text-sm text-ink-light placeholder:text-ink-light-muted/45 shadow-[inset_0_2px_7px_rgba(0,0,0,0.52)] transition-all duration-200 focus:border-safety/80 focus:shadow-[inset_0_2px_6px_rgba(0,0,0,0.45),0_0_0_3px_rgba(255,107,43,0.16)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="inquiry-location"
                      className="block font-mono text-[10px] uppercase tracking-[0.18em] text-ink-light-muted"
                    >
                      Project Location (Municipality / Province)
                    </label>
                    <input
                      id="inquiry-location"
                      name="location"
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="e.g. Plaridel, Bulacan / Gapan City, Nueva Ecija"
                      className="mt-2 w-full rounded-[3px] border border-white/[0.09] bg-[#090b0f]/85 px-4 py-3 text-sm text-ink-light placeholder:text-ink-light-muted/45 shadow-[inset_0_2px_7px_rgba(0,0,0,0.52)] transition-all duration-200 focus:border-safety/80 focus:shadow-[inset_0_2px_6px_rgba(0,0,0,0.45),0_0_0_3px_rgba(255,107,43,0.16)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="inquiry-notes"
                      className="block font-mono text-[10px] uppercase tracking-[0.18em] text-ink-light-muted"
                    >
                      Scope Details &amp; Target Mobilization
                    </label>
                    <textarea
                      id="inquiry-notes"
                      name="notes"
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="PCCP roadway length, building floor count, solar MWp/kWp target, HDPE trenching or grouting volume..."
                      className="mt-2 w-full resize-none rounded-[3px] border border-white/[0.09] bg-[#090b0f]/85 px-4 py-3 text-sm text-ink-light placeholder:text-ink-light-muted/45 shadow-[inset_0_2px_7px_rgba(0,0,0,0.52)] transition-all duration-200 focus:border-safety/80 focus:shadow-[inset_0_2px_6px_rgba(0,0,0,0.45),0_0_0_3px_rgba(255,107,43,0.16)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-3">
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center rounded-full bg-amber px-7 py-3.5 font-sans text-xs font-semibold uppercase tracking-[0.1em] text-ink-dark shadow-[0_12px_32px_-10px_rgba(232,201,136,0.5)] transition-all duration-200 hover:bg-amber-hover hover:shadow-[0_14px_36px_-8px_rgba(232,201,136,0.68)] cursor-pointer"
                    >
                      Prepare Site Quote Brief
                    </button>
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-light-muted tabular-nums">
                      DTI {COMPANY.dtiNumber} · {COMPANY.country}
                    </span>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
