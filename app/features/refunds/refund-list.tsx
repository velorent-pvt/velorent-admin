import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router";

import {
  getRefunds,
  REFUND_REASON_LABEL,
  REFUND_STATUS_LABEL,
  type AdminRefund,
  type RefundStatus,
} from "~/api/refunds";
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
import { formatInr, RefundDialog, REFUND_STATUS_CLASS } from "./refund-dialog";

type Filter = "open" | RefundStatus | "all";

function formatDate(value: string) {
  return new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

export function RefundList() {
  const [filter, setFilter] = useState<Filter>("open");
  const [selected, setSelected] = useState<AdminRefund | null>(null);

  const { data: refunds = [], isLoading } = useQuery({
    queryKey: ["refunds"],
    queryFn: getRefunds,
  });

  const counts = useMemo(
    () => ({
      open: refunds.filter((r) => r.status !== "completed").length,
      pendingAmount: refunds
        .filter((r) => r.status !== "completed")
        .reduce((sum, r) => sum + r.refund_amount, 0),
    }),
    [refunds],
  );

  const visible = refunds.filter((refund) =>
    filter === "all"
      ? true
      : filter === "open"
        ? refund.status !== "completed"
        : refund.status === filter,
  );

  if (isLoading) return <Loader />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Customer Refunds</h1>
          <p className="text-sm text-muted-foreground">
            {counts.open} to pay · {formatInr(counts.pendingAmount)} outstanding
          </p>
        </div>
        <Tabs value={filter} onValueChange={(value) => setFilter(value as Filter)}>
          <TabsList>
            <TabsTrigger value="open">To pay</TabsTrigger>
            <TabsTrigger value="initiated">Initiated</TabsTrigger>
            <TabsTrigger value="processing">Processing</TabsTrigger>
            <TabsTrigger value="completed">Completed</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Booking</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="text-right">Refund</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Initiated</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                  No refunds here.
                </TableCell>
              </TableRow>
            ) : (
              visible.map((refund) => (
                <TableRow key={refund.id}>
                  <TableCell>
                    <Link
                      to={`/bookings/${refund.booking_id}`}
                      className="font-medium text-primary hover:underline"
                    >
                      #{refund.booking_id.slice(-8).toUpperCase()}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      {refund.car_name} {refund.registration_number}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div>{refund.customer_name ?? "-"}</div>
                    <div className="text-xs text-muted-foreground">{refund.customer_phone}</div>
                  </TableCell>
                  <TableCell>{REFUND_REASON_LABEL[refund.reason]}</TableCell>
                  <TableCell className="text-right">{formatInr(refund.amount_paid)}</TableCell>
                  <TableCell className="text-right font-semibold">
                    {formatInr(refund.refund_amount)}
                  </TableCell>
                  <TableCell>
                    <Badge className={REFUND_STATUS_CLASS[refund.status]}>
                      {REFUND_STATUS_LABEL[refund.status]}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(refund.initiated_at)}</TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" onClick={() => setSelected(refund)}>
                      Update
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {selected && (
        <RefundDialog
          key={selected.id}
          refund={selected}
          open
          onOpenChange={(open) => !open && setSelected(null)}
        />
      )}
    </div>
  );
}
