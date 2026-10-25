import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { invoice, documentTemplate, organization, birDocumentRegister } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { getAuthContext } from "@/lib/api/auth-context";
import { notDeleted } from "@/lib/db/soft-delete";
import { notFound, handleError } from "@/lib/api/response";
import { generateInvoiceHtml } from "@/lib/documents/pdf-generator";
import type { SenderSnapshot, RecipientSnapshot } from "@/lib/documents/snapshots";
import { formatContactAddress } from "@/lib/documents/snapshots";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const ctx = await getAuthContext(request);
    const url = new URL(request.url);
    const format = url.searchParams.get("format");

    const inv = await db.query.invoice.findFirst({
      where: and(
        eq(invoice.id, id),
        eq(invoice.organizationId, ctx.organizationId)
      ),
      with: {
        lines: true,
        contact: true,
      },
    });

    if (!inv) return notFound("Invoice");

    const template = await db.query.documentTemplate.findFirst({
      where: and(
        eq(documentTemplate.organizationId, ctx.organizationId),
        eq(documentTemplate.type, "invoice"),
        eq(documentTemplate.isDefault, true),
        notDeleted(documentTemplate.deletedAt)
      ),
    });

    // Use snapshot if available (finalized invoice), otherwise build from live data
    const sender = inv.senderSnapshot as SenderSnapshot | null;
    const recipient = inv.recipientSnapshot as RecipientSnapshot | null;

    let orgInfo;
    if (sender) {
      orgInfo = sender;
    } else {
      const org = await db.query.organization.findFirst({
        where: eq(organization.id, ctx.organizationId),
      });
      const orgAddress = [org?.addressStreet, org?.addressCity, org?.addressState, org?.addressPostalCode, org?.addressCountry]
        .filter(Boolean)
        .join(", ");
      orgInfo = {
        name: org?.name || "Company",
        address: orgAddress || null,
        taxId: org?.taxId || null,
        registrationNumber: org?.businessRegistrationNumber || null,
        phone: org?.contactPhone || null,
        email: org?.contactEmail || null,
        countryCode: org?.countryCode || null,
      };
    }

    const contactAddress = recipient?.address ?? formatContactAddress(inv.contact?.addresses as Record<string, { line1?: string; line2?: string; city?: string; state?: string; postalCode?: string; country?: string }> | null);

    // BIR CAS: look the invoice up in the document register. Passing `null`
    // (checked, nothing issued) is what makes the document say
    // "DRAFT — NO BIR NUMBER"; passing nothing at all would print no BIR row.
    const birIssue = await db.query.birDocumentRegister.findFirst({
      where: and(
        eq(birDocumentRegister.invoiceId, id),
        eq(birDocumentRegister.action, "ISSUED")
      ),
      columns: { birInvoiceNumber: true },
    });

    const invoiceData = {
      invoiceNumber: inv.invoiceNumber,
      birInvoiceNumber: birIssue?.birInvoiceNumber ?? null,
      issueDate: inv.issueDate,
      dueDate: inv.dueDate,
      status: inv.status,
      contactName: recipient?.name ?? inv.contact?.name ?? "Unknown",
      contactEmail: recipient?.email ?? inv.contact?.email ?? null,
      contactAddress,
      contactTaxNumber: recipient?.taxNumber ?? inv.contact?.taxNumber ?? null,
      lines: inv.lines.map((l) => ({
        description: l.description,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        taxAmount: l.taxAmount,
        amount: l.amount,
      })),
      subtotal: inv.subtotal,
      taxTotal: inv.taxTotal,
      total: inv.total,
      amountPaid: inv.amountPaid,
      amountDue: inv.amountDue,
      currencyCode: inv.currencyCode,
      reference: inv.reference,
      notes: inv.notes,
    };

    const templateSettings = template || {};

    if (format === "pdf") {
      const { renderInvoicePdf } = await import("@/lib/documents/pdf-renderer");
      const pdfBuffer = await renderInvoicePdf(
        {
          invoiceNumber: inv.invoiceNumber,
          // BIR: null when the register has no ISSUED row (still a draft) so the
          // PDF says so explicitly rather than omitting the line.
          birInvoiceNumber: birIssue?.birInvoiceNumber ?? null,
          issueDate: inv.issueDate,
          dueDate: inv.dueDate,
          lines: invoiceData.lines,
          subtotal: inv.subtotal,
          taxTotal: inv.taxTotal,
          total: inv.total,
          amountPaid: inv.amountPaid,
          amountDue: inv.amountDue,
          currencyCode: inv.currencyCode,
          reference: inv.reference,
          notes: inv.notes,
        },
        orgInfo,
        {
          name: invoiceData.contactName,
          email: invoiceData.contactEmail,
          address: contactAddress,
          taxNumber: invoiceData.contactTaxNumber,
        },
        templateSettings
      );

      return new NextResponse(pdfBuffer, {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="invoice-${inv.invoiceNumber}.pdf"`,
        },
      });
    }

    const html = generateInvoiceHtml(invoiceData, orgInfo, templateSettings);

    return new NextResponse(html, {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  } catch (err) {
    return handleError(err);
  }
}
