"use client";

import { useState, type FormEvent } from "react";

const TYPOLOGIES = [
  "Commercial High-Rise",
  "Civic & Infrastructure",
  "Design-Build Residential",
] as const;

type Typology = (typeof TYPOLOGIES)[number];

interface SubmittedBrief {
  refId: string;
  typology: Typology;
  name: string;
  email: string;
  location: string;
  scope: string;
}

export function InquirySection() {
  const [typology, setTypology] = useState<Typology>(TYPOLOGIES[0]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [location, setLocation] = useState("");
  const [scope, setScope] = useState("");
  const [submitted, setSubmitted] = useState<SubmittedBrief | null>(null);

  const buildMailtoHref = (
    selectedTypology: Typology,
    senderName: string,
    senderEmail: string,
    siteLocation: string,
    briefScope: string,
  ): string => {
    const subject = encodeURIComponent(
      `8Peaks Project Brief — ${selectedTypology}`,
    );
    const lines = [
      `Typology: ${selectedTypology}`,
      senderName ? `Contact: ${senderName}` : null,
      senderEmail ? `Email: ${senderEmail}` : null,
      siteLocation ? `Site / Scale: ${siteLocation}` : null,
      briefScope ? `\nProject Scope:\n${briefScope}` : null,
    ].filter(Boolean);
    const body = encodeURIComponent(lines.join("\n"));
    return `mailto:builds@8peaks.build?subject=${subject}&body=${body}`;
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedLocation = location.trim();
    const trimmedScope = scope.trim();
    if (!trimmedName || !trimmedEmail) return;

    const suffix = String(
      Math.abs(
        (trimmedName.length * 137 +
          trimmedEmail.length * 53 +
          trimmedScope.length * 29 +
          Date.now()) %
          9000,
      ) + 1000,
    );

    setSubmitted({
      refId: `8P-26-${suffix}`,
      typology,
      name: trimmedName,
      email: trimmedEmail,
      location: trimmedLocation || "TBD",
      scope: trimmedScope,
    });
  };

  const handleReset = () => {
    setSubmitted(null);
    setName("");
    setEmail("");
    setLocation("");
    setScope("");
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
              05 · Project Inquiry
            </p>
            <h2
              id="contact-heading"
              className="mt-4 font-display text-5xl font-bold uppercase leading-[0.9] tracking-[-0.02em] text-ink-light sm:text-6xl lg:text-7xl"
            >
              Bring 8Peaks
              <span className="mt-1 block font-serif text-[0.82em] font-normal italic normal-case tracking-normal text-amber">
                onto your site.
              </span>
            </h2>
            <p className="mt-6 max-w-[46ch] text-base leading-[1.6] text-ink-light-muted">
              Share your parcel coordinates, structural typology, and target
              schedule. Our self-perform estimators and structural leads respond
              with crane logistics and preliminary pour phasing.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-2 gap-6 border-t border-slate-line pt-6">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-light-muted">
                Response Window
              </p>
              <p className="mt-1 font-mono text-lg font-medium tabular-nums text-ink-light">
                &lt; 24 HRS
              </p>
            </div>
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-light-muted">
                Direct Desk
              </p>
              <a
                href="mailto:builds@8peaks.build"
                className="mt-1 inline-block font-mono text-sm text-amber underline decoration-amber/40 underline-offset-4 transition-colors hover:text-amber-hover hover:decoration-amber"
              >
                builds@8peaks.build
              </a>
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
                      Brief Logged
                    </p>
                    <h3 className="mt-1 font-display text-3xl font-bold uppercase tracking-[-0.01em] text-ink-light">
                      Ready for Structural Review
                    </h3>
                  </div>
                  <span className="border border-slate-line bg-slate-surface px-3 py-1 font-mono text-xs tabular-nums text-amber">
                    REF {submitted.refId}
                  </span>
                </div>

                <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-light-muted">
                      Typology
                    </dt>
                    <dd className="mt-1 text-ink-light">{submitted.typology}</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-light-muted">
                      Contact
                    </dt>
                    <dd className="mt-1 text-ink-light">
                      {submitted.name} ({submitted.email})
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-light-muted">
                      Site / Scale
                    </dt>
                    <dd className="mt-1 text-ink-light">{submitted.location}</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-light-muted">
                      Next Step
                    </dt>
                    <dd className="mt-1 text-ink-light">
                      Estimator handoff via email
                    </dd>
                  </div>
                </dl>

                {submitted.scope && (
                  <div className="border-l-2 border-safety bg-obsidian/50 px-4 py-3 text-sm leading-relaxed text-ink-light-muted">
                    {submitted.scope}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <a
                    href={buildMailtoHref(
                      submitted.typology,
                      submitted.name,
                      submitted.email,
                      submitted.location,
                      submitted.scope,
                    )}
                    className="inline-flex items-center justify-center rounded-full bg-amber px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-ink-dark transition-colors hover:bg-amber-hover"
                  >
                    Open in Email Client
                  </a>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="font-mono text-xs uppercase tracking-[0.14em] text-ink-light-muted underline underline-offset-4 transition-colors hover:text-ink-light"
                  >
                    Submit Another Brief
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-6">
                <fieldset>
                  <legend className="font-mono text-xs uppercase tracking-[0.16em] text-ink-light-muted">
                    Select Build Typology
                  </legend>
                  <div className="mt-3 flex flex-wrap gap-2.5">
                    {TYPOLOGIES.map((option) => {
                      const active = typology === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setTypology(option)}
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
                      Name *
                    </label>
                    <input
                      id="inquiry-name"
                      name="name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Morgan Reyes"
                      className="mt-1.5 w-full border border-slate-line bg-obsidian px-3.5 py-2.5 text-sm text-ink-light placeholder:text-ink-light-muted/55 transition-colors focus:border-safety"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inquiry-email"
                      className="block font-mono text-[11px] uppercase tracking-[0.14em] text-ink-light-muted"
                    >
                      Work Email *
                    </label>
                    <input
                      id="inquiry-email"
                      name="email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="m.reyes@developer.com"
                      className="mt-1.5 w-full border border-slate-line bg-obsidian px-3.5 py-2.5 text-sm text-ink-light placeholder:text-ink-light-muted/55 transition-colors focus:border-safety"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="inquiry-location"
                    className="block font-mono text-[11px] uppercase tracking-[0.14em] text-ink-light-muted"
                  >
                    City &amp; Approximate Scale
                  </label>
                  <input
                    id="inquiry-location"
                    name="location"
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Denver, CO · 18–24 floors · 32,000 m²"
                    className="mt-1.5 w-full border border-slate-line bg-obsidian px-3.5 py-2.5 text-sm text-ink-light placeholder:text-ink-light-muted/55 transition-colors focus:border-safety"
                  />
                </div>

                <div>
                  <label
                    htmlFor="inquiry-scope"
                    className="block font-mono text-[11px] uppercase tracking-[0.14em] text-ink-light-muted"
                  >
                    Structural Scope &amp; Target Groundbreaking
                  </label>
                  <textarea
                    id="inquiry-scope"
                    name="scope"
                    rows={3}
                    value={scope}
                    onChange={(e) => setScope(e.target.value)}
                    placeholder="Deep excavation, post-tensioned core, curtain wall package, target Q3 mobilization..."
                    className="mt-1.5 w-full resize-none border border-slate-line bg-obsidian px-3.5 py-2.5 text-sm text-ink-light placeholder:text-ink-light-muted/55 transition-colors focus:border-safety"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center rounded-full bg-amber px-6 py-3 font-sans text-xs font-semibold uppercase tracking-[0.08em] text-ink-dark transition-colors hover:bg-amber-hover"
                  >
                    Send Project Brief
                  </button>
                  <a
                    href={buildMailtoHref(
                      typology,
                      name.trim(),
                      email.trim(),
                      location.trim(),
                      scope.trim(),
                    )}
                    className="font-mono text-xs uppercase tracking-[0.12em] text-ink-light-muted underline decoration-slate-line underline-offset-4 transition-colors hover:text-amber hover:decoration-amber"
                  >
                    Email builds@8peaks.build
                  </a>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
