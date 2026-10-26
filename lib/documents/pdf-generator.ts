import { formatMoney } from "@/lib/money";
import { formatTin } from "@/lib/bir/format";
import { APP_NAME, APP_URL } from "@/config/brand";

interface TemplateSettings {
  logoUrl?: string | null;
  accentColor?: string | null;
  headerHtml?: string | null;
  footerHtml?: string | null;
  showTaxBreakdown?: boolean;
  showPaymentTerms?: boolean;
  notes?: string | null;
  bankDetails?: string | null;
  paymentInstructions?: string | null;
}

interface OrgInfo {
  name: string;
  address?: string | null;
  taxId?: string | null;
  // BIR seller identity. `tin` is nine digits; `branchCode` is five and
  // "00000" means head office. Printed as "TIN: 123-456-789-00000".
  tin?: string | null;
  branchCode?: string | null;
  registrationNumber?: string | null;
  phone?: string | null;
  email?: string | null;
  countryCode?: string | null;
}

interface LineItem {
  description: string;
  quantity: number;
  unitPrice: number;
  taxAmount: number;
  amount: number;
}

interface InvoiceData {
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  status: string;
  contactName: string;
  contactEmail?: string | null;
  contactAddress?: string | null;
  contactTaxNumber?: string | null;
  lines: LineItem[];
  subtotal: number;
  taxTotal: number;
  total: number;
  amountPaid?: number;
  amountDue?: number;
  /** 2% EWT withheld by the client (BIR 2307), computed on the net subtotal. */
  ewtAmount?: number;
  currencyCode: string;
  reference?: string | null;
  notes?: string | null;
  /**
   * BIR CAS: the registered series number from `bir_document_register`.
   * Tri-state, and the distinction is deliberate:
   *   undefined — the caller did not consult the register: print no BIR row.
   *   null      — the caller looked and found none: "DRAFT — NO BIR NUMBER".
   *   string    — the issued number: "BIR Invoice No: INV-2026-000001".
   * Treating "not supplied" as "draft" would stamp a false DRAFT label on
   * documents nobody checked, e.g. the emailed attachment rendered at send time.
   */
  birInvoiceNumber?: string | null;
  // Buyer BIR identity, printed as "TIN: 123-456-789-00000" when present.
  contactTin?: string | null;
  contactBranchCode?: string | null;
  /**
   * The line prices already include tax, so `total` is what the customer pays
   * and the tax is a slice of it. Printed as "VAT Inclusive" beneath the total.
   */
  isTaxInclusive?: boolean;
}

function getTaxIdLabel(countryCode?: string | null): string {
  if (!countryCode) return "Tax ID";
  const cc = countryCode.toUpperCase();
  const EU = [
    "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR",
    "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL",
    "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  ];
  if (EU.includes(cc) || cc === "GB") return "VAT";
  if (cc === "AU") return "ABN";
  if (cc === "NZ") return "GST";
  if (cc === "CA") return "GST/HST";
  return "Tax ID";
}

function getInvoiceTitle(countryCode?: string | null, hasTaxId?: boolean): string {
  const cc = countryCode?.toUpperCase();
  if ((cc === "AU" || cc === "NZ") && hasTaxId) return "Tax Invoice";
  return "Invoice";
}

// Per-document-type presentation config so we can reuse the invoice template
// for quotes, credit notes, purchase orders and debit notes. PO + debit notes
// are supplier-facing (we are the buyer), so the party blocks swap.
interface DocTypeConfig {
  // Heading shown at the top of the document.
  title: string;
  // Label for the document's identifying number (e.g. "Quote number").
  numberLabel: string;
  // Label for the second date row; null hides it.
  secondDateLabel: string | null;
  // Heading above the counterparty (recipient) block.
  partyLabel: string;
  // When true, the org is the buyer and the counterparty is the supplier,
  // so we render the counterparty as "from" rather than "bill to".
  supplierFacing: boolean;
  // Whether to show the running "amount due / total" headline + totals "amount due" row.
  showAmountDue: boolean;
}

const DOC_CONFIGS: Record<DocumentKind, DocTypeConfig> = {
  invoice: {
    title: "Invoice",
    numberLabel: "Invoice number",
    secondDateLabel: "Date due",
    partyLabel: "Bill to",
    supplierFacing: false,
    showAmountDue: true,
  },
  quote: {
    title: "Quote",
    numberLabel: "Quote number",
    secondDateLabel: "Valid until",
    partyLabel: "Prepared for",
    supplierFacing: false,
    showAmountDue: false,
  },
  credit_note: {
    title: "Credit Note",
    numberLabel: "Credit note number",
    secondDateLabel: null,
    partyLabel: "Credit to",
    supplierFacing: false,
    showAmountDue: false,
  },
  purchase_order: {
    title: "Purchase Order",
    numberLabel: "Order number",
    secondDateLabel: "Delivery date",
    partyLabel: "Supplier",
    supplierFacing: true,
    showAmountDue: false,
  },
  debit_note: {
    title: "Debit Note",
    numberLabel: "Debit note number",
    secondDateLabel: null,
    partyLabel: "Supplier",
    supplierFacing: true,
    showAmountDue: false,
  },
};

export type DocumentKind = "invoice" | "quote" | "credit_note" | "purchase_order" | "debit_note";

// Generic document shape covering every doc type. The invoice-specific
// generateInvoiceHtml keeps its own field names and delegates here.
export interface DocumentData {
  documentNumber: string;
  issueDate: string;
  // Second date (due / expiry / delivery). Optional for types without one.
  secondDate?: string | null;
  contactName: string;
  contactEmail?: string | null;
  contactAddress?: string | null;
  contactTaxNumber?: string | null;
  lines: LineItem[];
  subtotal: number;
  taxTotal: number;
  total: number;
  amountPaid?: number;
  amountDue?: number;
  currencyCode: string;
  reference?: string | null;
  notes?: string | null;
}

export function generateDocumentHtml(
  kind: DocumentKind,
  doc: DocumentData,
  org: OrgInfo,
  template: TemplateSettings
): string {
  const cfg = DOC_CONFIGS[kind];
  const accent = template.accentColor || "#10b981";
  const taxIdLabel = getTaxIdLabel(org.countryCode);
  // Only invoices localize the heading ("Tax Invoice"); others use the fixed title.
  const docTitle = kind === "invoice" ? getInvoiceTitle(org.countryCode, !!org.taxId) : cfg.title;
  const amountPaid = doc.amountPaid ?? 0;
  const amountDue = doc.amountDue ?? doc.total;

  const templateVars: Record<string, string> = {
    orgName: org.name,
    orgAddress: org.address || "",
    orgTaxId: org.taxId || "",
    orgPhone: org.phone || "",
    orgEmail: org.email || "",
    orgRegistrationNumber: org.registrationNumber || "",
    invoiceNumber: doc.documentNumber,
    documentNumber: doc.documentNumber,
    issueDate: doc.issueDate,
    dueDate: doc.secondDate || "",
    contactName: doc.contactName,
    contactEmail: doc.contactEmail || "",
    contactAddress: doc.contactAddress || "",
    contactTaxNumber: doc.contactTaxNumber || "",
    reference: doc.reference || "",
    subtotal: formatMoney(doc.subtotal, doc.currencyCode),
    taxTotal: formatMoney(doc.taxTotal, doc.currencyCode),
    total: formatMoney(doc.total, doc.currencyCode),
    currency: doc.currencyCode,
  };

  const headerHtml = template.headerHtml
    ? replaceTemplatePlaceholders(template.headerHtml, templateVars)
    : "";
  const footerHtml = template.footerHtml
    ? replaceTemplatePlaceholders(template.footerHtml, templateVars)
    : "";

  const linesHtml = doc.lines
    .map(
      (line) => `
    <tr>
      <td style="padding:6px 0;font-size:13px;">${escapeHtml(line.description)}</td>
      <td style="padding:6px 0;text-align:right;font-size:13px;">${(line.quantity / 100).toFixed(2)}</td>
      <td style="padding:6px 0;text-align:right;font-size:13px;">${formatMoney(line.unitPrice, doc.currencyCode)}</td>
      <td style="padding:6px 0;text-align:right;font-size:13px;">${formatMoney(line.amount, doc.currencyCode)}</td>
    </tr>`
    )
    .join("");

  const taxRow =
    template.showTaxBreakdown !== false && doc.taxTotal > 0
      ? `<tr>
          <td colspan="3" style="text-align:right;padding:3px 6px 3px 0;color:#6b7280;font-size:12px;border-top:0.5px solid #e5e7eb;">Tax</td>
          <td style="text-align:right;padding:3px 0;font-size:12px;border-top:0.5px solid #e5e7eb;">${formatMoney(doc.taxTotal, doc.currencyCode)}</td>
        </tr>`
      : "";

  const paidRow = cfg.showAmountDue && amountPaid > 0
    ? `<tr>
        <td colspan="3" style="text-align:right;padding:3px 6px 3px 0;color:#6b7280;font-size:12px;border-top:0.5px solid #e5e7eb;">Amount paid</td>
        <td style="text-align:right;padding:3px 0;font-size:12px;border-top:0.5px solid #e5e7eb;">${formatMoney(amountPaid, doc.currencyCode)}</td>
      </tr>`
    : "";

  const amountDueRow = cfg.showAmountDue
    ? `<tr>
        <td colspan="3" style="text-align:right;padding:3px 6px 3px 0;font-weight:600;font-size:12px;border-top:0.5px solid #e5e7eb;">Amount due</td>
        <td style="text-align:right;padding:3px 0;font-weight:600;font-size:12px;border-top:0.5px solid #e5e7eb;">${formatMoney(amountDue, doc.currencyCode)}</td>
      </tr>`
    : "";

  const bankDetailsText = template.bankDetails
    ? replaceTemplatePlaceholders(template.bankDetails, templateVars)
    : "";
  const bankDetailsSection = bankDetailsText
    ? `<div style="margin-top:24px;">
        <p style="font-size:12px;font-weight:600;color:#111827;margin:0 0 4px;">Bank details</p>
        <p style="font-size:12px;color:#6b7280;margin:0;white-space:pre-wrap;">${escapeHtml(bankDetailsText)}</p>
      </div>`
    : "";

  const paymentInstructionsText = template.paymentInstructions
    ? replaceTemplatePlaceholders(template.paymentInstructions, templateVars)
    : "";
  const paymentInstructionsSection = paymentInstructionsText
    ? `<div style="margin-top:16px;">
        <p style="font-size:12px;font-weight:600;color:#111827;margin:0 0 4px;">Payment instructions</p>
        <p style="font-size:12px;color:#6b7280;margin:0;white-space:pre-wrap;">${escapeHtml(paymentInstructionsText)}</p>
      </div>`
    : "";

  const notesText = template.notes || doc.notes
    ? replaceTemplatePlaceholders(template.notes || doc.notes || "", templateVars)
    : "";
  const notesSection = notesText
    ? `<div style="margin-top:16px;font-size:12px;color:#6b7280;">${escapeHtml(notesText)}</div>`
    : "";

  const secondDateRow = cfg.secondDateLabel && doc.secondDate
    ? `<tr>
      <td style="padding:2px 12px 2px 0;color:#6b7280;">${cfg.secondDateLabel}</td>
      <td style="padding:2px 0;">${doc.secondDate}</td>
    </tr>`
    : "";

  const dueSummary = cfg.showAmountDue
    ? `<p style="font-size:18px;font-weight:600;margin:0 0 24px;">${formatMoney(amountDue, doc.currencyCode)} due ${doc.secondDate || doc.issueDate}</p>`
    : `<p style="font-size:18px;font-weight:600;margin:0 0 24px;">${formatMoney(doc.total, doc.currencyCode)}</p>`;

  const footerSummary = cfg.showAmountDue
    ? `${doc.documentNumber} · ${formatMoney(amountDue, doc.currencyCode)} due ${doc.secondDate || doc.issueDate}`
    : `${doc.documentNumber} · ${formatMoney(doc.total, doc.currencyCode)}`;

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>${docTitle} ${doc.documentNumber}</title></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Inter',sans-serif;margin:0;padding:0;color:#111827;max-width:800px;">
  <!-- Accent bar -->
  <div style="height:4px;background:${accent};"></div>

  <div style="padding:32px 40px 40px;">
  ${headerHtml}

  <!-- Title -->
  <h1 style="margin:0 0 24px;font-size:22px;font-weight:600;letter-spacing:-0.3px;">${docTitle}</h1>

  <!-- Metadata -->
  <table style="font-size:12px;border-collapse:collapse;margin-bottom:24px;">
    <tr>
      <td style="padding:2px 12px 2px 0;font-weight:600;">${cfg.numberLabel}</td>
      <td style="padding:2px 0;font-weight:600;">${doc.documentNumber}</td>
    </tr>
    <tr>
      <td style="padding:2px 12px 2px 0;color:#6b7280;">Date of issue</td>
      <td style="padding:2px 0;">${doc.issueDate}</td>
    </tr>
    ${secondDateRow}
    ${doc.reference ? `<tr>
      <td style="padding:2px 12px 2px 0;color:#6b7280;">Reference</td>
      <td style="padding:2px 0;">${escapeHtml(doc.reference)}</td>
    </tr>` : ""}
  </table>

  <!-- Parties -->
  <div style="display:flex;gap:40px;margin-bottom:24px;">
    <div style="width:200px;">
      <p style="font-size:13px;font-weight:600;margin:0 0 3px;">${escapeHtml(org.name)}</p>
      ${org.address ? `<p style="font-size:12px;color:#6b7280;margin:0 0 1px;">${escapeHtml(org.address)}</p>` : ""}
      ${org.email ? `<p style="font-size:12px;color:#6b7280;margin:0 0 1px;">${escapeHtml(org.email)}</p>` : ""}
      ${org.phone ? `<p style="font-size:12px;color:#6b7280;margin:0 0 1px;">${escapeHtml(org.phone)}</p>` : ""}
      ${org.taxId ? `<p style="font-size:12px;color:#6b7280;margin:0 0 1px;">${taxIdLabel}: ${escapeHtml(org.taxId)}</p>` : ""}
      ${org.registrationNumber ? `<p style="font-size:12px;color:#6b7280;margin:0;">Reg: ${escapeHtml(org.registrationNumber)}</p>` : ""}
    </div>
    <div style="width:200px;">
      <p style="font-size:13px;font-weight:600;margin:0 0 3px;">${cfg.partyLabel}</p>
      <p style="font-size:12px;color:#6b7280;margin:0 0 1px;">${escapeHtml(doc.contactName)}</p>
      ${doc.contactAddress ? `<p style="font-size:12px;color:#6b7280;margin:0 0 1px;">${escapeHtml(doc.contactAddress)}</p>` : ""}
      ${doc.contactEmail ? `<p style="font-size:12px;color:#6b7280;margin:0 0 1px;">${escapeHtml(doc.contactEmail)}</p>` : ""}
      ${doc.contactTaxNumber ? `<p style="font-size:12px;color:#6b7280;margin:0;">${taxIdLabel}: ${escapeHtml(doc.contactTaxNumber)}</p>` : ""}
    </div>
  </div>

  <!-- Summary headline -->
  ${dueSummary}

  <!-- Line Items -->
  <table style="width:100%;border-collapse:collapse;">
    <thead>
      <tr>
        <th style="padding:6px 0;text-align:left;border-bottom:1px solid #111827;font-size:11px;font-weight:400;color:#6b7280;">Description</th>
        <th style="padding:6px 0;text-align:right;border-bottom:1px solid #111827;font-size:11px;font-weight:400;color:#6b7280;">Qty</th>
        <th style="padding:6px 0;text-align:right;border-bottom:1px solid #111827;font-size:11px;font-weight:400;color:#6b7280;">Unit price</th>
        <th style="padding:6px 0;text-align:right;border-bottom:1px solid #111827;font-size:11px;font-weight:400;color:#6b7280;">Amount</th>
      </tr>
    </thead>
    <tbody>${linesHtml}</tbody>
    <tfoot>
      <tr>
        <td colspan="3" style="text-align:right;padding:3px 6px 3px 0;color:#6b7280;font-size:12px;border-top:0.5px solid #e5e7eb;">Subtotal</td>
        <td style="text-align:right;padding:3px 0;font-size:12px;border-top:0.5px solid #e5e7eb;">${formatMoney(doc.subtotal, doc.currencyCode)}</td>
      </tr>
      ${taxRow}
      <tr>
        <td colspan="3" style="text-align:right;padding:3px 6px 3px 0;color:#6b7280;font-size:12px;border-top:0.5px solid #e5e7eb;">Total</td>
        <td style="text-align:right;padding:3px 0;font-size:12px;border-top:0.5px solid #e5e7eb;">${formatMoney(doc.total, doc.currencyCode)}</td>
      </tr>
      ${paidRow}
      ${amountDueRow}
    </tfoot>
  </table>

  ${bankDetailsSection}
  ${paymentInstructionsSection}
  ${notesSection}
  ${footerHtml}

  <!-- Footer -->
  <div style="margin-top:40px;padding-top:8px;border-top:0.5px solid #e5e7eb;display:flex;justify-content:space-between;align-items:center;">
    <span style="font-size:10px;color:#6b7280;">${footerSummary}</span>
    <a href="${APP_URL}" style="text-decoration:none;">
      <span style="font-size:9px;color:#d1d5db;letter-spacing:0.5px;">${APP_NAME}</span>
    </a>
  </div>
  </div>
</body>
</html>`;
}

export function generateQuoteHtml(doc: DocumentData, org: OrgInfo, template: TemplateSettings): string {
  return generateDocumentHtml("quote", doc, org, template);
}

export function generateCreditNoteHtml(doc: DocumentData, org: OrgInfo, template: TemplateSettings): string {
  return generateDocumentHtml("credit_note", doc, org, template);
}

export function generatePurchaseOrderHtml(doc: DocumentData, org: OrgInfo, template: TemplateSettings): string {
  return generateDocumentHtml("purchase_order", doc, org, template);
}

export function generateDebitNoteHtml(doc: DocumentData, org: OrgInfo, template: TemplateSettings): string {
  return generateDocumentHtml("debit_note", doc, org, template);
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function replaceTemplatePlaceholders(
  text: string,
  vars: Record<string, string>
): string {
  return text.replace(/\{\{(\w+)\}\}/g, (match, key) => vars[key] ?? match);
}

export function generateInvoiceHtml(
  invoice: InvoiceData,
  org: OrgInfo,
  template: TemplateSettings
): string {
  const accent = template.accentColor || "#10b981";
  const taxIdLabel = getTaxIdLabel(org.countryCode);
  const invoiceTitle = getInvoiceTitle(org.countryCode, !!org.taxId);
  const amountPaid = invoice.amountPaid ?? 0;
  const amountDue = invoice.amountDue ?? invoice.total;

  // A Philippine invoice identifies both parties by TIN + branch code. When a
  // valid TIN is on file it wins and the label becomes "TIN"; otherwise the
  // country-appropriate label and the free-text tax number are used, so
  // documents outside PH are unchanged.
  const sellerTin = formatTin(org.tin, org.branchCode);
  const buyerTin = formatTin(invoice.contactTin, invoice.contactBranchCode);
  const sellerTaxId = sellerTin ?? org.taxId ?? null;
  const buyerTaxId = buyerTin ?? invoice.contactTaxNumber ?? null;
  const sellerTaxLabel = sellerTin ? "TIN" : taxIdLabel;
  const buyerTaxLabel = buyerTin ? "TIN" : taxIdLabel;

  // BIR CAS: a Philippine invoice must show the series number it was issued
  // under. See the tri-state note on InvoiceData.birInvoiceNumber — "not
  // supplied" renders nothing rather than a misleading DRAFT label.
  const birNumber = invoice.birInvoiceNumber;
  const birNumberRow =
    birNumber === undefined
      ? ""
      : birNumber === null
        ? `<tr>
      <td style="padding:2px 12px 2px 0;color:#b45309;font-weight:600;">BIR Invoice No</td>
      <td style="padding:2px 0;color:#b45309;font-weight:600;">DRAFT — NO BIR NUMBER</td>
    </tr>`
        : `<tr>
      <td style="padding:2px 12px 2px 0;font-weight:600;">BIR Invoice No</td>
      <td style="padding:2px 0;font-weight:600;">${escapeHtml(birNumber)}</td>
    </tr>`;

  const templateVars: Record<string, string> = {
    orgName: org.name,
    orgAddress: org.address || "",
    orgTaxId: org.taxId || "",
    orgPhone: org.phone || "",
    orgEmail: org.email || "",
    orgRegistrationNumber: org.registrationNumber || "",
    invoiceNumber: invoice.invoiceNumber,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    contactName: invoice.contactName,
    contactEmail: invoice.contactEmail || "",
    contactAddress: invoice.contactAddress || "",
    contactTaxNumber: invoice.contactTaxNumber || "",
    orgTin: sellerTaxId || "",
    contactTin: buyerTaxId || "",
    reference: invoice.reference || "",
    subtotal: formatMoney(invoice.subtotal, invoice.currencyCode),
    taxTotal: formatMoney(invoice.taxTotal, invoice.currencyCode),
    total: formatMoney(invoice.total, invoice.currencyCode),
    currency: invoice.currencyCode,
  };

  const headerHtml = template.headerHtml
    ? replaceTemplatePlaceholders(template.headerHtml, templateVars)
    : "";
  const footerHtml = template.footerHtml
    ? replaceTemplatePlaceholders(template.footerHtml, templateVars)
    : "";

  const linesHtml = invoice.lines
    .map(
      (line) => `
    <tr>
      <td style="padding:6px 0;font-size:13px;">${escapeHtml(line.description)}</td>
      <td style="padding:6px 0;text-align:right;font-size:13px;">${(line.quantity / 100).toFixed(2)}</td>
      <td style="padding:6px 0;text-align:right;font-size:13px;">${formatMoney(line.unitPrice, invoice.currencyCode)}</td>
      <td style="padding:6px 0;text-align:right;font-size:13px;">${formatMoney(line.amount, invoice.currencyCode)}</td>
    </tr>`
    )
    .join("");

  const taxRow =
    template.showTaxBreakdown !== false && invoice.taxTotal > 0
      ? `<tr>
          <td colspan="3" style="text-align:right;padding:3px 6px 3px 0;color:#6b7280;font-size:12px;border-top:0.5px solid #e5e7eb;">Tax</td>
          <td style="text-align:right;padding:3px 0;font-size:12px;border-top:0.5px solid #e5e7eb;">${formatMoney(invoice.taxTotal, invoice.currencyCode)}</td>
        </tr>`
      : "";

  // BIR: the buyer must be able to tell whether the amount shown already
  // contains VAT. Stated under the total, where the total is read.
  const vatInclusiveRow =
    invoice.isTaxInclusive && invoice.taxTotal > 0
      ? `<tr>
          <td colspan="4" style="text-align:right;padding:2px 0;font-size:10px;color:#6b7280;">VAT Inclusive (VAT ${formatMoney(invoice.taxTotal, invoice.currencyCode)})</td>
        </tr>`
      : "";

  const paidRow = amountPaid > 0
    ? `<tr>
        <td colspan="3" style="text-align:right;padding:3px 6px 3px 0;color:#6b7280;font-size:12px;border-top:0.5px solid #e5e7eb;">Amount paid</td>
        <td style="text-align:right;padding:3px 0;font-size:12px;border-top:0.5px solid #e5e7eb;">${formatMoney(amountPaid, invoice.currencyCode)}</td>
      </tr>`
    : "";

  // BIR 2307: state the 2% EWT the client withholds, and that it comes off the
  // NET — the customer must know what to actually pay and what to certificate.
  const ewtAmount = invoice.ewtAmount ?? 0;
  const ewtRow = ewtAmount > 0
    ? `<tr>
        <td colspan="3" style="text-align:right;padding:3px 6px 3px 0;color:#6b7280;font-size:12px;border-top:0.5px solid #e5e7eb;">Less: 2% EWT withheld (BIR 2307)</td>
        <td style="text-align:right;padding:3px 0;font-size:12px;border-top:0.5px solid #e5e7eb;">-${formatMoney(ewtAmount, invoice.currencyCode)}</td>
      </tr>
      <tr>
        <td colspan="4" style="text-align:right;padding:2px 0;font-size:10px;color:#6b7280;">Withheld on the net amount, not on VAT. Please issue BIR Form 2307 for ${formatMoney(ewtAmount, invoice.currencyCode)}.</td>
      </tr>`
    : "";

  const bankDetailsText = template.bankDetails
    ? replaceTemplatePlaceholders(template.bankDetails, templateVars)
    : "";
  const bankDetailsSection = bankDetailsText
    ? `<div style="margin-top:24px;">
        <p style="font-size:12px;font-weight:600;color:#111827;margin:0 0 4px;">Bank details</p>
        <p style="font-size:12px;color:#6b7280;margin:0;white-space:pre-wrap;">${escapeHtml(bankDetailsText)}</p>
      </div>`
    : "";

  const paymentInstructionsText = template.paymentInstructions
    ? replaceTemplatePlaceholders(template.paymentInstructions, templateVars)
    : "";
  const paymentInstructionsSection = paymentInstructionsText
    ? `<div style="margin-top:16px;">
        <p style="font-size:12px;font-weight:600;color:#111827;margin:0 0 4px;">Payment instructions</p>
        <p style="font-size:12px;color:#6b7280;margin:0;white-space:pre-wrap;">${escapeHtml(paymentInstructionsText)}</p>
      </div>`
    : "";

  const notesText = template.notes || invoice.notes
    ? replaceTemplatePlaceholders(template.notes || invoice.notes || "", templateVars)
    : "";
  const notesSection = notesText
    ? `<div style="margin-top:16px;font-size:12px;color:#6b7280;">${escapeHtml(notesText)}</div>`
    : "";

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Invoice ${invoice.invoiceNumber}</title></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Inter',sans-serif;margin:0;padding:0;color:#111827;max-width:800px;">
  <!-- Accent bar -->
  <div style="height:4px;background:${accent};"></div>

  <div style="padding:32px 40px 40px;">
  ${headerHtml}

  <!-- Title -->
  <h1 style="margin:0 0 24px;font-size:22px;font-weight:600;letter-spacing:-0.3px;">${invoiceTitle}</h1>

  <!-- Metadata -->
  <table style="font-size:12px;border-collapse:collapse;margin-bottom:24px;">
    <tr>
      <td style="padding:2px 12px 2px 0;font-weight:600;">Invoice number</td>
      <td style="padding:2px 0;font-weight:600;">${invoice.invoiceNumber}</td>
    </tr>
    ${birNumberRow}
    <tr>
      <td style="padding:2px 12px 2px 0;color:#6b7280;">Date of issue</td>
      <td style="padding:2px 0;">${invoice.issueDate}</td>
    </tr>
    <tr>
      <td style="padding:2px 12px 2px 0;color:#6b7280;">Date due</td>
      <td style="padding:2px 0;">${invoice.dueDate}</td>
    </tr>
    ${invoice.reference ? `<tr>
      <td style="padding:2px 12px 2px 0;color:#6b7280;">Reference</td>
      <td style="padding:2px 0;">${escapeHtml(invoice.reference)}</td>
    </tr>` : ""}
  </table>

  <!-- Seller / Buyer -->
  <div style="display:flex;gap:40px;margin-bottom:24px;">
    <div style="width:200px;">
      <p style="font-size:13px;font-weight:600;margin:0 0 3px;">${escapeHtml(org.name)}</p>
      ${org.address ? `<p style="font-size:12px;color:#6b7280;margin:0 0 1px;">${escapeHtml(org.address)}</p>` : ""}
      ${org.email ? `<p style="font-size:12px;color:#6b7280;margin:0 0 1px;">${escapeHtml(org.email)}</p>` : ""}
      ${org.phone ? `<p style="font-size:12px;color:#6b7280;margin:0 0 1px;">${escapeHtml(org.phone)}</p>` : ""}
      ${sellerTaxId ? `<p style="font-size:12px;color:#6b7280;margin:0 0 1px;">${sellerTaxLabel}: ${escapeHtml(sellerTaxId)}</p>` : ""}
      ${org.registrationNumber ? `<p style="font-size:12px;color:#6b7280;margin:0;">Reg: ${escapeHtml(org.registrationNumber)}</p>` : ""}
    </div>
    <div style="width:200px;">
      <p style="font-size:13px;font-weight:600;margin:0 0 3px;">Bill to</p>
      <p style="font-size:12px;color:#6b7280;margin:0 0 1px;">${escapeHtml(invoice.contactName)}</p>
      ${invoice.contactAddress ? `<p style="font-size:12px;color:#6b7280;margin:0 0 1px;">${escapeHtml(invoice.contactAddress)}</p>` : ""}
      ${invoice.contactEmail ? `<p style="font-size:12px;color:#6b7280;margin:0 0 1px;">${escapeHtml(invoice.contactEmail)}</p>` : ""}
      ${buyerTaxId ? `<p style="font-size:12px;color:#6b7280;margin:0;">${buyerTaxLabel}: ${escapeHtml(buyerTaxId)}</p>` : ""}
    </div>
  </div>

  <!-- Due amount summary -->
  <p style="font-size:18px;font-weight:600;margin:0 0 24px;">${formatMoney(amountDue, invoice.currencyCode)} due ${invoice.dueDate}</p>

  <!-- Line Items -->
  <table style="width:100%;border-collapse:collapse;">
    <thead>
      <tr>
        <th style="padding:6px 0;text-align:left;border-bottom:1px solid #111827;font-size:11px;font-weight:400;color:#6b7280;">Description</th>
        <th style="padding:6px 0;text-align:right;border-bottom:1px solid #111827;font-size:11px;font-weight:400;color:#6b7280;">Qty</th>
        <th style="padding:6px 0;text-align:right;border-bottom:1px solid #111827;font-size:11px;font-weight:400;color:#6b7280;">Unit price</th>
        <th style="padding:6px 0;text-align:right;border-bottom:1px solid #111827;font-size:11px;font-weight:400;color:#6b7280;">Amount</th>
      </tr>
    </thead>
    <tbody>${linesHtml}</tbody>
    <tfoot>
      <tr>
        <td colspan="3" style="text-align:right;padding:3px 6px 3px 0;color:#6b7280;font-size:12px;border-top:0.5px solid #e5e7eb;">Subtotal</td>
        <td style="text-align:right;padding:3px 0;font-size:12px;border-top:0.5px solid #e5e7eb;">${formatMoney(invoice.subtotal, invoice.currencyCode)}</td>
      </tr>
      ${taxRow}
      <tr>
        <td colspan="3" style="text-align:right;padding:3px 6px 3px 0;color:#6b7280;font-size:12px;border-top:0.5px solid #e5e7eb;">Total</td>
        <td style="text-align:right;padding:3px 0;font-size:12px;border-top:0.5px solid #e5e7eb;">${formatMoney(invoice.total, invoice.currencyCode)}</td>
      </tr>
      ${vatInclusiveRow}
      ${ewtRow}
      ${paidRow}
      <tr>
        <td colspan="3" style="text-align:right;padding:3px 6px 3px 0;font-weight:600;font-size:12px;border-top:0.5px solid #e5e7eb;">Amount due</td>
        <td style="text-align:right;padding:3px 0;font-weight:600;font-size:12px;border-top:0.5px solid #e5e7eb;">${formatMoney(amountDue, invoice.currencyCode)}</td>
      </tr>
    </tfoot>
  </table>

  ${bankDetailsSection}
  ${paymentInstructionsSection}
  ${notesSection}
  ${footerHtml}

  <!-- Footer -->
  <div style="margin-top:40px;padding-top:8px;border-top:0.5px solid #e5e7eb;display:flex;justify-content:space-between;align-items:center;">
    <span style="font-size:10px;color:#6b7280;">${invoice.invoiceNumber} · ${formatMoney(amountDue, invoice.currencyCode)} due ${invoice.dueDate}</span>
    <a href="${APP_URL}" style="text-decoration:none;">
      <span style="font-size:9px;color:#d1d5db;letter-spacing:0.5px;">${APP_NAME}</span>
    </a>
  </div>
  </div>
</body>
</html>`;
}
