import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import {
  DEALER_PAYMENT_METHODS,
  setDealerPayment,
  type DealerPaymentMethod,
} from "~/api/bookings";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";

export function PaymentMethodSelect({
  value,
  onChange,
}: {
  value: DealerPaymentMethod;
  onChange: (value: DealerPaymentMethod) => void;
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as DealerPaymentMethod)}>
      <SelectTrigger className="w-full" aria-label="Payment method">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(DEALER_PAYMENT_METHODS).map(([key, label]) => (
          <SelectItem key={key} value={key}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Marks a dealer booking's payment, collected outside the app, as received or pending. */
export function DealerPaymentPanel({
  bookingId,
  amount,
  receivedMethod,
  locked,
}: {
  bookingId: string;
  amount: number;
  /** How it was paid, or null while the payment is pending. */
  receivedMethod: string | null;
  /** Cancelled and rejected bookings can't be changed. */
  locked: boolean;
}) {
  const queryClient = useQueryClient();
  const [method, setMethod] = useState<DealerPaymentMethod>("cash");
  const received = receivedMethod !== null;

  const { mutate: save, isPending } = useMutation({
    mutationFn: (next: boolean) => setDealerPayment(bookingId, next ? method : null),
    onSuccess: (_, next) => {
      toast.success(next ? "Payment marked as received." : "Payment marked as pending.");
      queryClient.invalidateQueries({ queryKey: ["booking-payments", bookingId] });
      queryClient.invalidateQueries({ queryKey: ["admin_bookings"] });
      queryClient.invalidateQueries({ queryKey: ["admin_payments"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Dealer payment</CardTitle>
        <Badge
          className={
            received ? "bg-green-600 hover:bg-green-600" : "bg-amber-500 hover:bg-amber-500"
          }
        >
          {received ? "Received" : "Pending"}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm">
          ₹{amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
          {received &&
            ` · ${DEALER_PAYMENT_METHODS[receivedMethod as DealerPaymentMethod] ?? receivedMethod}`}
        </p>
        {locked ? null : received ? (
          <Button
            className="w-full"
            variant="outline"
            disabled={isPending}
            onClick={() => {
              if (confirm("Mark this payment as pending? It will be removed from revenue.")) {
                save(false);
              }
            }}
          >
            Mark as pending
          </Button>
        ) : (
          <>
            <PaymentMethodSelect value={method} onChange={setMethod} />
            <Button className="w-full" disabled={isPending} onClick={() => save(true)}>
              Mark as received
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
