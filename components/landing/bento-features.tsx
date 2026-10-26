"use client";

import { motion } from "motion/react";
import {
  BadgeCheck,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Hash,
  History,
  Landmark,
  Percent,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { GrainGradient } from "@paper-design/shaders-react";
import { Container } from "@/components/shared/container";
import { SectionHeader } from "@/components/shared/section-header";
import { ScrollReveal } from "@/components/shared/scroll-reveal";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/*  Shared: Mini window chrome for mockup areas                       */
/* ------------------------------------------------------------------ */

function WindowChrome({ children, title }: { children: React.ReactNode; title: string }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card shadow-sm">
      {/* Title bar */}
      <div className="flex items-center gap-2 border-b border-border bg-muted/60 px-3 py-2">
        <div className="flex items-center gap-1.5">
          <div className="size-2 rounded-full bg-rose-400/70" />
          <div className="size-2 rounded-full bg-amber-400/70" />
          <div className="size-2 rounded-full bg-emerald-400/70" />
        </div>
        <span className="text-[10px] font-medium text-muted-foreground">{title}</span>
      </div>
      {/* Content */}
      <div className="p-3">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Mockup 1: BIR registration — the COR that unlocks the books        */
/* ------------------------------------------------------------------ */

function RegistrationMockup() {
  const rows = [
    { label: "TIN", value: "009-483-215-00000" },
    { label: "Branch code", value: "00000" },
    { label: "RDO code", value: "086" },
    { label: "Tax type", value: "VAT (12%)" },
  ];

  return (
    <WindowChrome title="Settings — BIR registration">
      {/* Status row */}
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: false }}
        transition={{ delay: 0.15, duration: 0.3 }}
        className="mb-2.5 flex items-center justify-between rounded-md border border-emerald-200 bg-emerald-50/70 px-2.5 py-2 dark:border-emerald-900 dark:bg-emerald-950/30"
      >
        <span className="flex items-center gap-1.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
          <BadgeCheck className="size-3.5" />
          BIR registration verified
        </span>
        <span className="text-[9px] text-emerald-700/70 dark:text-emerald-400/70">
          bir-2303.pdf
        </span>
      </motion.div>

      {/* Details read from the certificate */}
      <div className="space-y-1">
        {rows.map((row, i) => (
          <motion.div
            key={row.label}
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: false }}
            transition={{ delay: 0.25 + i * 0.07, duration: 0.3 }}
            className={cn(
              "flex items-center justify-between px-2.5 py-1.5 text-[11px]",
              i % 2 === 0 ? "bg-muted/40" : "bg-card"
            )}
          >
            <span className="text-muted-foreground">{row.label}</span>
            <span className="font-mono font-medium text-foreground">{row.value}</span>
          </motion.div>
        ))}
      </div>

      <motion.div
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: false }}
        transition={{ delay: 0.6, duration: 0.3 }}
        className="mt-2.5 flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 dark:border-amber-900 dark:bg-amber-950/20"
      >
        <ShieldCheck className="mt-0.5 size-3 shrink-0 text-amber-600 dark:text-amber-400" />
        <span className="text-[10px] leading-snug text-amber-800 dark:text-amber-300">
          Finalising invoices and printing BIR reports stay locked until this is verified.
        </span>
      </motion.div>
    </WindowChrome>
  );
}

/* ------------------------------------------------------------------ */
/*  Mockup 2: BIR reports — four books, one button                    */
/* ------------------------------------------------------------------ */

function BirReportsMockup() {
  const tabs = ["Sales Book", "Purchase Book", "2550Q", "Trial Balance"];

  const rows = [
    { date: "Sep 03", ref: "INV-0104", name: "El Nido Island Tours", amount: "12,500.00" },
    { date: "Sep 11", ref: "INV-0105", name: "Lagen Resort", amount: "8,940.00" },
    { date: "Sep 18", ref: "INV-0106", name: "Walk-in · 4 guests", amount: "4,200.00" },
  ];

  return (
    <WindowChrome title="BIR reports — Q3 2026">
      {/* Tabs */}
      <div className="mb-2.5 flex items-center gap-1">
        {tabs.map((tab, i) => (
          <span
            key={tab}
            className={cn(
              "rounded px-1.5 py-0.5 text-[9px] font-medium",
              i === 0 ? "bg-foreground text-background" : "bg-muted text-muted-foreground"
            )}
          >
            {tab}
          </span>
        ))}
      </div>

      {/* Sales book rows */}
      <div className="overflow-hidden rounded-md border border-border">
        <div className="grid grid-cols-[46px_54px_1fr_64px] bg-muted/80 px-2 py-1.5">
          {["Date", "Invoice", "Customer", "Amount"].map((col) => (
            <span
              key={col}
              className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground"
            >
              {col}
            </span>
          ))}
        </div>
        {rows.map((row, i) => (
          <motion.div
            key={row.ref}
            initial={{ opacity: 0, y: 5 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: false }}
            transition={{ delay: 0.2 + i * 0.08, duration: 0.3 }}
            className={cn(
              "grid grid-cols-[46px_54px_1fr_64px] px-2 py-1.5 text-[10px]",
              i % 2 === 0 ? "bg-card" : "bg-muted/30"
            )}
          >
            <span className="text-muted-foreground">{row.date}</span>
            <span className="font-mono text-muted-foreground">{row.ref}</span>
            <span className="truncate font-medium text-foreground">{row.name}</span>
            <span className="text-right font-medium tabular-nums text-foreground">
              {row.amount}
            </span>
          </motion.div>
        ))}
        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: false }}
          transition={{ delay: 0.55, duration: 0.3 }}
          className="grid grid-cols-[46px_54px_1fr_64px] border-t border-border bg-muted/50 px-2 py-1.5 text-[10px]"
        >
          <span />
          <span />
          <span className="font-semibold text-muted-foreground">Total</span>
          <span className="text-right font-bold tabular-nums text-foreground">25,640.00</span>
        </motion.div>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 4 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: false }}
        transition={{ delay: 0.7, duration: 0.3 }}
        className="mt-2 flex items-center justify-between rounded-md border border-border bg-muted/40 px-2.5 py-1.5"
      >
        <span className="text-[9px] text-muted-foreground">
          Voided invoices stay listed, excluded from totals
        </span>
        <span className="flex items-center gap-1 text-[9px] font-semibold text-emerald-600 dark:text-emerald-400">
          <Download className="size-2.5" /> CSV
        </span>
      </motion.div>
    </WindowChrome>
  );
}

/* ------------------------------------------------------------------ */
/*  Mockup 3: Simple Mode — two buttons instead of a ledger           */
/* ------------------------------------------------------------------ */

function SimpleModeMockup() {
  return (
    <WindowChrome title="Simple Mode">
      {/* Toggle */}
      <motion.div
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: false }}
        transition={{ delay: 0.15, duration: 0.3 }}
        className="mb-3 flex items-center justify-between rounded-md bg-muted/50 px-2.5 py-1.5"
      >
        <span className="text-[10px] font-medium text-muted-foreground">
          Simple Mode
        </span>
        <span className="flex items-center gap-1.5">
          <span className="relative h-4 w-7 rounded-full bg-emerald-500">
            <span className="absolute top-0.5 left-3.5 size-3 rounded-full bg-white shadow-sm" />
          </span>
          <span className="text-[9px] font-semibold text-emerald-600 dark:text-emerald-400">
            On
          </span>
        </span>
      </motion.div>

      {/* Two actions, no jargon */}
      <div className="grid grid-cols-2 gap-2">
        {[
          { label: "Money in", hint: "A sale", icon: Zap, tone: "emerald" as const },
          { label: "Money out", hint: "An expense", icon: FileText, tone: "amber" as const },
        ].map((action, i) => (
          <motion.div
            key={action.label}
            initial={{ opacity: 0, y: 8 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: false }}
            transition={{ delay: 0.25 + i * 0.1, duration: 0.3 }}
            className={cn(
              "rounded-md border px-2.5 py-3 text-center",
              action.tone === "emerald"
                ? "border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30"
                : "border-amber-200 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/20"
            )}
          >
            <action.icon
              className={cn(
                "mx-auto size-4",
                action.tone === "emerald"
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-amber-600 dark:text-amber-400"
              )}
            />
            <p className="mt-1 text-[11px] font-semibold text-foreground">{action.label}</p>
            <p className="text-[9px] text-muted-foreground">{action.hint}</p>
          </motion.div>
        ))}
      </div>

      {/* Hidden ledgers */}
      <motion.div
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: false }}
        transition={{ delay: 0.5, duration: 0.3 }}
        className="mt-2.5 space-y-1"
      >
        {["Journal entries", "Chart of accounts", "Trial balance"].map((row) => (
          <div
            key={row}
            className="flex items-center justify-between rounded-md border border-dashed border-border px-2.5 py-1"
          >
            <span className="text-[9px] text-muted-foreground/70 line-through">{row}</span>
            <span className="text-[8px] uppercase tracking-wider text-muted-foreground/50">
              hidden
            </span>
          </div>
        ))}
      </motion.div>
    </WindowChrome>
  );
}

/* ------------------------------------------------------------------ */
/*  Mockup 4: Audit trail — who did what, and it cannot be edited     */
/* ------------------------------------------------------------------ */

function AuditTrailMockup() {
  const events = [
    {
      user: "MS",
      name: "Maria Santos",
      action: "Finalised invoice",
      entity: "INV-0104",
      time: "2 min ago",
      icon: CheckCircle2,
      color: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300",
    },
    {
      user: "JC",
      name: "Jose Cruz",
      action: "Voided invoice (wrong customer)",
      entity: "INV-0103",
      time: "18 min ago",
      icon: History,
      color: "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300",
    },
    {
      user: "MS",
      name: "Maria Santos",
      action: "Uploaded BIR 2303",
      entity: "Registration",
      time: "1 hour ago",
      icon: FileText,
      color: "bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300",
    },
    {
      user: "SYS",
      name: "System",
      action: "Locked books for Aug 2026",
      entity: "Period lock",
      time: "3 hours ago",
      icon: ShieldCheck,
      color: "bg-slate-100 text-slate-700 dark:bg-slate-800/60 dark:text-slate-300",
    },
  ];

  return (
    <WindowChrome title="Audit trail — append-only">
      {/* Timeline feed */}
      <div className="relative space-y-0">
        <div className="absolute left-[15px] top-2 bottom-2 w-px bg-border" />

        {events.map((evt, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: false }}
            transition={{ delay: 0.15 + i * 0.1, duration: 0.3, ease: "easeOut" }}
            className="relative flex items-start gap-3 py-2"
          >
            <div className="relative z-10 flex size-[30px] shrink-0 items-center justify-center rounded-full bg-muted text-[9px] font-bold text-muted-foreground ring-2 ring-card">
              {evt.user}
            </div>

            <div className="min-w-0 flex-1 rounded-md border border-border bg-card px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 truncate">
                  <span className="text-[11px] font-semibold text-foreground">{evt.name}</span>
                  <span className="text-[10px] text-muted-foreground">{evt.action}</span>
                </div>
                <span className="shrink-0 text-[9px] text-muted-foreground/60">{evt.time}</span>
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                <div
                  className={cn(
                    "flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-medium",
                    evt.color
                  )}
                >
                  <evt.icon className="size-2.5" />
                  {evt.entity}
                </div>
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      <motion.div
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: false }}
        transition={{ delay: 0.7, duration: 0.3 }}
        className="mt-1 flex items-center justify-center gap-1.5 rounded-md bg-muted/40 py-1.5"
      >
        <ShieldCheck className="size-3 text-emerald-600 dark:text-emerald-400" />
        <span className="text-[9px] font-medium text-muted-foreground">
          Rows can be added, never edited or deleted
        </span>
      </motion.div>
    </WindowChrome>
  );
}

/* ------------------------------------------------------------------ */
/*  Main feature card data                                            */
/* ------------------------------------------------------------------ */

const mainFeatures = [
  {
    title: "BIR Form 2303 Ready",
    description:
      "Upload your Certificate of Registration once and lock in compliance. We copy the TIN, branch code, RDO and tax type straight from it.",
    mockup: <RegistrationMockup />,
    icon: BadgeCheck,
  },
  {
    title: "One-Click BIR Reports",
    description:
      "Generate your Sales Book, Purchase Book, and 2550Q figures instantly. Voided entries stay on the record but out of the totals.",
    mockup: <BirReportsMockup />,
    icon: FileSpreadsheet,
  },
  {
    title: "Simple Mode",
    description:
      "Hide the ledgers. Just log your sales and expenses and let the double-entry happen behind the screen.",
    mockup: <SimpleModeMockup />,
    icon: Sparkles,
  },
  {
    title: "Immutable Audit Trail",
    description:
      "Every transaction is permanently logged with who changed what and when. BIR auditors love this; nobody can quietly rewrite history.",
    mockup: <AuditTrailMockup />,
    icon: ShieldCheck,
  },
];

/* ------------------------------------------------------------------ */
/*  Secondary feature card data                                       */
/* ------------------------------------------------------------------ */

const secondaryFeatures = [
  {
    title: "Sequential Invoices",
    description:
      "Invoice numbers are issued by the database, in order, with no gaps. Cancellations are recorded, not renumbered.",
    icon: Hash,
    iconColor: "bg-blue-100 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400",
  },
  {
    title: "VAT, Percentage or Exempt",
    description:
      "12% VAT, 3% percentage tax or exempt. The split is calculated for you and shown as VAT-inclusive on the printout.",
    icon: Percent,
    iconColor: "bg-emerald-100 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400",
  },
  {
    title: "Peso-first Books",
    description:
      "A Philippine chart of accounts, branches per BIR registration, and every report in pesos from the first entry.",
    icon: Landmark,
    iconColor: "bg-amber-100 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400",
  },
];

/* ------------------------------------------------------------------ */
/*  Exported component                                                */
/* ------------------------------------------------------------------ */

export function BentoFeatures() {
  return (
    <section id="features" className="py-16 md:py-24">
      <Container>
        <SectionHeader
          badge="Features"
          title="Built for BIR season, not for a textbook"
          subtitle="The parts of accounting the BIR actually asks about, and none of the parts that make you quit."
        />

        {/* ---- 2x2 Main Feature Cards ---- */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {mainFeatures.map((feature, i) => (
            <ScrollReveal key={feature.title} delay={i * 0.06}>
              <motion.div
                whileHover={{
                  scale: 1.01,
                  boxShadow: "0 16px 48px -12px rgba(0,0,0,0.1)",
                }}
                transition={{ type: "spring", stiffness: 300, damping: 24 }}
                className="group flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card"
              >
                {/* Mockup visual area */}
                <div className="relative overflow-hidden border-b border-border p-4 md:p-5">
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
                  <div className="relative">{feature.mockup}</div>
                </div>

                {/* Text content */}
                <div className="flex flex-1 flex-col p-5 md:p-6">
                  <div className="mb-3 flex size-9 items-center justify-center rounded-lg bg-muted">
                    <feature.icon className="size-4.5 text-foreground" />
                  </div>
                  <h3 className="text-base font-semibold text-foreground">
                    {feature.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {feature.description}
                  </p>
                </div>
              </motion.div>
            </ScrollReveal>
          ))}
        </div>

        {/* ---- 3-column Secondary Feature Cards ---- */}
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          {secondaryFeatures.map((feature, i) => (
            <ScrollReveal key={feature.title} delay={0.3 + i * 0.06}>
              <motion.div
                whileHover={{ scale: 1.015 }}
                transition={{ type: "spring", stiffness: 300, damping: 24 }}
                className="group flex h-full flex-col rounded-2xl border border-border bg-card p-6"
              >
                <div
                  className={cn(
                    "mb-4 flex size-10 items-center justify-center rounded-lg",
                    feature.iconColor
                  )}
                >
                  <feature.icon className="size-5" />
                </div>
                <h3 className="text-base font-semibold text-foreground">
                  {feature.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {feature.description}
                </p>
              </motion.div>
            </ScrollReveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
