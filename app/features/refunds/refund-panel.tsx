import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import {
  createMissingRefund,
  getRefundForBooking,
  REFUND_REASON_LABEL,
  REFUND_STATUS_LABEL,
} from "~/api/refunds";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { formatInr, RefundDialog, REFUND_STATUS_CLASS } from "./refund-dialog";

/**
 * Cancellation or deposit refund for a booking, with the manual update dialog.
 * A cancelled booking without a refund record can get one here; a completed
 * one without a cash deposit shows nothing.
 */
export function RefundPanel({
  bookingId,
  bookingStatus,
}: {
  bookingId: string;
  bookingStatus: string;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const { data: refund, isLoading } = useQuery({
    queryKey: ["refund", bookingId],
    queryFn: () => getRefundForBooking(bookingId),
  });

  const { mutate: create, isPending: creating } = useMutation({
    mutationFn: (reason: Parameters<typeof createMissingRefund>[1]) =>
      createMissingRefund(bookingId, reason),
    onSuccess: () => {
      toast.success("Refund created.");
      queryClient.invalidateQueries({ queryKey: ["refund", bookingId] });
      queryClient.invalidateQueries({ queryKey: ["refunds"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (isLoading || (!refund && bookingStatus === "completed")) return null;

  const isDeposit = refund?.reason === "deposit_refund";
  const missingReasons =
    bookingStatus === "rejected"
      ? (["host_rejected"] as const)
      : (["customer_cancelled", "admin_cancelled"] as const);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">
          {isDeposit ? "Deposit refund" : "Customer refund"}
        </CardTitle>
        {refund && (
          <Badge className={REFUND_STATUS_CLASS[refund.status]}>
            {REFUND_STATUS_LABEL[refund.status]}
          </Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {!refund ? (
          <>
            <p className="text-sm text-muted-foreground">
              No refund recorded. If the customer is owed one, create it here.
            </p>
            {missingReasons.map((reason) => (
              <Button
                key={reason}
                className="w-full"
                variant="outline"
                disabled={creating}
                onClick={() => create(reason)}
              >
                Create refund: {REFUND_REASON_LABEL[reason].toLowerCase()}
              </Button>
            ))}
          </>
        ) : (
          <>
            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Reason</span>
                <span>{REFUND_REASON_LABEL[refund.reason]}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">
                  {isDeposit ? "Deposit paid" : "Paid"}
                </span>
                <span>{formatInr(refund.amount_paid)}</span>
              </div>
              {refund.cancellation_charge > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    {isDeposit ? "Trip charges" : "Cancellation charge"}
                  </span>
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
