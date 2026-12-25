import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Copy, RefreshCw, Search } from "lucide-react";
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
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { cn } from "~/lib/utils";

type Filter = "needs_refund" | "created" | "refunded";

const FILTERS: Record<Filter, { label: string; help: string; empty: string }> = {
  needs_refund: {
    label: "Needs refund",
    help: "The customer paid but the booking couldn't be made. Refund them, then mark it here.",
    empty: "No refunds waiting.",
  },
  created: {
    label: "Unconfirmed",
    help: "Checkout started over 15 minutes ago with no confirmed payment. Checked automatically every 5 minutes for 3 days.",
    empty: "No unconfirmed payments.",
  },
  refunded: {
    label: "Refunded",
    help: "Orders already marked as refunded.",
    empty: "No refunded orders yet.",
  },
};

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
// The backend checks every 5 minutes for 3 days, so a longer gap means its
// checks are failing.
const AUTO_CHECK_MAX_AGE = 3 * DAY;
const CHECK_OVERDUE_AFTER = 20 * MINUTE;

function fmtDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function fmtAgo(value: string) {
  const elapsed = Math.max(0, Date.now() - Date.parse(value));
  if (elapsed < MINUTE) return "just now";
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} hr ago`;
  const days = Math.floor(elapsed / DAY);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

function fmtInr(value: number) {
  return `₹${value.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

type CheckState = "ok" | "overdue" | "stopped";

function getCheckState(order: PaymentOrder): CheckState {
  const now = Date.now();
  if (now - Date.parse(order.created_at) > AUTO_CHECK_MAX_AGE) return "stopped";
  const last = Date.parse(order.last_checked_at ?? order.created_at);
  return now - last > CHECK_OVERDUE_AFTER ? "overdue" : "ok";
}

function isOverdue(order: PaymentOrder) {
  return order.status === "created" && getCheckState(order) === "overdue";
}

function matchesSearch(order: PaymentOrder, search: string) {
  const term = search.trim().toLowerCase();
  if (!term) return true;
  return [
    order.customer_name,
    order.customer_phone,
    order.order_id,
    order.gateway_payment_id,
  ].some((value) => value?.toLowerCase().includes(term));
}

function CustomerInfo({ order }: { order: PaymentOrder }) {
  return (
    <>
      <div className="font-medium break-words">{order.customer_name ?? "—"}</div>
      {order.customer_phone && (
        <a
          href={`tel:${order.customer_phone}`}
          className="text-xs text-muted-foreground hover:text-foreground hover:underline"
        >
          {order.customer_phone}
        </a>
      )}
    </>
  );
}

function TripInfo({ order }: { order: PaymentOrder }) {
  return (
    <>
      <div>{fmtDate(order.start_time)}</div>
      <div className="text-muted-foreground">to {fmtDate(order.end_time)}</div>
      {order.car_id && (
        <Link
          className="font-medium text-primary hover:underline"
          to={`/cars/${order.car_id}`}
        >
          View car
        </Link>
      )}
    </>
  );
}

function StatusInfo({ order }: { order: PaymentOrder }) {
  if (order.status !== "created") return <>{order.failure_reason ?? "—"}</>;

  const state = getCheckState(order);
  const lastChecked = order.last_checked_at
    ? `Checked ${fmtAgo(order.last_checked_at)}`
    : "Never checked";

  if (state === "overdue") {
    return (
      <>
        <div className="flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-400">
          <AlertTriangle className="size-3.5 shrink-0" />
          Automatic check failing
        </div>
        <div className="text-muted-foreground">{lastChecked}. May be paid.</div>
      </>
    );
  }
  return (
    <>
      <div>No payment confirmed</div>
      <div className="text-muted-foreground" title={fmtDate(order.last_checked_at)}>
        {state === "stopped" ? "Automatic checks ended" : lastChecked}
      </div>
    </>
  );
}

function OrderInfo({ order }: { order: PaymentOrder }) {
  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(order.order_id);
      toast.success("Order ID copied.");
    } catch {
      toast.error("Could not copy the order ID.");
    }
  };

  return (
    <>
      <div title={fmtDate(order.created_at)}>Started {fmtAgo(order.created_at)}</div>
      <button
        type="button"
        onClick={copyId}
        title={`Copy ${order.order_id}`}
        aria-label={`Copy order ID ${order.order_id}`}
        className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-muted-foreground hover:text-foreground"
      >
        …{order.order_id.slice(-8)}
        <Copy className="size-3" />
      </button>
      {order.gateway_payment_id && (
        <div className="break-words text-muted-foreground">
          Payment {order.gateway_payment_id}
          {order.payment_method ? ` · ${order.payment_method}` : ""}
        </div>
      )}
    </>
  );
}

export default function PaymentIssues() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>("needs_refund");
  const [search, setSearch] = useState("");

  const {
    data: orders = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["payment-order-issues"],
    queryFn: getPaymentOrderIssues,
    refetchInterval: 60 * 1000,
  });

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["payment-order-issues"] });

  // Errors are shown by the app-wide mutation handler in root.tsx.
  const recheck = useMutation({
    mutationFn: (orderId: string) => recheckPaymentOrder(orderId),
    onSuccess: (result) => {
      refresh();
      queryClient.invalidateQueries({ queryKey: ["admin_bookings"] });
      if (result?.status === "booking_created") toast.success("Paid: booking created.");
      else if (result?.status === "needs_refund")
        toast.error(`Paid, but no booking possible: ${result.reason ?? ""}`);
      else if (result?.status === "expired") toast.message("Order expired without payment.");
      else if (result?.status === "error")
        toast.error("Cashfree could not return this order's status.");
      else toast.message("Not paid yet.");
    },
  });

  const markRefunded = useMutation({
    mutationFn: ({ order, reference }: { order: PaymentOrder; reference: string }) =>
      markPaymentOrderRefunded(order, reference),
    onSuccess: () => {
      refresh();
      toast.success("Marked as refunded.");
    },
  });

  if (isLoading) return <Loader />;

  const inTab = orders.filter((o) => o.status === filter);
  // Failing checks first: those customers may have paid.
  const visible = inTab
    .filter((o) => matchesSearch(o, search))
    .sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)));

  const renderAction = (order: PaymentOrder) => {
    if (order.status === "created") {
      const checking = recheck.isPending && recheck.variables === order.order_id;
      return (
        <Button
          size="sm"
          variant={isOverdue(order) ? "default" : "outline"}
          disabled={recheck.isPending}
          onClick={() => recheck.mutate(order.order_id)}
        >
          <RefreshCw className={cn(checking && "animate-spin")} />
          {checking ? "Checking…" : "Check now"}
        </Button>
      );
    }
    if (order.status === "needs_refund") {
      return (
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
      );
    }
    return null;
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Payment Issues</h1>
        <p className="mt-1 text-sm text-muted-foreground">{FILTERS[filter].help}</p>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <Tabs
          value={filter}
          onValueChange={(v) => setFilter(v as Filter)}
          className="max-w-full overflow-x-auto"
        >
          <TabsList>
            {(Object.keys(FILTERS) as Filter[]).map((key) => (
              <TabsTrigger key={key} value={key}>
                {FILTERS[key].label} ({orders.filter((o) => o.status === key).length})
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="relative w-full md:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Name, phone or order ID"
            aria-label="Search orders"
            className="bg-card pl-9"
          />
        </div>
      </div>

      {isError && orders.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border bg-card py-12 text-sm">
          <p>Could not load payment issues.</p>
          <Button size="sm" variant="outline" onClick={() => refetch()}>
            Try again
          </Button>
        </div>
      ) : visible.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border bg-card py-12 text-sm text-muted-foreground">
          {inTab.length > 0 ? (
            "No orders match your search."
          ) : (
            <>
              <CheckCircle2 className="size-6" />
              {FILTERS[filter].empty}
            </>
          )}
        </div>
      ) : (
        <>
          {/* Small screens: the table doesn't fit beside the sidebar. */}
          <div className="grid gap-3 xl:hidden">
            {visible.map((order) => (
              <div
                key={order.order_id}
                className={cn(
                  "rounded-lg border bg-card p-4",
                  isOverdue(order) && "border-amber-300 bg-amber-50 dark:bg-amber-950/30",
                )}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <CustomerInfo order={order} />
                  </div>
                  <div className="font-semibold tabular-nums">{fmtInr(order.amount)}</div>
                </div>
                <div className="mt-3 grid gap-3 text-xs sm:grid-cols-3">
                  <div>
                    <TripInfo order={order} />
                  </div>
                  <div className="min-w-0 break-words">
                    <StatusInfo order={order} />
                  </div>
                  <div className="min-w-0">
                    <OrderInfo order={order} />
                  </div>
                </div>
                {order.status !== "refunded" && (
                  <div className="mt-3 flex justify-end">{renderAction(order)}</div>
                )}
              </div>
            ))}
          </div>

          <div className="hidden overflow-hidden rounded-lg border bg-card xl:block">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableHead className="pl-4">Customer</TableHead>
                  <TableHead>Trip requested</TableHead>
                  <TableHead className="pr-8 text-right">Amount</TableHead>
                  <TableHead>{filter === "created" ? "Payment status" : "Reason"}</TableHead>
                  <TableHead>Order</TableHead>
                  {filter !== "refunded" && (
                    <TableHead className="pr-4 text-right">Action</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((order) => (
                  <TableRow
                    key={order.order_id}
                    className={cn(
                      "[&>td]:py-3",
                      isOverdue(order) &&
                        "bg-amber-50 hover:bg-amber-100/70 dark:bg-amber-950/30",
                    )}
                  >
                    <TableCell className="pl-4 align-top whitespace-normal">
                      <CustomerInfo order={order} />
                    </TableCell>
                    <TableCell className="align-top text-xs">
                      <TripInfo order={order} />
                    </TableCell>
                    <TableCell className="pr-8 text-right align-top font-semibold tabular-nums">
                      {fmtInr(order.amount)}
                    </TableCell>
                    <TableCell className="max-w-xs align-top text-xs whitespace-normal">
                      <StatusInfo order={order} />
                    </TableCell>
                    <TableCell className="max-w-52 align-top text-xs whitespace-normal">
                      <OrderInfo order={order} />
                    </TableCell>
                    {filter !== "refunded" && (
                      <TableCell className="pr-4 text-right align-top">
                        {renderAction(order)}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
