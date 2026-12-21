import { supabase } from "~/lib/supabase";

export type RefundStatus = "initiated" | "processing" | "completed";
export type RefundReason = 
  | "customer_cancelled"
  | "host_rejected"
  | "admin_cancelled"
  | "deposit_refund";

export type AdminRefund = {
  id: string;
  booking_id: string;
  customer_id: string;
  reason: RefundReason;
  amount_paid: number;
  cancellation_charge: number;
  refund_amount: number;
  status: RefundStatus;
  reference: string | null;
  admin_note: string | null;
  initiated_at: string;
  processing_at: string | null;
  completed_at: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  car_name: string | null;
  registration_number: string | null;
};

export type RefundBankDetails = {
  bank_account_holder: string | null;
  bank_account_number: string | null;
  ifsc_code: string | null;
};

export const REFUND_REASON_LABEL: Record<RefundReason, string> = {
  customer_cancelled: "Customer cancelled",
  host_rejected: "Host rejected",
  admin_cancelled: "Admin cancelled",
  deposit_refund: "Deposit after trip",
};

export const REFUND_STATUS_LABEL: Record<RefundStatus, string> = {
  initiated: "Initiated",
  processing: "Processing",
  completed: "Completed",
};

const REFUND_SELECT = `
  id, booking_id, customer_id, reason, amount_paid, cancellation_charge,
  refund_amount, status, reference, admin_note, initiated_at, processing_at,
  completed_at,
  customer:profiles!customer_id (full_name, phone),
  booking:bookings!booking_id (
    car:cars (registration_number, car_brands (name), car_models (name))
  )
`;

function normalizeRefund(row: any): AdminRefund {
  const car = row.booking?.car;
  return {
    id: row.id,
    booking_id: row.booking_id,
    customer_id: row.customer_id,
    reason: row.reason,
    amount_paid: Number(row.amount_paid ?? 0),
    cancellation_charge: Number(row.cancellation_charge ?? 0),
    refund_amount: Number(row.refund_amount ?? 0),
    status: row.status,
    reference: row.reference ?? null,
    admin_note: row.admin_note ?? null,
    initiated_at: row.initiated_at,
    processing_at: row.processing_at ?? null,
    completed_at: row.completed_at ?? null,
    customer_name: row.customer?.full_name ?? null,
    customer_phone: row.customer?.phone ?? null,
    car_name:
      [car?.car_brands?.name, car?.car_models?.name].filter(Boolean).join(" ") || null,
    registration_number: car?.registration_number ?? null,
  };
}

export async function getRefunds(): Promise<AdminRefund[]> {
  const { data, error } = await supabase
    .from("booking_refunds")
    .select(REFUND_SELECT)
    .order("initiated_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(normalizeRefund);
}

export async function getRefundForBooking(bookingId: string): Promise<AdminRefund | null> {
  const { data, error } = await supabase
    .from("booking_refunds")
    .select(REFUND_SELECT)
    .eq("booking_id", bookingId)
    .maybeSingle();
  if (error) throw error;
  return data ? normalizeRefund(data) : null;
}

/** For a cancelled booking that never got a refund record. */
export async function createMissingRefund(
  bookingId: string,
  reason: Exclude<RefundReason, "deposit_refund">,
) {
  const { error } = await supabase.rpc("create_missing_refund_admin" as any, {
    p_booking_id: bookingId,
    p_reason: reason,
  });
  if (error) throw error;
}

/**
 * Sets how much of the deposit goes back after trip charges. With nothing
 * left to refund, the record is closed and the deposit becomes forfeited.
 * The payout itself is recorded later with updateRefund.
 */
export async function settleDepositRefund(bookingId: string, refundAmount: number) {
  const amount = Number(Math.max(0, refundAmount).toFixed(2));
  const { data, error } = await supabase
    .from("booking_refunds")
    .update({
      refund_amount: amount,
      ...(amount === 0 ? { status: "completed" } : {}),
    })
    .eq("booking_id", bookingId)
    .eq("reason", "deposit_refund")
    .neq("status", "completed")
    .select("id");

  if (error) throw error;
  if (!data?.length) {
    throw new Error("No open deposit refund found for this booking.");
  }
}

/** The bank account the customer saved in the app, to pay the refund into. */
export async function getRefundBankDetails(customerId: string): Promise<RefundBankDetails | null> {
  const { data, error } = await supabase
    .from("customers")
    .select("bank_account_holder, bank_account_number, ifsc_code")
    .eq("id", customerId)
    .maybeSingle();
  if (error) throw error;
  return data ?? null;
}

export type RefundUpdate = {
  status: RefundStatus;
  refund_amount: number;
  reference: string;
  admin_note: string;
};

export async function updateRefund(refund: AdminRefund, next: RefundUpdate) {
  if (!Number.isFinite(next.refund_amount) || next.refund_amount < 0) {
    throw new Error("Refund amount can't be negative.");
  }
  if (next.refund_amount > refund.amount_paid) {
    throw new Error(`Refund can't be more than the ₹${refund.amount_paid} paid.`);
  }
  if (next.status === "completed" && next.refund_amount > 0 && !next.reference.trim()) {
    throw new Error("Add the bank or UPI transaction reference before completing.");
  }

  const { data, error } = await supabase
    .from("booking_refunds")
    .update({
      status: next.status,
      refund_amount: Number(next.refund_amount.toFixed(2)),
      reference: next.reference.trim() || null,
      admin_note: next.admin_note.trim() || null,
    })
    .eq("id", refund.id)
    .select("id");

  if (error) throw error;
  if (!data?.length) {
    throw new Error("Refund was not saved. Check that you are logged in as an admin.");
  }
}
