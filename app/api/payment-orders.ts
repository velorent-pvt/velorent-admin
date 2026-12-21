import { supabase } from "~/lib/supabase";

export type PaymentOrderStatus =
  | "created"
  | "booking_created"
  | "needs_refund"
  | "refunded"
  | "expired";

export type PaymentOrder = {
  order_id: string;
  customer_id: string;
  car_id: string | null;
  amount: number;
  status: PaymentOrderStatus;
  booking_id: string | null;
  gateway_payment_id: string | null;
  payment_method: string | null;
  failure_reason: string | null;
  paid_at: string | null;
  last_checked_at: string | null;
  created_at: string;
  customer_name: string | null;
  customer_phone: string | null;
  start_time: string | null;
  end_time: string | null;
};

/**
 * Orders that need an admin: paid but no booking (needs_refund), and orders
 * still unconfirmed after 15 minutes (the backend keeps checking these).
 */
export async function getPaymentOrderIssues(): Promise<PaymentOrder[]> {
  const unconfirmedBefore = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from("payment_orders" as any)
    .select(
      `order_id, customer_id, car_id, amount, status, booking_id,
       gateway_payment_id, payment_method, failure_reason, paid_at,
       last_checked_at, created_at, booking_payload,
       customer:profiles!customer_id (full_name, phone)`,
    )
    .or(
      `status.in.(needs_refund,refunded),and(status.eq.created,created_at.lt.${unconfirmedBefore})`,
    )
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;

  return ((data ?? []) as any[]).map((row) => ({
    order_id: row.order_id,
    customer_id: row.customer_id,
    car_id: row.car_id,
    amount: Number(row.amount ?? 0),
    status: row.status,
    booking_id: row.booking_id,
    gateway_payment_id: row.gateway_payment_id,
    payment_method: row.payment_method,
    failure_reason: row.failure_reason,
    paid_at: row.paid_at,
    last_checked_at: row.last_checked_at,
    created_at: row.created_at,
    customer_name: row.customer?.full_name ?? null,
    customer_phone: row.customer?.phone ?? null,
    start_time: row.booking_payload?.start_time ?? null,
    end_time: row.booking_payload?.end_time ?? null,
  }));
}

/** Asks the backend to check the order with Cashfree and create the booking if paid. */
export async function recheckPaymentOrder(orderId: string) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Your login session has expired. Log in again.");

  const res = await fetch(
    `${import.meta.env.VITE_API_URL}/payments/cashfree/finalize-order`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "ngrok-skip-browser-warning": "true",
      },
      body: JSON.stringify({ order_id: orderId }),
    },
  );
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) {
    throw new Error(body?.message ?? "Could not check the order.");
  }
  return body.booking as { status: string; booking_id?: string; reason?: string } | null;
}

/** Records that an admin refunded a paid order that has no booking. */
export async function markPaymentOrderRefunded(
  order: Pick<PaymentOrder, "order_id" | "failure_reason">,
  reference: string,
) {
  const note = reference.trim()
    ? `Refunded manually (reference: ${reference.trim()}).`
    : "Refunded manually.";
  const { error } = await supabase
    .from("payment_orders" as any)
    .update({
      status: "refunded",
      failure_reason: [order.failure_reason, note].filter(Boolean).join(" "),
      updated_at: new Date().toISOString(),
    })
    .eq("order_id", order.order_id)
    .eq("status", "needs_refund");
  if (error) throw error;
}
