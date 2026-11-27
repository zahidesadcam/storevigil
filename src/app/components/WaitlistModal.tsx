"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, X } from "lucide-react";
import type { WaitlistPlan } from "@/lib/types";

export interface WaitlistPlanOption {
  id: WaitlistPlan;
  name: string;
  price: string;
  blurb: string;
}

interface Props {
  open: boolean;
  initialPlan: WaitlistPlan;
  billing: "monthly" | "annual";
  plans: WaitlistPlanOption[];
  onClose: () => void;
}

type Phase = "idle" | "submitting" | "success";

export default function WaitlistModal({
  open,
  initialPlan,
  billing,
  plans,
  onClose,
}: Props) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const emailRef = useRef<HTMLInputElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const [plan, setPlan] = useState<WaitlistPlan>(initialPlan);
  const [email, setEmail] = useState("");
  const [storeUrl, setStoreUrl] = useState("");
  const [note, setNote] = useState("");
  const [company, setCompany] = useState(""); // honeypot
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [alreadyOnList, setAlreadyOnList] = useState(false);

  // Each time the modal opens: reset the form, remember who had focus, focus the email field.
  useEffect(() => {
    if (!open) return;
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    setPlan(initialPlan);
    setPhase("idle");
    setError(null);
    setAlreadyOnList(false);
    const t = window.setTimeout(() => emailRef.current?.focus(), 30);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.clearTimeout(t);
      document.body.style.overflow = prevOverflow;
      returnFocusRef.current?.focus?.();
    };
  }, [open, initialPlan]);

  // Esc closes, Tab stays inside the dialog.
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== "Tab" || !dialogRef.current) return;
      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), textarea:not([disabled])'
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (phase === "submitting") return;
    setError(null);
    setPhase("submitting");
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          storeUrl,
          plan,
          billing,
          note,
          company,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        created?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Something went wrong. Please try again.");
      }
      setAlreadyOnList(data.created === false);
      setPhase("success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setPhase("idle");
    }
  }

  const inputClass =
    "w-full rounded-lg border border-[#3c4a42] bg-[#0b0e14] px-3 py-2.5 text-[13px] text-[#e1e2eb] placeholder:text-[#5f6d65] outline-none transition focus:border-[#4edea3] focus:ring-1 focus:ring-[#4edea3]/40";

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="waitlist-title"
        className="relative max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-[#3c4a42] bg-[#1d2026] p-6 shadow-2xl sm:max-w-[480px] sm:rounded-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3 rounded-md p-1.5 text-[#86948a] transition hover:bg-[#272a31] hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        {phase === "success" ? (
          <div className="py-4 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#4edea3]/15 text-[#4edea3]">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h2
              id="waitlist-title"
              className="mb-2 text-[20px] font-semibold text-[#e1e2eb]"
            >
              {alreadyOnList ? "You're already on the list" : "You're on the list"}
            </h2>
            <p className="mx-auto mb-6 max-w-[340px] text-[13px] leading-relaxed text-[#bbcabf]">
              {alreadyOnList
                ? "We updated your details. "
                : "Thanks! "}
              Early access is rolled out by hand, so you&apos;ll get an email when your
              slot opens. No card needed, and nothing is charged.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center rounded-lg bg-[#10b981] px-5 py-2.5 text-[13px] font-semibold text-[#002113] transition hover:bg-[#4edea3] cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <h2
              id="waitlist-title"
              className="mb-1 pr-8 text-[20px] font-semibold text-[#e1e2eb]"
            >
              Join the early-access list
            </h2>
            <p className="mb-5 text-[13px] leading-relaxed text-[#bbcabf]">
              StoreVigil is in private beta. Leave your email and we&apos;ll invite you
              as spots open. Free during beta, no card required.
            </p>

            <fieldset className="mb-4">
              <legend className="mb-2 text-[12px] font-medium text-[#bbcabf]">
                Which plan fits you best?
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {plans.map((p) => {
                  const selected = plan === p.id;
                  return (
                    <label
                      key={p.id}
                      className={`cursor-pointer rounded-lg border px-2.5 py-2 text-center transition ${
                        selected
                          ? "border-[#4edea3] bg-[#4edea3]/10"
                          : "border-[#3c4a42] bg-[#0b0e14] hover:border-[#4edea3]/50"
                      }`}
                    >
                      <input
                        type="radio"
                        name="plan"
                        value={p.id}
                        checked={selected}
                        onChange={() => setPlan(p.id)}
                        className="sr-only"
                      />
                      <div className="text-[13px] font-semibold text-[#e1e2eb]">
                        {p.name}
                      </div>
                      <div className="font-mono text-[11px] text-[#4edea3]">
                        {p.price}/mo
                      </div>
                    </label>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-[#86948a]">
                {plans.find((p) => p.id === plan)?.blurb}
              </p>
            </fieldset>

            <div className="mb-3">
              <label
                htmlFor="wl-email"
                className="mb-1.5 block text-[12px] font-medium text-[#bbcabf]"
              >
                Email
              </label>
              <input
                ref={emailRef}
                id="wl-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@yourstore.com"
                className={inputClass}
              />
            </div>

            <div className="mb-3">
              <label
                htmlFor="wl-store"
                className="mb-1.5 block text-[12px] font-medium text-[#bbcabf]"
              >
                Store URL{" "}
                <span className="font-normal text-[#86948a]">
                  (agencies: one example client store is fine)
                </span>
              </label>
              <input
                id="wl-store"
                type="text"
                inputMode="url"
                autoComplete="url"
                value={storeUrl}
                onChange={(e) => setStoreUrl(e.target.value)}
                placeholder="mystore.com"
                className={inputClass}
              />
            </div>

            <div className="mb-4">
              <label
                htmlFor="wl-note"
                className="mb-1.5 block text-[12px] font-medium text-[#bbcabf]"
              >
                How do you find out today when checkout breaks?{" "}
                <span className="font-normal text-[#86948a]">(optional)</span>
              </label>
              <textarea
                id="wl-note"
                rows={2}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. a customer emails us, or we notice sales dropped"
                className={`${inputClass} resize-none`}
              />
            </div>

            {/* Honeypot: hidden from people and screen readers, bots fill it in. */}
            <div
              aria-hidden="true"
              className="absolute left-[-9999px] h-0 w-0 overflow-hidden"
            >
              <label>
                Company
                <input
                  type="text"
                  name="company"
                  tabIndex={-1}
                  autoComplete="off"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                />
              </label>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-3 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-[12px] text-red-300"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={phase === "submitting"}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#10b981] py-3 text-[13px] font-bold text-[#002113] shadow-md transition hover:bg-[#4edea3] disabled:cursor-not-allowed disabled:opacity-70 cursor-pointer"
            >
              {phase === "submitting" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Saving…</span>
                </>
              ) : (
                <span>Request early access</span>
              )}
            </button>
            <p className="mt-3 text-center text-[11px] text-[#86948a]">
              We only use your email for StoreVigil early-access updates.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
