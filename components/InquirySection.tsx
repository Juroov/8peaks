"use client";

import { useState, type FormEvent } from "react";
import { COMPANY, LEADERSHIP } from "@/lib/companyData";
import { ScrollReveal } from "./ScrollReveal";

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
    if (!trimmedName || !trimmedContact) return;

    const suffix = String(
      Math.abs(
        (trimmedName.length * 137 +
          trimmedContact.length * 53 +
          notes.trim().length * 29 +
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
      location: location.trim() || "Location to be confirmed",
      notes: notes.trim(),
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
      className="border-t border-[#e2e0da] bg-[#f6f5f2] px-6 py-24 text-[#111318] md:px-10 lg:py-32"
    >
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-16 items-start">
        <ScrollReveal className="lg:col-span-5 lg:sticky lg:top-28">
          <p className="inline-flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.2em] text-[#e85d1a]">
            <span className="inline-block h-px w-6 bg-[#e85d1a]" aria-hidden="true" />
            Site Quote &amp; Mobilization
          </p>
          <h2
            id="contact-heading"
            className="mt-4 font-display text-5xl font-bold uppercase leading-[0.9] tracking-[-0.02em] text-[#111318] sm:text-6xl"
          >
            Bring 8PEAKS
            <span className="mt-1 block font-serif text-[0.82em] font-normal italic normal-case tracking-normal text-[#5a606c]">
              onto your site.
            </span>
          </h2>
          <p className="mt-5 max-w-[44ch] text-base leading-[1.65] text-[#5a606c]">
            {COMPANY.deliveryFocus} Share your site location across Luzon,
            Visayas, or Mindanao for civil, building, or solar PV mobilization
            planning.
          </p>

          <div className="mt-10 space-y-6 border-t border-[#e2e0da] pt-7">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#e85d1a]">
                Registered Business
              </p>
              <p className="mt-1 font-mono text-xs font-medium tabular-nums text-[#111318]">
                DTI BN No. {COMPANY.dtiNumber} · {COMPANY.dtiScope} Scope
              </p>
              <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[#5a606c]">
                Valid {COMPANY.dtiValidity}
              </p>
            </div>

            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#5a606c]">
                Management Contacts
              </p>
              <ul className="mt-3 divide-y divide-[#e2e0da] text-sm">
                {LEADERSHIP.map((m) => (
                  <li key={m.initials} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5">
                    <span className="font-medium text-[#111318]">{m.name}</span>
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#5a606c]">
                      {m.role}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </ScrollReveal>

        <ScrollReveal delayMs={60} className="lg:col-span-7">
          <div className="rounded-[6px] border border-[#e2e0da] bg-white p-7 sm:p-10">
            {submitted ? (
              <div role="status" aria-live="polite" className="emil-swap-in space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e2e0da] pb-5">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#e85d1a]">
                      Site Brief Prepared
                    </p>
                    <h3 className="mt-1 font-display text-3xl font-bold uppercase text-[#111318]">
                      Ready for Field Review
                    </h3>
                  </div>
                  <span className="rounded-[3px] border border-[#e2e0da] bg-[#f6f5f2] px-3 py-1.5 font-mono text-xs tabular-nums text-[#111318]">
                    REF {submitted.refId}
                  </span>
                </div>

                <dl className="grid grid-cols-1 gap-5 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#5a606c]">
                      Work Scope
                    </dt>
                    <dd className="mt-1 font-medium text-[#111318]">{submitted.selectedScope}</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#5a606c]">
                      Contact Person
                    </dt>
                    <dd className="mt-1 font-medium text-[#111318]">
                      {submitted.name} ({submitted.contact})
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#5a606c]">
                      Project Location
                    </dt>
                    <dd className="mt-1 font-medium text-[#111318]">{submitted.location}</dd>
                  </div>
                </dl>

                {submitted.notes ? (
                  <div className="border-l-2 border-[#e85d1a] bg-[#f6f5f2] px-4 py-3 text-sm text-[#5a606c]">
                    {submitted.notes}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <button
                    type="button"
                    onClick={() => void handleCopySummary()}
                    className="pressable cursor-pointer rounded-full bg-[#111318] px-6 py-3 text-xs font-semibold uppercase tracking-[0.08em] text-white transition-colors hover:bg-[#e85d1a]"
                  >
                    {copied ? "Brief Summary Copied" : "Copy Brief Summary"}
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="pressable cursor-pointer font-mono text-xs uppercase tracking-[0.14em] text-[#5a606c] underline underline-offset-4 hover:text-[#111318]"
                  >
                    Prepare Another Brief
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-6">
                <fieldset>
                  <legend className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#5a606c]">
                    Select Work Scope
                  </legend>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {SCOPES.map((option) => {
                      const active = selectedScope === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setSelectedScope(option)}
                          aria-pressed={active}
                          className={`pressable cursor-pointer rounded-full border px-4 py-2 text-xs font-semibold transition-colors ${
                            active
                              ? "border-[#e85d1a] bg-[#e85d1a] text-white"
                              : "border-[#e2e0da] bg-[#f6f5f2] text-[#111318] hover:border-[#111318]"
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
                      className="block font-mono text-[10px] uppercase tracking-[0.16em] text-[#5a606c]"
                    >
                      Name / Company *
                    </label>
                    <input
                      id="inquiry-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Juan Dela Cruz · Project Engineer"
                      className="mt-2 w-full rounded-[4px] border border-[#e2e0da] bg-[#f6f5f2] px-4 py-3 text-base sm:text-sm text-[#111318] placeholder:text-[#5a606c]/60 focus:border-[#e85d1a] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inquiry-contact"
                      className="block font-mono text-[10px] uppercase tracking-[0.16em] text-[#5a606c]"
                    >
                      Email or Mobile *
                    </label>
                    <input
                      id="inquiry-contact"
                      type="text"
                      required
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      placeholder="engr@company.ph or +63 9XX XXX XXXX"
                      className="mt-2 w-full rounded-[4px] border border-[#e2e0da] bg-[#f6f5f2] px-4 py-3 text-base sm:text-sm text-[#111318] placeholder:text-[#5a606c]/60 focus:border-[#e85d1a] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="inquiry-location"
                    className="block font-mono text-[10px] uppercase tracking-[0.16em] text-[#5a606c]"
                  >
                    Project Location (Municipality / Province)
                  </label>
                  <input
                    id="inquiry-location"
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. Plaridel, Bulacan / Gapan City, Nueva Ecija"
                    className="mt-2 w-full rounded-[4px] border border-[#e2e0da] bg-[#f6f5f2] px-4 py-3 text-base sm:text-sm text-[#111318] placeholder:text-[#5a606c]/60 focus:border-[#e85d1a] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="inquiry-notes"
                    className="block font-mono text-[10px] uppercase tracking-[0.16em] text-[#5a606c]"
                  >
                    Scope Details &amp; Target Mobilization
                  </label>
                  <textarea
                    id="inquiry-notes"
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="PCCP roadway length, building floor count, solar MWp/kWp target, HDPE trenching or grouting volume..."
                    className="mt-2 w-full resize-none rounded-[4px] border border-[#e2e0da] bg-[#f6f5f2] px-4 py-3 text-base sm:text-sm text-[#111318] placeholder:text-[#5a606c]/60 focus:border-[#e85d1a] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                  <button
                    type="submit"
                    className="pressable cursor-pointer rounded-full bg-[#111318] px-7 py-3.5 font-sans text-xs font-semibold uppercase tracking-[0.08em] text-white transition-colors hover:bg-[#e85d1a]"
                  >
                    Prepare Site Quote Brief
                  </button>
                  <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#5a606c] tabular-nums">
                    DTI {COMPANY.dtiNumber} · {COMPANY.country}
                  </span>
                </div>
              </form>
            )}
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
