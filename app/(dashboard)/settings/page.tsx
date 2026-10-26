"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { toast } from "sonner";
import { Check, ChevronsUpDown, Lock } from "lucide-react";
import { useDocumentTitle } from "@/lib/hooks/use-document-title";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { CurrencySelect } from "@/components/ui/currency-select";
import { cn } from "@/lib/utils";
import { COUNTRIES as ALL_COUNTRIES } from "@/lib/countries";
import { PAYMENT_TERMS } from "@/lib/payment-terms";
import {
  COUNTRIES as BUSINESS_COUNTRIES,
  getBusinessTypesForCountry,
  getCountryByCode,
} from "@/lib/data/business-types";
import { Section } from "@/components/dashboard/section";
import { BIR_TAX_TYPES, type BirTaxType } from "@/lib/bir/compliance";

const TAX_TYPE_LABELS: Record<BirTaxType, string> = {
  VAT: "VAT-registered",
  Percentage: "Percentage tax (non-VAT)",
  Exempt: "Exempt",
};

interface OrgSettings {
  id: string;
  name: string;
  country: string | null;
  businessType: string | null;
  defaultCurrency: string;
  fiscalYearStartMonth: number;
  countryCode: string | null;
  taxId: string | null;
  // BIR seller identity (Philippines). `registeredName` is the name on the
  // Certificate of Registration and can differ from the trading name.
  registeredName: string | null;
  tin: string | null;
  branchCode: string | null;
  rdoCode: string | null;
  psicCode: string | null;
  taxType: string | null;
  vatRegistered: boolean;
  // BIR registration document + verification state. `bir2303Url` is an object
  // key, not a public URL: the document is served through a signed link.
  bir2303Url: string | null;
  isBirVerified: boolean;
  businessRegistrationNumber: string | null;
  legalEntityType: string | null;
  addressStreet: string | null;
  addressBarangay: string | null;
  addressCity: string | null;
  addressState: string | null;
  addressPostalCode: string | null;
  addressCountry: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  contactWebsite: string | null;
  defaultPaymentTerms: string | null;
  industrySector: string | null;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export default function SettingsPage() {
  const [, setOrg] = useState<OrgSettings | null>(null);
  const [form, setForm] = useState({
    name: "",
    country: "" as string,
    businessType: "" as string,
    defaultCurrency: "USD",
    fiscalYearStartMonth: "1",
    countryCode: "",
    taxId: "",
    registeredName: "",
    tin: "",
    branchCode: "00000",
    rdoCode: "",
    psicCode: "",
    taxType: "" as string,
    businessRegistrationNumber: "",
    legalEntityType: "",
    addressStreet: "",
    addressBarangay: "",
    addressCity: "",
    addressState: "",
    addressPostalCode: "",
    addressCountry: "",
    contactPhone: "",
    contactEmail: "",
    contactWebsite: "",
    defaultPaymentTerms: "",
    industrySector: "",
  });
  const [saving, setSaving] = useState(false);
  const [countryOpen, setCountryOpen] = useState(false);
  const [lockDate, setLockDate] = useState("");
  const [lockSaving, setLockSaving] = useState(false);
  const [peppolId, setPeppolId] = useState("");
  const [peppolScheme, setPeppolScheme] = useState("");
  // BIR Form 2303 state, kept apart from `form` because it is saved through its
  // own endpoints rather than the general PATCH.
  const [bir2303Url, setBir2303Url] = useState<string | null>(null);
  const [isBirVerified, setIsBirVerified] = useState(false);
  const [birUploading, setBirUploading] = useState(false);
  const [birVerifying, setBirVerifying] = useState(false);
  const birFileInputRef = useRef<HTMLInputElement>(null);
  // Dashboard presentation mode. Saved on click rather than with the Save
  // button, because it changes only what is displayed — never an entry — so a
  // mis-click is undone by clicking the other option.
  const [uiMode, setUiMode] = useState<"Pro" | "Simple">("Simple");
  const [savingMode, setSavingMode] = useState(false);

  useDocumentTitle("Settings · General");

  const businessTypes = useMemo(
    () => (form.countryCode ? getBusinessTypesForCountry(form.countryCode) : []),
    [form.countryCode]
  );

  useEffect(() => {
    const orgId = localStorage.getItem("activeOrgId");
    if (!orgId) return;

    // Fetch period lock
    fetch("/api/v1/period-lock", {
      headers: { "x-organization-id": orgId },
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.lock?.lockDate) setLockDate(data.lock.lockDate);
      })
      .catch(() => {});

    fetch("/api/v1/organization", {
      headers: { "x-organization-id": orgId },
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.organization) {
          const o = data.organization;
          setOrg(o);
          setPeppolId(o.peppolId || "");
          setPeppolScheme(o.peppolScheme || "");
          setBir2303Url(o.bir2303Url || null);
          setIsBirVerified(o.isBirVerified ?? false);
          setUiMode(o.uiMode === "Pro" ? "Pro" : "Simple");
          setForm({
            name: o.name,
            country: o.country ?? "",
            businessType: o.businessType ?? "",
            defaultCurrency: o.defaultCurrency,
            fiscalYearStartMonth: String(o.fiscalYearStartMonth),
            countryCode: o.countryCode || "",
            taxId: o.taxId || "",
            registeredName: o.registeredName || "",
            tin: o.tin || "",
            branchCode: o.branchCode || "00000",
            rdoCode: o.rdoCode || "",
            psicCode: o.psicCode || "",
            taxType: o.taxType || "",
            businessRegistrationNumber: o.businessRegistrationNumber || "",
            legalEntityType: o.legalEntityType || "",
            addressStreet: o.addressStreet || "",
            addressBarangay: o.addressBarangay || "",
            addressCity: o.addressCity || "",
            addressState: o.addressState || "",
            addressPostalCode: o.addressPostalCode || "",
            addressCountry: o.addressCountry || "",
            contactPhone: o.contactPhone || "",
            contactEmail: o.contactEmail || "",
            contactWebsite: o.contactWebsite || "",
            defaultPaymentTerms: o.defaultPaymentTerms || "",
            industrySector: o.industrySector || "",
          });
        }
      });
  }, []);

  function handleCountryChange(countryCode: string) {
    const country = getCountryByCode(countryCode);
    setForm((prev) => ({
      ...prev,
      country: country?.name ?? countryCode,
      businessType: "",
      countryCode: countryCode,
      ...(country ? { defaultCurrency: country.defaultCurrency } : {}),
    }));
    setCountryOpen(false);
  }

  async function save() {
    const orgId = localStorage.getItem("activeOrgId");
    if (!orgId) return;
    setSaving(true);
    try {
      const res = await fetch("/api/v1/organization", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-organization-id": orgId,
        },
        body: JSON.stringify({
          name: form.name,
          country: form.country || null,
          businessType: form.businessType || null,
          defaultCurrency: form.defaultCurrency,
          fiscalYearStartMonth: parseInt(form.fiscalYearStartMonth),
          countryCode: form.countryCode || null,
          taxId: form.taxId || null,
          registeredName: form.registeredName || null,
          tin: form.tin || null,
          branchCode: form.branchCode || "00000",
          rdoCode: form.rdoCode || null,
          psicCode: form.psicCode || null,
          // Authoritative tax classification; the API derives `vatRegistered`.
          taxType: form.taxType || null,
          businessRegistrationNumber: form.businessRegistrationNumber || null,
          legalEntityType: form.legalEntityType || null,
          addressStreet: form.addressStreet || null,
          addressBarangay: form.addressBarangay || null,
          addressCity: form.addressCity || null,
          addressState: form.addressState || null,
          addressPostalCode: form.addressPostalCode || null,
          addressCountry: form.addressCountry || null,
          contactPhone: form.contactPhone || null,
          contactEmail: form.contactEmail || null,
          contactWebsite: form.contactWebsite || null,
          defaultPaymentTerms: form.defaultPaymentTerms || null,
          industrySector: form.industrySector || null,
          peppolId: peppolId || null,
          peppolScheme: peppolScheme || null,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error);
      toast.success("Settings saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  async function uploadBir2303(file: File) {
    const orgId = localStorage.getItem("activeOrgId");
    if (!orgId) return;
    setBirUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/v1/organization/bir-2303", {
        method: "POST",
        headers: { "x-organization-id": orgId },
        body,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      setBir2303Url(data.organization.bir2303Url);
      // A new document invalidates any earlier verification.
      setIsBirVerified(false);
      toast.success("BIR Form 2303 uploaded — verify it to unlock invoicing");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBirUploading(false);
      if (birFileInputRef.current) birFileInputRef.current.value = "";
    }
  }

  async function verifyBir() {
    const orgId = localStorage.getItem("activeOrgId");
    if (!orgId) return;
    setBirVerifying(true);
    try {
      const res = await fetch("/api/v1/organization/bir-2303/verify", {
        method: "POST",
        headers: { "x-organization-id": orgId },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Verification failed");
      setIsBirVerified(true);
      toast.success("BIR registration verified — invoicing unlocked");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setBirVerifying(false);
    }
  }

  const selectedCountry = form.countryCode
    ? getCountryByCode(form.countryCode)
    : null;

  async function changeUiMode(mode: "Pro" | "Simple") {
    if (mode === uiMode) return;
    const orgId = localStorage.getItem("activeOrgId");
    if (!orgId) return;
    const previous = uiMode;
    setUiMode(mode); // optimistic: the dashboard re-reads it on next visit
    setSavingMode(true);
    try {
      const res = await fetch("/api/v1/organization", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-organization-id": orgId,
        },
        body: JSON.stringify({ uiMode: mode }),
      });
      if (!res.ok) throw new Error((await res.json()).error);
      toast.success(
        mode === "Simple"
          ? "Simple mode on — your dashboard is now Sales, Expenses and BIR taxes"
          : "Pro mode on — full ledgers and reports are back"
      );
    } catch (err) {
      setUiMode(previous);
      toast.error(err instanceof Error ? err.message : "Could not change mode");
    } finally {
      setSavingMode(false);
    }
  }

  return (
    <div className="space-y-10">
      {/* Organization */}
      <Section title="Organization" description="Basic details about your organization.">
        <div className="space-y-1.5">
          <Label className="text-xs">Name</Label>
          <Input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Acme Inc."
          />
        </div>
      </Section>

      <div className="h-px bg-border" />

      {/* Dashboard mode */}
      <Section
        title="Dashboard mode"
        description="Simple mode shows three buttons and this month's totals — no ledgers, journals or charts. The books underneath are the same either way, so switch whenever you like."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {(["Simple", "Pro"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => changeUiMode(mode)}
              disabled={savingMode}
              aria-pressed={uiMode === mode}
              className={cn(
                "rounded-xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                uiMode === mode
                  ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40"
                  : "hover:bg-muted/50",
                savingMode && "opacity-60"
              )}
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                {mode}
                {uiMode === mode && <Check className="size-4 text-emerald-600" />}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {mode === "Simple"
                  ? "Log a sale, log an expense, see this month's totals. Best for sari-sari stores, tour operators and small hostels."
                  : "Full double-entry: chart of accounts, journals, ledgers, aged reports and financial statements."}
              </span>
            </button>
          ))}
        </div>
      </Section>

      <div className="h-px bg-border" />

      {/* Legal */}
      <Section title="Legal" description="Legal entity information, tax IDs, and registration details.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Country (sets your tax rules)</Label>
            <Popover open={countryOpen} onOpenChange={setCountryOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  role="combobox"
                  aria-expanded={countryOpen}
                  className={cn(
                    "flex h-9 w-full items-center justify-between rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors",
                    "placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                    !selectedCountry && "text-muted-foreground"
                  )}
                >
                  {selectedCountry
                    ? `${selectedCountry.flag} ${selectedCountry.name}`
                    : "Select country..."}
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </button>
              </PopoverTrigger>
              <PopoverContent className="p-0" align="start">
                <Command>
                  <CommandInput placeholder="Search country..." />
                  <CommandList>
                    <CommandEmpty>No country found.</CommandEmpty>
                    <CommandGroup>
                      {BUSINESS_COUNTRIES.map((country) => (
                        <CommandItem
                          key={country.code}
                          value={`${country.name} ${country.code}`}
                          onSelect={() => handleCountryChange(country.code)}
                        >
                          <Check
                            className={cn(
                              "mr-2 h-4 w-4",
                              form.countryCode === country.code
                                ? "opacity-100"
                                : "opacity-0"
                            )}
                          />
                          {country.flag} {country.name}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
            <p className="text-[11px] text-muted-foreground">
              Picks the right tax rules and forms for where your business is based (for example VAT, GST or sales tax).
            </p>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Business structure</Label>
            {form.countryCode ? (
              <Select
                value={form.businessType}
                onValueChange={(v) => setForm({ ...form, businessType: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select type..." />
                </SelectTrigger>
                <SelectContent>
                  {businessTypes.map((bt) => (
                    <SelectItem key={bt.code} value={bt.code}>
                      <span>{bt.localName}</span>
                      {bt.localName !== bt.englishName && (
                        <span className="ml-1 text-muted-foreground">
                          ({bt.englishName})
                        </span>
                      )}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <div className="flex h-9 items-center rounded-md border border-input px-3 text-xs text-muted-foreground">
                Select a country first
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Tax ID / VAT</Label>
            <Input
              value={form.taxId}
              onChange={(e) => setForm({ ...form, taxId: e.target.value })}
              placeholder="e.g. BIR # 123-456-789"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Registration number</Label>
            <Input
              value={form.businessRegistrationNumber}
              onChange={(e) =>
                setForm({ ...form, businessRegistrationNumber: e.target.value })
              }
              placeholder="e.g. 12345678"
            />
          </div>
          {(form.countryCode === "PH" || !isBirVerified) && (
            <>
              <div className="space-y-1.5 sm:col-span-2">
                <div className="text-xs font-medium">BIR registration</div>
                <p className="text-[11px] text-muted-foreground">
                  Copied from your Certificate of Registration (Form 2303). These print on every
                  invoice as the seller&apos;s identity — BIR rejects a sales invoice without a TIN
                  and branch code.
                </p>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs">Registered name</Label>
                <Input
                  value={form.registeredName}
                  onChange={(e) => setForm({ ...form, registeredName: e.target.value })}
                  placeholder="Name exactly as registered with BIR"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">TIN</Label>
                <Input
                  value={form.tin}
                  onChange={(e) => setForm({ ...form, tin: e.target.value })}
                  inputMode="numeric"
                  placeholder="123-456-789"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Branch code</Label>
                <Input
                  value={form.branchCode}
                  onChange={(e) => setForm({ ...form, branchCode: e.target.value })}
                  inputMode="numeric"
                  placeholder="00000"
                />
                <p className="text-[11px] text-muted-foreground">00000 = head office</p>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">RDO code</Label>
                <Input
                  value={form.rdoCode}
                  onChange={(e) => setForm({ ...form, rdoCode: e.target.value })}
                  inputMode="numeric"
                  placeholder="e.g. 075"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">PSIC code</Label>
                <Input
                  value={form.psicCode}
                  onChange={(e) => setForm({ ...form, psicCode: e.target.value })}
                  placeholder="e.g. 56101"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs">Tax type</Label>
                <Select
                  value={form.taxType || undefined}
                  onValueChange={(v) => setForm({ ...form, taxType: v })}
                >
                  <SelectTrigger>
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
                <p className="text-[11px] text-muted-foreground">
                  From your 2303. Only a VAT-registered business charges VAT on
                  invoices.
                </p>
              </div>

              {/* BIR Form 2303 · the document that unlocks invoicing */}
              <div className="space-y-3 rounded-lg border bg-muted/20 p-3 sm:col-span-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium">BIR Form 2303 (COR)</div>
                    <p className="text-[11px] text-muted-foreground">
                      Certificate of Registration. Invoices cannot be finalized,
                      printed or reported until this is uploaded and verified.
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      isBirVerified
                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400"
                        : "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-400"
                    }`}
                  >
                    {isBirVerified ? "Verified" : "Unverified"}
                  </span>
                </div>

                <input
                  ref={birFileInputRef}
                  type="file"
                  accept="application/pdf,image/png,image/jpeg"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void uploadBir2303(file);
                  }}
                />

                <div className="flex flex-wrap items-center gap-2">
                  {bir2303Url ? (
                    <>
                      <a
                        href="/api/v1/organization/bir-2303"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-emerald-700 underline underline-offset-2 dark:text-emerald-400"
                      >
                        View uploaded document
                      </a>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={birUploading}
                        onClick={() => birFileInputRef.current?.click()}
                      >
                        {birUploading ? "Uploading..." : "Replace"}
                      </Button>
                      {!isBirVerified && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={birVerifying}
                          className="bg-emerald-600 hover:bg-emerald-500"
                          onClick={() => void verifyBir()}
                        >
                          {birVerifying ? "Verifying..." : "Verify"}
                        </Button>
                      )}
                    </>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={birUploading}
                      onClick={() => birFileInputRef.current?.click()}
                    >
                      {birUploading ? "Uploading..." : "Upload BIR Form 2303"}
                    </Button>
                  )}
                </div>
                {!isBirVerified && (
                  <p className="text-[11px] text-red-700 dark:text-red-400">
                    Finalize, PDF and BIR reports are locked until this is
                    verified.
                  </p>
                )}
              </div>
            </>
          )}
          <div className="space-y-1.5">
            <Label className="text-xs">Industry</Label>
            <Input
              value={form.industrySector}
              onChange={(e) =>
                setForm({ ...form, industrySector: e.target.value })
              }
              placeholder="e.g. Technology"
            />
          </div>
        </div>
      </Section>

      <div className="h-px bg-border" />

      {/* Address */}
      <Section title="Address" description="Your organization's registered address.">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs">Street</Label>
            <Input
              value={form.addressStreet}
              onChange={(e) =>
                setForm({ ...form, addressStreet: e.target.value })
              }
              placeholder="123 Main Street"
            />
          </div>
          {form.countryCode === "PH" && (
            <div className="space-y-1.5">
              <Label className="text-xs">Barangay</Label>
              <Input
                value={form.addressBarangay}
                onChange={(e) =>
                  setForm({ ...form, addressBarangay: e.target.value })
                }
                placeholder="e.g. Barangay San Pedro"
              />
              <p className="text-[11px] text-muted-foreground">
                Required on a BIR registered address.
              </p>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">City</Label>
              <Input
                value={form.addressCity}
                onChange={(e) =>
                  setForm({ ...form, addressCity: e.target.value })
                }
                placeholder="Puerto Princesa"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">State / Province</Label>
              <Input
                value={form.addressState}
                onChange={(e) =>
                  setForm({ ...form, addressState: e.target.value })
                }
                placeholder="Palawan"
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Postal code</Label>
              <Input
                value={form.addressPostalCode}
                onChange={(e) =>
                  setForm({ ...form, addressPostalCode: e.target.value })
                }
                placeholder="5300"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Country</Label>
              <Select
                value={form.addressCountry}
                onValueChange={(v) => setForm({ ...form, addressCountry: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select country" />
                </SelectTrigger>
                <SelectContent>
                  {ALL_COUNTRIES.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </Section>

      <div className="h-px bg-border" />

      {/* Contact */}
      <Section title="Contact" description="How customers and partners can reach your organization.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Phone</Label>
            <Input
              value={form.contactPhone}
              onChange={(e) =>
                setForm({ ...form, contactPhone: e.target.value })
              }
              placeholder="+63 912 345 6789"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Email</Label>
            <Input
              type="email"
              value={form.contactEmail}
              onChange={(e) =>
                setForm({ ...form, contactEmail: e.target.value })
              }
              placeholder="billing@company.com"
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Website</Label>
            <Input
              value={form.contactWebsite}
              onChange={(e) =>
                setForm({ ...form, contactWebsite: e.target.value })
              }
              placeholder="https://company.com"
            />
          </div>
        </div>
      </Section>

      <div className="h-px bg-border" />

      {/* Financials */}
      <Section title="Financials" description="Currency, fiscal year, and default payment terms.">
        <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Default currency</Label>
            <CurrencySelect
              value={form.defaultCurrency}
              onValueChange={(v) =>
                setForm({ ...form, defaultCurrency: v })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Fiscal year start</Label>
            <Select
              value={form.fiscalYearStartMonth}
              onValueChange={(v) =>
                setForm({ ...form, fiscalYearStartMonth: v })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTHS.map((m, i) => (
                  <SelectItem key={i} value={String(i + 1)}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Payment terms</Label>
            <Select
              value={form.defaultPaymentTerms}
              onValueChange={(v) =>
                setForm({ ...form, defaultPaymentTerms: v })
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Select terms" />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_TERMS.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </Section>

      <div className="h-px bg-border" />

      {/* Save */}
      <div className="flex justify-end">
        <Button
          onClick={save}
          disabled={saving}
          size="sm"
          className="bg-emerald-600 hover:bg-emerald-700"
        >
          {saving ? "Saving..." : "Save changes"}
        </Button>
      </div>

      <div className="h-px bg-border" />

      {/* E-Invoicing / PEPPOL */}
      <Section title="Send invoices electronically" description="Your business ID on the PEPPOL network, which lets you send invoices straight into another company's system (required in parts of the EU, UK and Singapore). Leave blank if you don't use it.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">PEPPOL Participant ID</Label>
            <Input
              value={peppolId}
              onChange={(e) => setPeppolId(e.target.value)}
              placeholder="e.g. 0088:1234567890"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">PEPPOL Scheme</Label>
            <Select
              value={peppolScheme}
              onValueChange={setPeppolScheme}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select scheme" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="0088">0088 - EAN/GLN</SelectItem>
                <SelectItem value="0007">0007 - SE Org Nr</SelectItem>
                <SelectItem value="0009">0009 - FR SIRET</SelectItem>
                <SelectItem value="0088">0088 - GLN</SelectItem>
                <SelectItem value="9925">9925 - IT VAT</SelectItem>
                <SelectItem value="9930">9930 - DE VAT</SelectItem>
                <SelectItem value="9944">9944 - GB VAT</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          Once configured, you can download UBL XML invoices from each invoice detail page.
        </p>
      </Section>

      <div className="h-px bg-border" />

      {/* Period Lock */}
      <Section title="Lock past dates" description="Lock past dates so they can't be changed. Once set, nothing dated on or before this day can be added or edited — useful after you've filed taxes or closed your books for a period.">
        <div className="flex items-end gap-3">
          <div className="space-y-1.5 flex-1 max-w-xs">
            <Label className="text-xs">Lock everything up to and including</Label>
            <Input
              type="date"
              value={lockDate}
              onChange={(e) => setLockDate(e.target.value)}
            />
          </div>
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={lockSaving}
            onClick={async () => {
              const orgId = localStorage.getItem("activeOrgId");
              if (!orgId || !lockDate) return;
              setLockSaving(true);
              try {
                const res = await fetch("/api/v1/period-lock", {
                  method: "PUT",
                  headers: { "Content-Type": "application/json", "x-organization-id": orgId },
                  body: JSON.stringify({ lockDate }),
                });
                if (!res.ok) {
                  const data = await res.json();
                  toast.error(data.error || "Failed to set lock");
                  return;
                }
                toast.success("Period locked");
              } finally {
                setLockSaving(false);
              }
            }}
          >
            <Lock className="size-3.5" />
            {lockSaving ? "Saving..." : "Lock dates"}
          </Button>
        </div>
        {lockDate && (
          <p className="text-xs text-amber-600 mt-2">
            Nothing dated on or before {lockDate} can be added or changed.
          </p>
        )}
      </Section>

      <div className="h-px bg-border" />

      {/* Danger zone */}
      <Section title="Danger zone" description="Irreversible actions for this organization.">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-md border border-red-200 bg-red-50 px-4 py-3 dark:border-red-900/50 dark:bg-red-950/20">
          <div>
            <p className="text-sm font-medium text-red-600 dark:text-red-400">Delete organization</p>
            <p className="text-[12px] text-muted-foreground">
              Permanently delete this organization and all its data.
            </p>
          </div>
          <Button variant="destructive" size="sm" className="w-fit">
            Delete
          </Button>
        </div>
      </Section>
    </div>
  );
}
