import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { invoice, organization } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { getAuthContext } from "@/lib/api/auth-context";
import { requireRole } from "@/lib/api/require-role";
import { handleError, notFound } from "@/lib/api/response";
import { notDeleted } from "@/lib/db/soft-delete";
import { logAudit } from "@/lib/api/audit";
import { createInvoiceJournalEntry, createCogsJournalEntry, assertBaseRateAvailable } from "@/lib/api/journal-automation";
import { setBirActor, actorFromRequest } from "@/lib/bir/audit/with-actor";
import { requireBirRole } from "@/lib/bir/roles";
import { assertBirCompliant } from "@/lib/bir/compliance-guard";
import { birDocumentRegister } from "@/lib/db/schema";
import { buildSenderSnapshot, buildRecipientSnapshot } from "@/lib/documents/snapshots";
import { sendDocumentEmail } from "@/lib/email/document-sender";
import { renderDocumentEmailHtml } from "@/lib/email/render-document-email";
import { randomBytes } from "crypto";
import { z } from "zod";

const templatePropsSchema = z.object({
  organizationName: z.string(),
  contactName: z.string(),
  documentType: z.string(),
  documentNumber: z.string(),
  personalMessage: z.string().optional(),
  amountFormatted: z.string().optional(),
  dueDateFormatted: z.string().optional(),
  issueDateFormatted: z.string().optional(),
  viewUrl: z.string().optional(),
  buttonLabel: z.string().optional(),
});

const sendBodySchema = z.object({
  sendEmail: z.literal(true),
  recipientEmail: z.string().email(),
  subject: z.string().min(1),
  templateProps: templatePropsSchema,
  attachPdf: z.boolean().default(true),
  includePaymentLink: z.boolean().default(false),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const ctx = await getAuthContext(request);
    requireRole(ctx, "approve:invoices");
    // BIR: finalizing a document is a Bookkeeper action at minimum; a Viewer may
    // never issue one. (dubbl's approve:invoices already implies this today —
    // this states the BIR rule in BIR terms.)
    requireBirRole(ctx, "Bookkeeper");

    // BIR lockdown: an organization whose Certificate of Registration has not
    // been uploaded and verified may prepare drafts but must not finalize one.
    // Checked before the invoice lookup so nothing downstream can half-run.
    await assertBirCompliant(ctx.organizationId);

    const found = await db.query.invoice.findFirst({
      where: and(
        eq(invoice.id, id),
        eq(invoice.organizationId, ctx.organizationId),
        notDeleted(invoice.deletedAt)
      ),
      with: { lines: true, contact: true },
    });

    if (!found) return notFound("Invoice");
    if (found.status !== "draft") {
      return NextResponse.json(
        { error: "Only draft invoices can be sent" },
        { status: 400 }
      );
    }

    // Foreign-currency invoices need a rate to post to the GL. Check up front —
    // before emailing the customer — so a missing rate returns a clean 422 and
    // doesn't send an email that we then can't post (or send twice on retry).
    await assertBaseRateAvailable(ctx.organizationId, found.currencyCode, found.issueDate);

    // Parse optional email body
    const rawBody = await request.json().catch(() => ({}));
    const emailParsed = sendBodySchema.safeParse(rawBody);

    // Send email if requested
    if (emailParsed.success) {
      const { recipientEmail, subject, templateProps, attachPdf, includePaymentLink } = emailParsed.data;

      // Generate payment link if requested
      if (includePaymentLink) {
        let paymentLinkToken = found.paymentLinkToken;
        if (!paymentLinkToken) {
          paymentLinkToken = randomBytes(24).toString("hex");
          await db
            .update(invoice)
            .set({ paymentLinkToken, updatedAt: new Date() })
            .where(eq(invoice.id, id));
        }
        const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
        templateProps.viewUrl = `${APP_URL}/pay/${paymentLinkToken}`;
        templateProps.buttonLabel = "Pay invoice";
      }

      // Render the structured email template to HTML
      const html = await renderDocumentEmailHtml(templateProps);

      let pdfBuffer: Buffer | undefined;
      let pdfFilename: string | undefined;

      if (attachPdf) {
        try {
          const { renderInvoicePdf } = await import("@/lib/documents/pdf-renderer");
          const org = await db.query.organization.findFirst({
            where: eq(organization.id, ctx.organizationId),
          });
          const buf = await renderInvoicePdf(
            {
              invoiceNumber: found.invoiceNumber,
              issueDate: found.issueDate,
              dueDate: found.dueDate,
              currencyCode: "USD",
              lines: found.lines.map((l) => ({
                description: l.description,
                quantity: l.quantity,
                unitPrice: l.unitPrice,
                taxAmount: l.taxAmount,
                amount: l.amount,
              })),
              subtotal: found.subtotal,
              taxTotal: found.taxTotal,
              total: found.total,
              ewtAmount: found.ewtAmount,
              amountDue: found.amountDue,
              notes: found.notes,
            },
            { name: org?.name || "" },
            found.contact ? { name: found.contact.name } : { name: "Unknown" },
            {}
          );
          pdfBuffer = Buffer.from(buf);
          pdfFilename = `invoice-${found.invoiceNumber}.pdf`;
        } catch {
          // PDF generation failed, send without attachment
        }
      }

      // Get org contact email for reply-to
      const org = await db.query.organization.findFirst({
        where: eq(organization.id, ctx.organizationId),
      });

      await sendDocumentEmail({
        orgId: ctx.organizationId,
        userId: ctx.userId,
        documentType: "invoice",
        documentId: id,
        recipientEmail,
        subject,
        body: html,
        attachPdf,
        pdfBuffer,
        pdfFilename,
        replyTo: org?.contactEmail || undefined,
      });
    }

    // Snapshot org and contact details at send time
    const senderSnapshot = await buildSenderSnapshot(ctx.organizationId);
    const recipientSnapshot = found.contact
      ? buildRecipientSnapshot(found.contact)
      : { name: "Unknown", email: null, address: null, taxNumber: null };

    const stockLines = found.lines.filter((l) => l.inventoryItemId);

    // Post recognition + COGS + the status/journalEntryId update in ONE
    // transaction so a mid-post failure can't leave an orphaned journal entry,
    // a sent invoice with no GL, or relieved inventory without a posted sale.
    const updated = await db.transaction(async (tx) => {
      // BIR: set the session actor BEFORE the status change below. This does two
      // things: the audit triggers attribute their rows to the caller, and the
      // finalize trigger records who issued the number. This transaction is
      // owned by the route, so the actor is applied to it rather than by opening
      // a nested one (see lib/bir/audit/with-actor.ts).
      await setBirActor(tx, actorFromRequest(request, ctx.userId));

      // Create journal entry (DR AR, CR Revenue, CR Output VAT).
      const entry = await createInvoiceJournalEntry(
        { organizationId: ctx.organizationId, userId: ctx.userId },
        {
          invoiceNumber: found.invoiceNumber,
          total: found.total,
          taxTotal: found.taxTotal,
          subtotal: found.subtotal,
          ewtAmount: found.ewtAmount,
          lines: found.lines.map((l) => ({
            accountId: l.accountId,
            amount: l.amount,
            taxAmount: l.taxAmount,
          })),
          date: found.issueDate,
          currencyCode: found.currencyCode,
        },
        tx
      );

      // Cost of goods sold: relieve inventory + post COGS for any stock lines.
      if (stockLines.length > 0) {
        await createCogsJournalEntry(
          { organizationId: ctx.organizationId, userId: ctx.userId },
          {
            reference: found.invoiceNumber,
            date: found.issueDate,
            currencyCode: found.currencyCode,
            lines: stockLines.map((l) => ({
              inventoryItemId: l.inventoryItemId as string,
              quantity: l.quantity,
              warehouseId: l.warehouseId,
            })),
          },
          tx
        );
      }

      // BIR: the status change below is what issues the document. The
      // bir_issue_invoice_number_on_finalize trigger allocates the number and
      // writes the register row in THIS transaction — no application call is
      // needed, which is the point: every path that posts an invoice is
      // numbered, including the ones that know nothing about BIR.
      const [row] = await tx
        .update(invoice)
        .set({
          status: "sent",
          sentAt: new Date(),
          journalEntryId: entry?.id || null,
          senderSnapshot,
          recipientSnapshot,
          updatedAt: new Date(),
        })
        .where(eq(invoice.id, id))
        .returning();

      return row;
    });

    logAudit({ ctx, action: "send", entityType: "invoice", entityId: id, changes: { previousStatus: found.status }, request });

    // Read back what the trigger issued, so the caller can show the number.
    const birIssue = await db.query.birDocumentRegister.findFirst({
      where: and(
        eq(birDocumentRegister.invoiceId, id),
        eq(birDocumentRegister.action, "ISSUED")
      ),
      columns: { birInvoiceNumber: true },
    });

    return NextResponse.json({
      invoice: updated,
      birInvoiceNumber: birIssue?.birInvoiceNumber ?? null,
    });
  } catch (err) {
    return handleError(err);
  }
}
