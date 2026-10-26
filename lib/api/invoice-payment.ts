import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { invoice, payment, paymentAllocation } from "@/lib/db/schema";
import { notDeleted } from "@/lib/db/soft-delete";
import { createPaymentJournalEntry } from "@/lib/api/journal-automation";
import { getNextNumber } from "@/lib/api/numbering";
import { assertNotLocked } from "@/lib/api/period-lock";
import type { AuthContext } from "@/lib/api/auth-context";

/**
 * The one place money received against an invoice is recorded.
 *
 * Every caller — the manual "record payment" form, the Stripe webhook, and
 * (later) the PayMongo/Xendit webhooks — goes through here so that a payment
 * row, its allocation, the journal entry, and the invoice balance always move
 * together, in one transaction. Recording money without posting it to the GL is
 * the failure mode this exists to prevent: the invoice shows paid while the
 * ledger still carries the receivable.
 */

export type InvoicePaymentMethod = "bank_transfer" | "cash" | "check" | "card" | "other";

export interface RecordInvoicePaymentInput {
  organizationId: string;
  invoiceId: string;
  /** Whole cents, matching how every money column is stored. */
  amount: number;
  /** YYYY-MM-DD. */
  date: string;
  method?: InvoicePaymentMethod;
  reference?: string | null;
  bankAccountId?: string | null;
  /** Null when the payment is system-attributed (a PSP webhook). */
  createdBy?: string | null;
  stripePaymentIntentId?: string | null;
  /** Passed to the period-lock check so advisors keep their bypass rules. */
  authContext?: AuthContext;
}

export interface RecordedInvoicePayment {
  payment: typeof payment.$inferSelect;
  invoice: typeof invoice.$inferSelect;
  journalEntryId: string | null;
}

/** Thrown for anything the caller can put right; carries its own HTTP status. */
export class InvoicePaymentError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "InvoicePaymentError";
    this.status = status;
  }
}

export async function recordInvoicePayment(
  input: RecordInvoicePaymentInput
): Promise<RecordedInvoicePayment> {
  const { organizationId, invoiceId, amount, date } = input;

  if (!Number.isInteger(amount) || amount <= 0) {
    throw new InvoicePaymentError("Payment amount must be a positive number of cents.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new InvoicePaymentError("Payment date must be YYYY-MM-DD.");
  }

  // Recording a payment posts DR Bank / CR AR, so a locked or closed period
  // must refuse it — the same rule the manual form applies.
  await assertNotLocked(organizationId, date, input.authContext);

  const paymentNumber = await getNextNumber(
    organizationId,
    "payment",
    "payment_number",
    "PAY"
  );

  return db.transaction(async (tx) => {
    // Row-lock the invoice. A webhook retry and a manual entry can arrive at the
    // same moment; without the lock both read the same amount due and one of
    // them overpays.
    const [found] = await tx
      .select()
      .from(invoice)
      .where(
        and(
          eq(invoice.id, invoiceId),
          eq(invoice.organizationId, organizationId),
          notDeleted(invoice.deletedAt)
        )
      )
      .for("update");

    if (!found) throw new InvoicePaymentError("Invoice not found.", 404);
    if (found.status === "draft" || found.status === "void") {
      throw new InvoicePaymentError("Cannot record a payment for this invoice status.");
    }
    if (found.amountDue <= 0) {
      throw new InvoicePaymentError("This invoice is already paid in full.");
    }
    // An overpayment would drive the balance negative and overstate cash.
    if (amount > found.amountDue) {
      throw new InvoicePaymentError(
        "Payment is more than the amount still due on this invoice."
      );
    }

    const newAmountPaid = found.amountPaid + amount;
    const newAmountDue = found.total - newAmountPaid;
    const newStatus = newAmountDue <= 0 ? "paid" : "partial";

    const [created] = await tx
      .insert(payment)
      .values({
        organizationId,
        contactId: found.contactId,
        paymentNumber,
        type: "received",
        date,
        amount,
        method: input.method ?? "bank_transfer",
        reference: input.reference || null,
        bankAccountId: input.bankAccountId || null,
        // Defaults to USD in the schema; a payment must carry its document's
        // currency or every FX report misreads it.
        currencyCode: found.currencyCode,
        stripePaymentIntentId: input.stripePaymentIntentId || null,
        createdBy: input.createdBy || null,
      })
      .returning();

    await tx.insert(paymentAllocation).values({
      paymentId: created.id,
      documentType: "invoice",
      documentId: invoiceId,
      amount,
    });

    const journalEntry = await createPaymentJournalEntry(
      // A webhook has no signed-in user. journal_entry.created_by is nullable,
      // so the entry is system-attributed rather than credited to a person who
      // did not do it.
      { organizationId, userId: (input.createdBy ?? null) as unknown as string },
      {
        type: "invoice",
        reference: paymentNumber,
        amount,
        date,
        allocations: [
          {
            amount,
            currencyCode: found.currencyCode,
            issueDate: found.issueDate,
          },
        ],
      },
      tx
    );

    const journalEntryId = journalEntry?.id ?? null;

    // createPaymentJournalEntry returns null when the org has no account 1100
    // (cash/bank) or 1200 (receivable). Recording cash with no ledger entry is
    // exactly the imbalance this function exists to prevent, so treat it as a
    // setup error and roll the whole thing back.
    if (!journalEntryId) {
      throw new InvoicePaymentError(
        "Could not post this payment to the ledger: the chart of accounts is missing account 1100 (cash/bank) or 1200 (accounts receivable).",
        422
      );
    }

    await tx
      .update(payment)
      .set({ journalEntryId })
      .where(eq(payment.id, created.id));

    const [updated] = await tx
      .update(invoice)
      .set({
        amountPaid: newAmountPaid,
        amountDue: Math.max(0, newAmountDue),
        status: newStatus,
        paidAt: newStatus === "paid" ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(invoice.id, invoiceId))
      .returning();

    return {
      payment: { ...created, journalEntryId },
      invoice: updated,
      journalEntryId,
    };
  });
}
