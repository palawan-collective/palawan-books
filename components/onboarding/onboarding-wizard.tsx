"use client";

import { useState, useEffect, useMemo, useRef, type RefObject } from "react";
import { motion, AnimatePresence } from "motion/react";
import { toast } from "sonner";
import { GrainGradient } from "@paper-design/shaders-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { APP_NAME } from "@/config/brand";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowRight,
  ArrowLeft,
  Check,
  Building2,
  MapPin,
  Receipt,
  Upload,
  X,
  Info,
  ShieldCheck,
} from "lucide-react";
import {
  COUNTRIES,
  getBusinessTypesForCountry,
} from "@/lib/data/business-types";
import { INDUSTRIES } from "@/lib/data/industries";
import { REFERRAL_SOURCES } from "@/lib/data/referral-sources";
import { BIR_TAX_TYPES, type BirTaxType } from "@/lib/bir/compliance";
import { digitsOnly } from "@/lib/bir/format";

/**
 * Three-step BIR onboarding.
 *
 * The order follows the taxpayer's own paperwork rather than the app's data
 * model: who is registered (step 1), how they are taxed (step 2), where they are
 * registered (step 3). Everything BIR inspects on a sales invoice lives in these
 * three screens, so there is no path through onboarding that produces an
 * organization which cannot legally issue one.
 *
 * The Philippines is the default country, not a hard requirement: the chart of
 * accounts, currency and tax rates are all seeded from the country, and a PH
 * organization gets peso books and PH rates without touching a dropdown.
 */

const STEPS = [
  { label: "Business", icon: Building2 },
  { label: "Tax", icon: Receipt },
  { label: "Address", icon: MapPin },
];

const TAX_TYPE_LABELS: Record<BirTaxType, string> = {
  VAT: "VAT-registered",
  Percentage: "Percentage tax (non-VAT)",
  Exempt: "Exempt",
};

const DEFAULT_COUNTRY = "PH";

interface OrgData {
  id: string;
  name: string;
  country: string | null;
  countryCode: string | null;
  businessType: string | null;
  industrySector: string | null;
  referralSource: string | null;
  registeredName: string | null;
  tin: string | null;
  branchCode: string | null;
  rdoCode: string | null;
  psicCode: string | null;
  taxType: string | null;
  addressStreet: string | null;
  addressBarangay: string | null;
  addressCity: string | null;
  addressState: string | null;
  addressPostalCode: string | null;
  addressCountry: string | null;
}

export function OnboardingWizard() {
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Form state
  const [orgId, setOrgId] = useState("");
  const [orgName, setOrgName] = useState("");
  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY);
  const [businessType, setBusinessType] = useState("");
  const [tin, setTin] = useState("");
  const [branchCode, setBranchCode] = useState("00000");
  const [rdoCode, setRdoCode] = useState("");
  const [psicCode, setPsicCode] = useState("");
  const [taxType, setTaxType] = useState<BirTaxType | "">("");
  const [industry, setIndustry] = useState("");
  const [referralSource, setReferralSource] = useState("");
  const [referralOther, setReferralOther] = useState("");
  const [corFile, setCorFile] = useState<File | null>(null);
  const [addressStreet, setAddressStreet] = useState("");
  const [addressBarangay, setAddressBarangay] = useState("");
  const [addressCity, setAddressCity] = useState("");
  const [addressState, setAddressState] = useState("");
  const [addressPostalCode, setAddressPostalCode] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Escape hatch: user has other completed orgs
  const [hasOtherOrgs, setHasOtherOrgs] = useState(false);
  const [otherOrgId, setOtherOrgId] = useState("");

  // Load existing org data + check for other completed orgs
  useEffect(() => {
    const activeOrgId = localStorage.getItem("activeOrgId");

    // Fetch all orgs (no org header) to check for completed orgs
    const fetchAllOrgs = fetch("/api/v1/organization")
      .then((r) => r.json())
      .then((data) => {
        const orgs = data.organizations as Array<OrgData & { role: string }> | undefined;
        if (orgs) {
          const completedOrg = orgs.find((o) => o.country !== null);
          if (completedOrg) {
            setHasOtherOrgs(true);
            setOtherOrgId(completedOrg.id);
          }
        }
      })
      .catch(() => {});

    // Fetch active org data if set
    const fetchActiveOrg = activeOrgId
      ? fetch("/api/v1/organization", {
          headers: { "x-organization-id": activeOrgId },
        })
          .then((r) => r.json())
          .then((data) => {
            const org = data.organization as OrgData | undefined;
            if (org) {
              setOrgId(org.id);
              // The BIR-registered name wins over the trading name: it is what
              // the certificate says and what must print on an invoice.
              setOrgName(org.registeredName || org.name || "");
              if (org.countryCode) setCountryCode(org.countryCode);
              if (org.businessType) setBusinessType(org.businessType);
              if (org.industrySector) setIndustry(org.industrySector);
              if (org.referralSource) setReferralSource(org.referralSource);
              if (org.tin) setTin(org.tin);
              if (org.branchCode) setBranchCode(org.branchCode);
              if (org.rdoCode) setRdoCode(org.rdoCode);
              if (org.psicCode) setPsicCode(org.psicCode);
              if (org.taxType) setTaxType(org.taxType as BirTaxType);
              if (org.addressStreet) setAddressStreet(org.addressStreet);
              if (org.addressBarangay) setAddressBarangay(org.addressBarangay);
              if (org.addressCity) setAddressCity(org.addressCity);
              if (org.addressState) setAddressState(org.addressState);
              if (org.addressPostalCode) setAddressPostalCode(org.addressPostalCode);
            }
          })
          .catch(() => {})
      : Promise.resolve();

    Promise.all([fetchAllOrgs, fetchActiveOrg]).finally(() => setLoading(false));
  }, []);

  function generateSlug(name: string) {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
  }

  function goNext() {
    setDirection(1);
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  function goBack() {
    setDirection(-1);
    setStep((s) => Math.max(s - 1, 0));
  }

  const tinDigits = digitsOnly(tin);
  const branchDigits = digitsOnly(branchCode);

  function canProceed(): boolean {
    switch (step) {
      case 0:
        return (
          orgName.trim().length > 0 &&
          countryCode.length > 0 &&
          businessType.length > 0 &&
          tinDigits.length === 9 &&
          branchDigits.length === 5
        );
      case 1:
        return taxType !== "";
      case 2:
        return (
          addressStreet.trim().length > 0 &&
          addressBarangay.trim().length > 0 &&
          addressCity.trim().length > 0
        );
      default:
        return true;
    }
  }

  async function handleComplete() {
    setSubmitting(true);
    try {
      let currentOrgId = orgId;

      const selectedCountry = COUNTRIES.find((c) => c.code === countryCode);

      // If no org exists yet, create one first. The country goes in at creation
      // so the chart of accounts and standard tax rates are seeded before the
      // first transaction, not whenever onboarding happens to finish.
      if (!currentOrgId) {
        const createRes = await fetch("/api/v1/organization", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: orgName.trim(),
            slug: generateSlug(orgName.trim()),
            countryCode,
            defaultCurrency: selectedCountry?.defaultCurrency ?? "PHP",
          }),
        });

        if (!createRes.ok) {
          const data = await createRes.json();
          throw new Error(data.error || "Failed to create organization");
        }

        const createData = await createRes.json();
        currentOrgId = createData.organization.id;
        localStorage.setItem("activeOrgId", currentOrgId);
      }

      const finalReferral =
        referralSource === "other" && referralOther.trim()
          ? `other: ${referralOther.trim()}`
          : referralSource;

      const patchHeaders: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (currentOrgId) {
        patchHeaders["x-organization-id"] = currentOrgId;
      }

      const res = await fetch("/api/v1/organization", {
        method: "PATCH",
        headers: patchHeaders,
        body: JSON.stringify({
          name: orgName.trim(),
          // The BIR-registered name and the trading name are the same thing at
          // onboarding; they can diverge later in settings.
          registeredName: orgName.trim(),
          country: selectedCountry?.name ?? null,
          countryCode: countryCode || null,
          defaultCurrency: selectedCountry?.defaultCurrency ?? "PHP",
          businessType: businessType || null,
          tin: tinDigits || null,
          branchCode: branchDigits || "00000",
          rdoCode: rdoCode.trim() || null,
          psicCode: psicCode.trim() || null,
          taxType: taxType || null,
          industrySector: industry || null,
          referralSource: finalReferral || null,
          addressStreet: addressStreet.trim() || null,
          addressBarangay: addressBarangay.trim() || null,
          addressCity: addressCity.trim() || null,
          addressState: addressState.trim() || null,
          addressPostalCode: addressPostalCode.trim() || null,
          addressCountry: countryCode || null,
          onboardingCompleted: true,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to update organization");
      }

      // Upload the Certificate of Registration last: it needs the org to exist,
      // and a failed upload must not throw away the details just saved. The org
      // stays unverified until an admin confirms it in settings.
      if (corFile) {
        const formData = new FormData();
        formData.append("file", corFile);
        const uploadRes = await fetch("/api/v1/organization/bir-2303", {
          method: "POST",
          headers: { "x-organization-id": currentOrgId },
          body: formData,
        });
        if (!uploadRes.ok) {
          const data = await uploadRes.json().catch(() => ({}));
          toast.error(
            data.error ||
              "Your details were saved, but the BIR Form 2303 upload failed. Upload it in Settings."
          );
        }
      }

      window.location.href = "/dashboard";
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="w-full max-w-lg">
      {hasOtherOrgs && (
        <button
          onClick={() => {
            localStorage.setItem("activeOrgId", otherOrgId);
            window.location.href = "/dashboard";
          }}
          className="mb-4 flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="size-3.5" />
          Back to {APP_NAME}
        </button>
      )}

      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-2xl shadow-black/5 dark:shadow-black/40">
        {/* Grain gradient banner */}
        <div className="relative overflow-hidden">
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
          <div className="relative flex items-center justify-center gap-3 py-5">
            <div className="flex items-center gap-2">
              {STEPS.map((s, i) => {
                const Icon = s.icon;
                return (
                  <div
                    key={i}
                    className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-medium transition-all duration-300 ${
                      i === step
                        ? "border border-white/25 bg-white/20 text-white backdrop-blur-sm"
                        : i < step
                          ? "text-white/70"
                          : "text-white/30"
                    }`}
                  >
                    <Icon className="size-3" />
                    {i === step && (
                      <span>{s.label}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-6 py-8 sm:px-10 sm:py-10">
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={step}
              custom={direction}
              initial={{ opacity: 0, x: direction * 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: direction * -40 }}
              transition={{ duration: 0.25, ease: "easeInOut" }}
            >
              {step === 0 && (
                <StepBusiness
                  name={orgName}
                  onNameChange={setOrgName}
                  countryCode={countryCode}
                  onCountryChange={(code) => {
                    setCountryCode(code);
                    setBusinessType("");
                  }}
                  businessType={businessType}
                  onBusinessTypeChange={setBusinessType}
                  tin={tin}
                  onTinChange={setTin}
                  branchCode={branchCode}
                  onBranchCodeChange={setBranchCode}
                />
              )}
              {step === 1 && (
                <StepTax
                  rdoCode={rdoCode}
                  onRdoCodeChange={setRdoCode}
                  psicCode={psicCode}
                  onPsicCodeChange={setPsicCode}
                  taxType={taxType}
                  onTaxTypeChange={setTaxType}
                  industry={industry}
                  onIndustryChange={setIndustry}
                  referralSource={referralSource}
                  onReferralSourceChange={setReferralSource}
                  referralOther={referralOther}
                  onReferralOtherChange={setReferralOther}
                  corFile={corFile}
                  onCorFileChange={setCorFile}
                  fileInputRef={fileInputRef}
                />
              )}
              {step === 2 && (
                <StepAddress
                  street={addressStreet}
                  onStreetChange={setAddressStreet}
                  barangay={addressBarangay}
                  onBarangayChange={setAddressBarangay}
                  city={addressCity}
                  onCityChange={setAddressCity}
                  state={addressState}
                  onStateChange={setAddressState}
                  postalCode={addressPostalCode}
                  onPostalCodeChange={setAddressPostalCode}
                  countryCode={countryCode}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Navigation */}
        <div className="flex items-center justify-between border-t border-border px-6 py-4 sm:px-10">
          <Button
            variant="ghost"
            onClick={goBack}
            disabled={step === 0}
            className="gap-1.5"
          >
            <ArrowLeft className="size-4" />
            Back
          </Button>

          <div className="flex items-center gap-2">
            {step < STEPS.length - 1 ? (
              <Button
                onClick={goNext}
                disabled={!canProceed()}
                className="gap-1.5 bg-emerald-600 shadow-md shadow-emerald-600/15 hover:bg-emerald-500"
              >
                Next
                <ArrowRight className="size-4" />
              </Button>
            ) : (
              <Button
                onClick={handleComplete}
                disabled={submitting}
                className="gap-1.5 bg-emerald-600 shadow-md shadow-emerald-600/15 hover:bg-emerald-500"
              >
                {submitting ? "Setting up..." : "Complete Setup"}
                {!submitting && <Check className="size-4" />}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Step 1: Business identity ──

function StepBusiness({
  name,
  onNameChange,
  countryCode,
  onCountryChange,
  businessType,
  onBusinessTypeChange,
  tin,
  onTinChange,
  branchCode,
  onBranchCodeChange,
}: {
  name: string;
  onNameChange: (v: string) => void;
  countryCode: string;
  onCountryChange: (v: string) => void;
  businessType: string;
  onBusinessTypeChange: (v: string) => void;
  tin: string;
  onTinChange: (v: string) => void;
  branchCode: string;
  onBranchCodeChange: (v: string) => void;
}) {
  const types = useMemo(
    () => getBusinessTypesForCountry(countryCode),
    [countryCode]
  );
  const tinDigits = digitsOnly(tin);
  const branchDigits = digitsOnly(branchCode);

  return (
    <div>
      <h2 className="text-xl font-bold tracking-tight text-foreground">
        Your registered business
      </h2>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Copy these exactly from your BIR Certificate of Registration (Form 2303).
      </p>
      <div className="mt-6 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="org-name" className="text-xs font-medium">
            Registered Business Name (per BIR 2303)
          </Label>
          <Input
            id="org-name"
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="e.g. Palawan Trading Co."
            autoFocus
            className="h-11 rounded-lg"
          />
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-medium">Country</Label>
          <Select value={countryCode} onValueChange={onCountryChange}>
            <SelectTrigger className="h-11 w-full rounded-lg">
              <SelectValue placeholder="Select country" />
            </SelectTrigger>
            <SelectContent>
              {COUNTRIES.map((c) => (
                <SelectItem key={c.code} value={c.code}>
                  {c.flag} {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-[11px] text-muted-foreground">
            Sets your currency, chart of accounts and tax rates.
          </p>
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-medium">Business type</Label>
          <Select value={businessType} onValueChange={onBusinessTypeChange}>
            <SelectTrigger className="h-11 w-full rounded-lg">
              <SelectValue placeholder="Select business type" />
            </SelectTrigger>
            <SelectContent>
              {types.map((t) => (
                <SelectItem key={t.code} value={t.code}>
                  {t.localName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
          <div className="space-y-2">
            <Label htmlFor="org-tin" className="text-xs font-medium">
              TIN
            </Label>
            <Input
              id="org-tin"
              value={tin}
              onChange={(e) => onTinChange(e.target.value)}
              inputMode="numeric"
              placeholder="123-456-789"
              className="h-11 rounded-lg"
            />
            <p className="text-[11px] text-muted-foreground">
              {tinDigits.length === 0
                ? "9 digits, printed on every sales invoice."
                : tinDigits.length === 9
                  ? "Looks right."
                  : `${tinDigits.length} of 9 digits.`}
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="org-branch" className="text-xs font-medium">
              Branch code
            </Label>
            <Input
              id="org-branch"
              value={branchCode}
              onChange={(e) => onBranchCodeChange(e.target.value)}
              inputMode="numeric"
              placeholder="00000"
              className="h-11 rounded-lg"
            />
            <p className="text-[11px] text-muted-foreground">
              {branchDigits.length === 5 ? "00000 = head office" : "5 digits"}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Step 2: Tax profile and registration document ──

function StepTax({
  rdoCode,
  onRdoCodeChange,
  psicCode,
  onPsicCodeChange,
  taxType,
  onTaxTypeChange,
  industry,
  onIndustryChange,
  referralSource,
  onReferralSourceChange,
  referralOther,
  onReferralOtherChange,
  corFile,
  onCorFileChange,
  fileInputRef,
}: {
  rdoCode: string;
  onRdoCodeChange: (v: string) => void;
  psicCode: string;
  onPsicCodeChange: (v: string) => void;
  taxType: BirTaxType | "";
  onTaxTypeChange: (v: BirTaxType) => void;
  industry: string;
  onIndustryChange: (v: string) => void;
  referralSource: string;
  onReferralSourceChange: (v: string) => void;
  referralOther: string;
  onReferralOtherChange: (v: string) => void;
  corFile: File | null;
  onCorFileChange: (file: File | null) => void;
  fileInputRef: RefObject<HTMLInputElement | null>;
}) {
  return (
    <div>
      <h2 className="text-xl font-bold tracking-tight text-foreground">
        How are you registered with BIR?
      </h2>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Your tax type decides whether sales invoices carry VAT.
      </p>
      <div className="mt-6 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label className="text-xs font-medium">Tax type</Label>
            <Select
              value={taxType || undefined}
              onValueChange={(v) => onTaxTypeChange(v as BirTaxType)}
            >
              <SelectTrigger className="h-11 w-full rounded-lg">
                <SelectValue placeholder="Select tax type" />
              </SelectTrigger>
              <SelectContent>
                {BIR_TAX_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {TAX_TYPE_LABELS[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="org-rdo" className="text-xs font-medium">
              RDO code
            </Label>
            <Input
              id="org-rdo"
              value={rdoCode}
              onChange={(e) => onRdoCodeChange(e.target.value)}
              inputMode="numeric"
              placeholder="e.g. 075"
              className="h-11 rounded-lg"
            />
            <p className="text-[11px] text-muted-foreground">
              Revenue District Office, on your 2303.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="org-psic" className="text-xs font-medium">
            PSIC code
          </Label>
          <Input
            id="org-psic"
            value={psicCode}
            onChange={(e) => onPsicCodeChange(e.target.value)}
            placeholder="e.g. 56101"
            className="h-11 rounded-lg"
          />
          <p className="text-[11px] text-muted-foreground">
            Philippine Standard Industrial Classification code.
          </p>
        </div>

        {/* BIR Form 2303 upload */}
        <div className="space-y-2">
          <Label className="text-xs font-medium">BIR Form 2303 (COR)</Label>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,image/png,image/jpeg"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              onCorFileChange(file);
            }}
          />
          {corFile ? (
            <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{corFile.name}</p>
                <p className="text-[11px] text-muted-foreground">
                  {(corFile.size / 1024).toFixed(0)} KB
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1 text-muted-foreground"
                onClick={() => {
                  onCorFileChange(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
              >
                <X className="size-3.5" />
                Remove
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full justify-start gap-2 border-dashed"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="size-4" />
              Upload PDF or image
            </Button>
          )}
          <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2.5 dark:bg-amber-950/30">
            <Info className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <p className="text-[11px] text-amber-700 dark:text-amber-300">
              Optional now, required before you can finalize an invoice. You can
              upload it later in Settings, but invoices stay locked until it is
              uploaded and verified.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label className="text-xs font-medium">Industry</Label>
            <Select
              value={industry || undefined}
              onValueChange={onIndustryChange}
            >
              <SelectTrigger className="h-11 w-full rounded-lg">
                <SelectValue placeholder="Optional" />
              </SelectTrigger>
              <SelectContent>
                {INDUSTRIES.map((ind) => (
                  <SelectItem key={ind.code} value={ind.code}>
                    {ind.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label className="text-xs font-medium">How did you hear about us?</Label>
            <Select
              value={referralSource || undefined}
              onValueChange={onReferralSourceChange}
            >
              <SelectTrigger className="h-11 w-full rounded-lg">
                <SelectValue placeholder="Optional" />
              </SelectTrigger>
              <SelectContent>
                {REFERRAL_SOURCES.map((src) => (
                  <SelectItem key={src.code} value={src.code}>
                    {src.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {referralSource === "other" && (
          <div className="space-y-2">
            <Label htmlFor="referral-other" className="text-xs font-medium">
              Please specify
            </Label>
            <Input
              id="referral-other"
              value={referralOther}
              onChange={(e) => onReferralOtherChange(e.target.value)}
              placeholder="Tell us more..."
              className="h-10 rounded-lg"
            />
          </div>
        )}
      </div>
    </div>
  );
}

// ── Step 3: Registered address ──

function StepAddress({
  street,
  onStreetChange,
  barangay,
  onBarangayChange,
  city,
  onCityChange,
  state,
  onStateChange,
  postalCode,
  onPostalCodeChange,
  countryCode,
}: {
  street: string;
  onStreetChange: (v: string) => void;
  barangay: string;
  onBarangayChange: (v: string) => void;
  city: string;
  onCityChange: (v: string) => void;
  state: string;
  onStateChange: (v: string) => void;
  postalCode: string;
  onPostalCodeChange: (v: string) => void;
  countryCode: string;
}) {
  const isPhilippines = countryCode === "PH";

  return (
    <div>
      <h2 className="text-xl font-bold tracking-tight text-foreground">
        Where are you registered?
      </h2>
      <p className="mt-1.5 text-sm text-muted-foreground">
        This address prints on your invoices. It must match your 2303.
      </p>
      <div className="mt-6 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="address-street" className="text-xs font-medium">
            Address line 1
          </Label>
          <Input
            id="address-street"
            value={street}
            onChange={(e) => onStreetChange(e.target.value)}
            placeholder="Unit / building / street"
            autoFocus
            className="h-11 rounded-lg"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="address-barangay" className="text-xs font-medium">
            Barangay{isPhilippines ? "" : " (optional)"}
          </Label>
          <Input
            id="address-barangay"
            value={barangay}
            onChange={(e) => onBarangayChange(e.target.value)}
            placeholder="e.g. Barangay San Pedro"
            className="h-11 rounded-lg"
          />
          {isPhilippines && (
            <p className="text-[11px] text-muted-foreground">
              Required on a BIR registered address.
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="address-city" className="text-xs font-medium">
              City / Municipality
            </Label>
            <Input
              id="address-city"
              value={city}
              onChange={(e) => onCityChange(e.target.value)}
              placeholder="e.g. Puerto Princesa"
              className="h-11 rounded-lg"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="address-state" className="text-xs font-medium">
              Province / State
            </Label>
            <Input
              id="address-state"
              value={state}
              onChange={(e) => onStateChange(e.target.value)}
              placeholder="e.g. Palawan"
              className="h-11 rounded-lg"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="address-postal" className="text-xs font-medium">
            Postal code
          </Label>
          <Input
            id="address-postal"
            value={postalCode}
            onChange={(e) => onPostalCodeChange(e.target.value)}
            placeholder="e.g. 5300"
            className="h-11 rounded-lg"
          />
        </div>

        <div className="flex items-start gap-2.5 rounded-lg bg-muted/40 px-3.5 py-3">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <p className="text-[11px] text-muted-foreground">
            After setup you can finalize and print invoices only once your BIR
            Form 2303 is uploaded and verified. Until then you can still create
            drafts.
          </p>
        </div>
      </div>
    </div>
  );
}
