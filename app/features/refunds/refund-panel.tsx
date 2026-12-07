import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { getRefundForBooking, REFUND_REASON_LABEL, REFUND_STATUS_LABEL } from "~/api/refunds";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { formatInr, RefundDialog, REFUND_STATUS_CLASS } from "./refund-dialog";

/** Refund for a cancelled or rejected booking, with the manual update dialog. */
export function RefundPanel({ bookingId }: { bookingId: string }) {
  const [open, setOpen] = useState(false);
  const { data: refund, isLoading } = useQuery({
    queryKey: ["refund", bookingId],
    queryFn: () => getRefundForBooking(bookingId),
  });

  if (isLoading) return null;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Customer refund</CardTitle>
        {refund && (
          <Badge className={REFUND_STATUS_CLASS[refund.status]}>
            {REFUND_STATUS_LABEL[refund.status]}
          </Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {!refund ? (
          <p className="text-sm text-muted-foreground">
            No refund is due for this booking.
          </p>
        ) : (
          <>
            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Reason</span>
                <span>{REFUND_REASON_LABEL[refund.reason]}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Paid</span>
                <span>{formatInr(refund.amount_paid)}</span>
              </div>
              {refund.cancellation_charge > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Cancellation charge</span>
                  <span>{formatInr(refund.cancellation_charge)}</span>
                </div>
              )}
              <div className="flex justify-between font-semibold">
                <span>Refund</span>
                <span>{formatInr(refund.refund_amount)}</span>
              </div>
              {refund.reference && (
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Reference</span>
                  <span className="break-all text-right">{refund.reference}</span>
                </div>
              )}
            </div>
            <Button className="w-full" variant="outline" onClick={() => setOpen(true)}>
              Update refund
            </Button>
            {open && <RefundDialog refund={refund} open onOpenChange={setOpen} />}
          </>
        )}
      </CardContent>
    </Card>
  );
}
