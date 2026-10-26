"use client";

import { motion } from "motion/react";
import {
  ArrowRight,
  BadgeCheck,
  Check,
  ChevronDown,
  Download,
  FileCheck2,
} from "lucide-react";
import { GrainGradient } from "@paper-design/shaders-react";
import { Container } from "@/components/shared/container";
import { SectionHeader } from "@/components/shared/section-header";
import { ScrollReveal } from "@/components/shared/scroll-reveal";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/*  Step 1: Registration — upload the COR, we read the rest            */
/* ------------------------------------------------------------------ */

const registrationFields = [
  { label: "Registered name", value: "El Nido Island Tours" },
  { label: "TIN", value: "009-483-215-00000" },
  { label: "Branch code", value: "00000" },
  { label: "Tax type", value: "VAT (12%)" },
];

function RegisterVisual() {
  return (
    <div className="rounded-xl rounded-b-none bg-card p-4">
      {/* Panel header */}
      <motion.div
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: false }}
        transition={{ delay: 0.2, duration: 0.4 }}
        className="mb-3 flex items-center justify-between"
      >
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          BIR registration
        </span>
        <span className="text-[10px] text-muted-foreground">BIR 2303 on file</span>
      </motion.div>

      {/* Uploaded document */}
      <motion.div
        initial={{ opacity: 0, x: -14 }}
        whileInView={{ opacity: 1, x: 0 }}
        viewport={{ once: false }}
        transition={{ delay: 0.3, duration: 0.4 }}
        className="mb-2 flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2.5 dark:border-emerald-900 dark:bg-emerald-950/30"
      >
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300">
          <FileCheck2 className="size-3.5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-foreground">BIR Form 2303 (COR)</p>
          <p className="text-[10px] text-muted-foreground">bir-2303-el-nido.pdf · 412 KB</p>
        </div>
        <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
          <BadgeCheck className="size-3" /> Verified
        </span>
      </motion.div>

      {/* Fields we read from it */}
      <div className="space-y-1.5">
        {registrationFields.map((field, i) => (
          <motion.div
            key={field.label}
            initial={{ opacity: 0, y: 6 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: false }}
            transition={{ delay: 0.4 + i * 0.08, duration: 0.3 }}
            className="flex items-center justify-between rounded-md bg-muted/40 px-3 py-1.5"
          >
            <span className="text-[10px] text-muted-foreground">{field.label}</span>
            <span className="font-mono text-[10px] font-semibold text-foreground">
              {field.value}
            </span>
          </motion.div>
        ))}
      </div>

      <motion.div
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: false }}
        transition={{ delay: 0.8, duration: 0.3 }}
        className="mt-3 flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-border py-2 text-[10px] font-medium text-muted-foreground"
      >
        <span>+ Replace document</span>
      </motion.div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Step 2: Log a sale — one form, VAT included, books handled         */
/* ------------------------------------------------------------------ */

function LogSaleVisual() {
  return (
    <div className="rounded-xl rounded-b-none bg-card p-4">
      <motion.div
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: false }}
        transition={{ delay: 0.2, duration: 0.4 }}
        className="mb-3"
      >
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          New sale
        </span>
      </motion.div>

      {/* Amount, as the customer paid it */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: false }}
        transition={{ delay: 0.3, duration: 0.4 }}
        className="mb-3 rounded-lg border border-border bg-card px-3 py-2.5"
      >
        <p className="text-[10px] text-muted-foreground">Amount received</p>
        <p className="text-lg font-bold tabular-nums text-foreground">₱12,500.00</p>
      </motion.div>

      {/* What it was for */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: false }}
        transition={{ delay: 0.45, duration: 0.4 }}
        className="mb-2.5"
      >
        <label className="mb-1 block text-[10px] font-medium text-muted-foreground">
          What was it for?
        </label>
        <div className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2">
          <div className="flex items-center gap-2">
            <div className="size-2 rounded-full bg-emerald-500" />
            <span className="text-xs font-medium text-foreground">
              Island hopping tour · 4 guests
            </span>
          </div>
          <ChevronDown className="size-3 text-muted-foreground" />
        </div>
      </motion.div>

      {/* The accounts, filled in for them */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: false }}
        transition={{ delay: 0.6, duration: 0.4 }}
        className="mb-3 grid grid-cols-2 gap-2"
      >
        <div>
          <label className="mb-1 block text-[10px] font-medium text-muted-foreground">
            Debit
          </label>
          <div className="rounded-lg border border-emerald-300 bg-emerald-50/50 px-3 py-2 dark:border-emerald-800 dark:bg-emerald-950/30">
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              1020 · Cash
            </span>
          </div>
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-medium text-muted-foreground">
            Credit
          </label>
          <div className="rounded-lg border border-border bg-card px-3 py-2">
            <span className="text-xs font-semibold text-foreground">
              4100 · Tours
            </span>
          </div>
        </div>
      </motion.div>

      {/* Balanced + VAT split */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        whileInView={{ opacity: 1, scale: 1 }}
        viewport={{ once: false }}
        transition={{ delay: 0.75, duration: 0.35 }}
        className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-50 py-1.5 dark:bg-emerald-950/40"
      >
        <Check className="size-3 text-emerald-600 dark:text-emerald-400" />
        <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
          Balanced · VAT ₱1,339.29 of ₱12,500.00
        </span>
      </motion.div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Step 3: File — the books the BIR asks for, ready to hand over      */
/* ------------------------------------------------------------------ */

const birReports = [
  { name: "Sales Book", detail: "112 entries · Q3 2026", amount: "₱418,250.00" },
  { name: "Purchase Book", detail: "64 entries · Q3 2026", amount: "₱196,480.00" },
  { name: "2550Q (VAT)", detail: "Jul – Sep 2026", amount: "₱24,170.00" },
  { name: "Trial Balance", detail: "as of 30 Sep 2026", amount: "Balanced" },
];

function FileVisual() {
  return (
    <div className="rounded-xl rounded-b-none bg-card p-4">
      <motion.div
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: false }}
        transition={{ delay: 0.2, duration: 0.4 }}
        className="mb-3 flex items-center justify-between"
      >
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          BIR reports
        </span>
        <span className="rounded-md border border-border bg-card px-2 py-0.5 text-[10px] text-muted-foreground">
          Q3 2026
        </span>
      </motion.div>

      <div className="space-y-1.5">
        {birReports.map((report, i) => (
          <motion.div
            key={report.name}
            initial={{ opacity: 0, x: -10 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: false }}
            transition={{ delay: 0.3 + i * 0.1, duration: 0.35 }}
            className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2"
          >
            <div>
              <p className="text-xs font-semibold text-foreground">{report.name}</p>
              <p className="text-[10px] text-muted-foreground">{report.detail}</p>
            </div>
            <span className="font-mono text-[11px] font-semibold tabular-nums text-foreground">
              {report.amount}
            </span>
          </motion.div>
        ))}
      </div>

      <motion.div
        initial={{ opacity: 0, y: 6 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: false }}
        transition={{ delay: 0.75, duration: 0.35 }}
        className="mt-3 flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2 text-[10px] font-semibold text-white"
      >
        <Download className="size-3" />
        Download CSV
      </motion.div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Steps data                                                        */
/* ------------------------------------------------------------------ */

const steps = [
  {
    step: 1,
    title: "Upload your COR",
    subtitle:
      "Drop in your BIR Form 2303 and we copy the TIN, branch code, RDO and tax type for you.",
    visual: <RegisterVisual />,
  },
  {
    step: 2,
    title: "Log the day's takings",
    subtitle:
      "Record a sale or a receipt in seconds. The double-entry, the VAT split and the books happen behind the screen.",
    visual: <LogSaleVisual />,
  },
  {
    step: 3,
    title: "Hand over the books",
    subtitle:
      "Sales Book, Purchase Book and 2550Q figures, ready for your bookkeeper or the BIR portal.",
    visual: <FileVisual />,
  },
];

/* ------------------------------------------------------------------ */
/*  Dashed connector SVG                                              */
/* ------------------------------------------------------------------ */

function DashedConnectors() {
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-[140px] hidden md:block"
      aria-hidden="true"
    >
      <svg className="absolute inset-x-0 top-0 h-px w-full" preserveAspectRatio="none">
        <line
          x1="16.666%"
          y1="0"
          x2="83.333%"
          y2="0"
          stroke="currentColor"
          className="text-emerald-300 dark:text-emerald-800"
          strokeWidth="2"
          strokeDasharray="8 6"
        />
      </svg>

      {/* Arrow circles at connection points */}
      {[33.333, 66.666].map((pct) => (
        <div
          key={pct}
          className="absolute top-0 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center"
          style={{ left: `${pct}%` }}
        >
          <div className="flex size-7 items-center justify-center rounded-full border-2 border-dashed border-emerald-300 bg-background dark:border-emerald-800">
            <ArrowRight className="size-3 text-emerald-500 dark:text-emerald-400" />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Main export                                                       */
/* ------------------------------------------------------------------ */

export function HowItWorks() {
  return (
    <section className="py-16 md:py-20">
      <Container>
        <SectionHeader
          badge="How it works"
          title="Compliant books, without the accounting course"
          subtitle="Three steps from a shoebox of receipts to records the BIR can read."
        />

        <div className="relative grid grid-cols-1 gap-6 md:grid-cols-3">
          <DashedConnectors />

          {steps.map((item, i) => (
            <ScrollReveal key={item.step} delay={i * 0.12}>
              <motion.div
                whileHover={{ y: -4 }}
                transition={{ duration: 0.25, ease: "easeOut" }}
                className="relative flex h-full flex-col rounded-2xl border border-border bg-card transition-colors hover:border-emerald-300/50 dark:hover:border-emerald-700/50"
              >
                {/* Visual mockup area */}
                <div className="relative overflow-hidden rounded-t-2xl p-4 pb-0">
                  <GrainGradient
                    className="pointer-events-none !absolute !inset-0 !rounded-none"
                    width="100%"
                    height="100%"
                    colors={["#d1fae5", "#a7f3d0", "#6ee7b7", "#34d399", "#10b981", "#34d399", "#a7f3d0"]}
                    colorBack="#34d399"
                    softness={1}
                    intensity={0.8}
                    noise={0.9}
                    shape="wave"
                    scale={3.5}
                    speed={0.2}
                  />
                  <div className="relative">{item.visual}</div>
                </div>

                {/* Text content */}
                <div className="flex flex-1 flex-col p-5 pt-4">
                  {/* Step badge */}
                  <div className="mb-3 flex items-center gap-2">
                    <div className="flex size-6 items-center justify-center rounded-full bg-emerald-500 text-[10px] font-bold text-white">
                      {item.step}
                    </div>
                    <div className="h-px flex-1 bg-border" />
                  </div>

                  <h3 className="text-lg font-semibold text-foreground">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    {item.subtitle}
                  </p>
                </div>
              </motion.div>
            </ScrollReveal>
          ))}
        </div>

        <p className={cn("mt-8 text-center text-xs text-muted-foreground")}>
          Already keeping books elsewhere? Import them from CSV instead of starting over.
        </p>
      </Container>
    </section>
  );
}
