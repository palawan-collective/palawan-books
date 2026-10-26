import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/api/auth-context";
import { requireRole } from "@/lib/api/require-role";
import { handleError } from "@/lib/api/response";
import { logAudit } from "@/lib/api/audit";
import {
  InvoicePaymentError,
  recordInvoicePayment,
} from "@/lib/api/invoice-payment";
import { z } from "zod";

const paySchema = z.object({
  amount: z.number().int().min(1),
  date: z.string().min(1),
  method: z.enum(["bank_transfer", "cash", "check", "card", "other"]).default("bank_transfer"),
  reference: z.string().nullable().optional(),
  bankAccountId: z.string().uuid().nullable().optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const ctx = await getAuthContext(request);
    requireRole(ctx, "manage:payments");

    const body = await request.json();
    const parsed = paySchema.parse(body);

    // The payment row, its allocation, the journal entry, and the invoice
    // balance all move together inside recordInvoicePayment — this route is
    // now only auth, validation, and audit.
    const result = await recordInvoicePayment({
      organizationId: ctx.organizationId,
      invoiceId: id,
      amount: parsed.amount,
      date: parsed.date,
      method: parsed.method,
      reference: parsed.reference,
      bankAccountId: parsed.bankAccountId,
      createdBy: ctx.userId,
      authContext: ctx,
    });

    logAudit({
      ctx,
      action: "pay",
      entityType: "invoice",
      entityId: id,
      changes: { amount: parsed.amount, journalEntryId: result.journalEntryId },
      request,
    });

    return NextResponse.json({
      invoice: result.invoice,
      payment: {
        id: result.payment.id,
        paymentNumber: result.payment.paymentNumber,
        date: result.payment.date,
        amount: parsed.amount,
        method: result.payment.method,
      },
    });
  } catch (err) {
    if (err instanceof InvoicePaymentError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return handleError(err);
  }
}
