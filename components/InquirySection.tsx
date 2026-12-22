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
      className="relative border-t border-slate-line bg-obsidian px-4 py-24 text-ink-light sm:px-6 lg:px-8 lg:py-32"
    >
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-16">
        <div className="flex flex-col justify-between lg:col-span-5">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-safety">
              06 · Site Quote &amp; Mobilization
            </p>
            <h2
              id="contact-heading"
              className="mt-4 font-display text-5xl font-bold uppercase leading-[0.9] tracking-[-0.02em] text-ink-light sm:text-6xl lg:text-7xl"
            >
              Bring 8PEAKS
              <span className="mt-1 block font-serif text-[0.82em] font-normal italic normal-case tracking-normal text-amber">
                onto your site.
              </span>
            </h2>
            <p className="mt-6 max-w-[46ch] text-base leading-[1.6] text-ink-light-muted">
              {COMPANY.deliveryFocus} Share your site location across Luzon,
              Visayas, or Mindanao for civil, building, or solar PV mobilization
              planning.
            </p>
          </div>

          <div className="mt-10 space-y-6 border-t border-slate-line pt-6">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-safety">
                Registered Business
              </p>
              <p className="mt-1 font-mono text-xs font-medium tabular-nums text-ink-light">
                DTI BN No. {COMPANY.dtiNumber} · {COMPANY.dtiScope} Scope
              </p>
              <p className="mt-0.5 font-mono text-[11px] tabular-nums text-ink-light-muted">
                Valid {COMPANY.dtiValidity}
              </p>
            </div>

            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-light-muted">
                Management Contacts
              </p>
              <ul className="mt-2.5 space-y-2 text-sm">
                {LEADERSHIP.map((member) => (
                  <li
                    key={member.initials}
                    className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-line/60 pb-2 last:border-b-0 last:pb-0"
                  >
                    <span className="font-medium text-ink-light">
                      {member.name}
                    </span>
                    <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-light-muted">
                      {member.role}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <div className="border border-slate-line bg-slate-deep p-6 sm:p-8">
            {submitted ? (
              <div role="status" aria-live="polite" className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-line pb-5">
                  <div>
                    <p className="font-mono text-xs uppercase tracking-[0.16em] text-safety">
                      Site Brief Prepared
                    </p>
                    <h3 className="mt-1 font-display text-3xl font-bold uppercase tracking-[-0.01em] text-ink-light">
                      Ready for Field Review
                    </h3>
                  </div>
                  <span className="border border-slate-line bg-slate-surface px-3 py-1 font-mono text-xs tabular-nums text-amber">
                    REF {submitted.refId}
                  </span>
                </div>

                <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-light-muted">
                      Work Scope
                    </dt>
                    <dd className="mt-1 text-ink-light">
                      {submitted.selectedScope}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-light-muted">
                      Contact Person
                    </dt>
                    <dd className="mt-1 text-ink-light">
                      {submitted.name} ({submitted.contact})
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-light-muted">
                      Project Location
                    </dt>
                    <dd className="mt-1 text-ink-light">
                      {submitted.location}
                    </dd>
                  </div>
                </dl>

                {submitted.notes && (
                  <div className="border-l-2 border-safety bg-obsidian/50 px-4 py-3 text-sm leading-relaxed text-ink-light-muted">
                    {submitted.notes}
                  </div>
                )}

                <p className="font-mono text-[11px] leading-relaxed text-ink-light-muted">
                  This local brief does not transmit data externally. Copy the
                  formatted scope summary below to attach to your tender invite
                  or site inquiry with {COMPANY.name}.
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleCopySummary()}
                    className="inline-flex items-center justify-center rounded-full bg-amber px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-ink-dark transition-colors hover:bg-amber-hover"
                  >
                    {copied ? "Brief Summary Copied" : "Copy Brief Summary"}
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="font-mono text-xs uppercase tracking-[0.14em] text-ink-light-muted underline underline-offset-4 transition-colors hover:text-ink-light"
                  >
                    Prepare Another Brief
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-6">
                <fieldset>
                  <legend className="font-mono text-xs uppercase tracking-[0.16em] text-ink-light-muted">
                    Select Work Scope
                  </legend>
                  <div className="mt-3 flex flex-wrap gap-2.5">
                    {SCOPES.map((option) => {
                      const active = selectedScope === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setSelectedScope(option)}
                          aria-pressed={active}
                          className={`rounded-full border px-4 py-2 font-sans text-xs font-semibold tracking-[0.02em] transition-colors ${
                            active
                              ? "border-safety bg-safety text-ink-dark"
                              : "border-slate-line bg-slate-surface text-ink-light hover:border-ink-light-muted"
                          }`}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="inquiry-name"
                      className="block font-mono text-[11px] uppercase tracking-[0.14em] text-ink-light-muted"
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
                      className="mt-1.5 w-full border border-slate-line bg-obsidian px-3.5 py-2.5 text-sm text-ink-light placeholder:text-ink-light-muted/55 transition-colors focus:border-safety"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inquiry-contact"
                      className="block font-mono text-[11px] uppercase tracking-[0.14em] text-ink-light-muted"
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
                      className="mt-1.5 w-full border border-slate-line bg-obsidian px-3.5 py-2.5 text-sm text-ink-light placeholder:text-ink-light-muted/55 transition-colors focus:border-safety"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="inquiry-location"
                    className="block font-mono text-[11px] uppercase tracking-[0.14em] text-ink-light-muted"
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
                    className="mt-1.5 w-full border border-slate-line bg-obsidian px-3.5 py-2.5 text-sm text-ink-light placeholder:text-ink-light-muted/55 transition-colors focus:border-safety"
                  />
                </div>

                <div>
                  <label
                    htmlFor="inquiry-notes"
                    className="block font-mono text-[11px] uppercase tracking-[0.14em] text-ink-light-muted"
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
                    className="mt-1.5 w-full resize-none border border-slate-line bg-obsidian px-3.5 py-2.5 text-sm text-ink-light placeholder:text-ink-light-muted/55 transition-colors focus:border-safety"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center rounded-full bg-amber px-6 py-3 font-sans text-xs font-semibold uppercase tracking-[0.08em] text-ink-dark transition-colors hover:bg-amber-hover"
                  >
                    Prepare Site Quote Brief
                  </button>
                  <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-light-muted">
                    DTI {COMPANY.dtiNumber} · {COMPANY.country}
                  </span>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
