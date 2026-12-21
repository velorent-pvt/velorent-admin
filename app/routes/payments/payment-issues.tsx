import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";

import {
  getPaymentOrderIssues,
  markPaymentOrderRefunded,
  recheckPaymentOrder,
  type PaymentOrder,
} from "~/api/payment-orders";
import { Loader } from "~/components/shared/Loader";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";

type Filter = "needs_refund" | "created" | "refunded";

const FILTER_LABEL: Record<Filter, string> = {
  needs_refund: "Needs refund",
  created: "Unconfirmed",
  refunded: "Refunded",
};

function fmtDate(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function fmtInr(value: number) {
  return `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export default function PaymentIssues() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>("needs_refund");

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["payment-order-issues"],
    queryFn: getPaymentOrderIssues,
    refetchInterval: 60 * 1000,
  });

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["payment-order-issues"] });

  const recheck = useMutation({
    mutationFn: (orderId: string) => recheckPaymentOrder(orderId),
    onSuccess: (result) => {
      refresh();
      queryClient.invalidateQueries({ queryKey: ["admin_bookings"] });
      if (result?.status === "booking_created") toast.success("Paid: booking created.");
      else if (result?.status === "needs_refund")
        toast.error(`Paid, but no booking possible: ${result.reason ?? ""}`);
      else if (result?.status === "expired") toast.message("Order expired without payment.");
      else toast.message("Not paid yet.");
    },
    onError: (error: any) => toast.error(error?.message ?? "Could not check the order."),
  });

  const markRefunded = useMutation({
    mutationFn: ({ order, reference }: { order: PaymentOrder; reference: string }) =>
      markPaymentOrderRefunded(order, reference),
    onSuccess: () => {
      refresh();
      toast.success("Marked as refunded.");
    },
    onError: (error: any) => toast.error(error?.message ?? "Could not update the order."),
  });

  if (isLoading) return <Loader />;

  const counts = {
    needs_refund: orders.filter((o) => o.status === "needs_refund").length,
    created: orders.filter((o) => o.status === "created").length,
    refunded: orders.filter((o) => o.status === "refunded").length,
  };
  const visible = orders.filter((o) => o.status === filter);

  return (
    <div className="max-w-7xl mx-auto flex flex-col gap-6 p-4 md:p-6 my-6">
      <div>
        <h1 className="text-2xl font-semibold">Payment Issues</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Bookings are created automatically once Cashfree confirms a payment.
          Orders land here when the customer paid but the booking couldn't be
          made (car taken, amount mismatch), or when a payment is still
          unconfirmed after 15 minutes. Unconfirmed orders are re-checked every
          5 minutes for 3 days.
        </p>
      </div>

      <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
        <TabsList>
          {(Object.keys(FILTER_LABEL) as Filter[]).map((key) => (
            <TabsTrigger key={key} value={key}>
              {FILTER_LABEL[key]} ({counts[key]})
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="border rounded-md">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Order</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Trip</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>Details</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                  Nothing here.
                </TableCell>
              </TableRow>
            ) : (
              visible.map((order) => (
                <TableRow key={order.order_id}>
                  <TableCell className="align-top">
                    <div className="font-mono text-xs">{order.order_id}</div>
                    <div className="text-xs text-muted-foreground">
                      {fmtDate(order.created_at)}
                    </div>
                    {order.gateway_payment_id && (
                      <div className="text-xs text-muted-foreground">
                        Payment {order.gateway_payment_id}
                        {order.payment_method ? ` · ${order.payment_method}` : ""}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="align-top">
                    <div>{order.customer_name ?? "—"}</div>
                    <div className="text-xs text-muted-foreground">
                      {order.customer_phone ?? ""}
                    </div>
                  </TableCell>
                  <TableCell className="align-top text-xs">
                    <div>{fmtDate(order.start_time)}</div>
                    <div className="text-muted-foreground">to {fmtDate(order.end_time)}</div>
                    {order.car_id && (
                      <Link className="underline" to={`/cars/${order.car_id}`}>
                        View car
                      </Link>
                    )}
                  </TableCell>
                  <TableCell className="align-top font-medium">
                    {fmtInr(order.amount)}
                  </TableCell>
                  <TableCell className="align-top text-xs max-w-xs">
                    {order.status === "created" ? (
                      <Badge variant="outline">
                        Last checked {fmtDate(order.last_checked_at)}
                      </Badge>
                    ) : (
                      order.failure_reason ?? "—"
                    )}
                  </TableCell>
                  <TableCell className="align-top text-right">
                    <div className="flex flex-col items-end gap-2">
                      {order.status === "created" && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={recheck.isPending}
                          onClick={() => recheck.mutate(order.order_id)}
                        >
                          Check with Cashfree
                        </Button>
                      )}
                      {order.status === "needs_refund" && (
                        <Button
                          size="sm"
                          disabled={markRefunded.isPending}
                          onClick={() => {
                            const reference = window.prompt(
                              `Refund ${fmtInr(order.amount)} to ${order.customer_name ?? "the customer"} manually, then enter the bank/UPI reference:`,
                            );
                            if (reference === null) return;
                            markRefunded.mutate({ order, reference });
                          }}
                        >
                          Mark refunded
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
