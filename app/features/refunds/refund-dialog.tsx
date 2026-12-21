import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import {
  getRefundBankDetails,
  REFUND_REASON_LABEL,
  REFUND_STATUS_LABEL,
  updateRefund,
  type AdminRefund,
  type RefundStatus,
} from "~/api/refunds";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Textarea } from "~/components/ui/textarea";

export function formatInr(value: number) {
  return `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export const REFUND_STATUS_CLASS: Record<RefundStatus, string> = {
  initiated: "bg-blue-600 hover:bg-blue-600",
  processing: "bg-amber-500 hover:bg-amber-500",
  completed: "bg-green-600 hover:bg-green-600",
};

function Detail({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="flex justify-between gap-4 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium break-all">{value || "-"}</span>
    </div>
  );
}

/** Admin pays the customer outside the app, then records it here. */
export function RefundDialog({
  refund,
  open,
  onOpenChange,
}: {
  refund: AdminRefund;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<RefundStatus>(refund.status);
  const [amount, setAmount] = useState(String(refund.refund_amount));
  const [reference, setReference] = useState(refund.reference ?? "");
  const [note, setNote] = useState(refund.admin_note ?? "");

  const { data: bank } = useQuery({
    queryKey: ["refund-bank", refund.customer_id],
    queryFn: () => getRefundBankDetails(refund.customer_id),
    enabled: open,
  });

  const { mutate: save, isPending } = useMutation({
    mutationFn: () =>
      updateRefund(refund, {
        status,
        refund_amount: Number(amount),
        reference,
        admin_note: note,
      }),
    onSuccess: () => {
      toast.success("Refund updated.");
      queryClient.invalidateQueries({ queryKey: ["refunds"] });
      queryClient.invalidateQueries({ queryKey: ["refund", refund.booking_id] });
      queryClient.invalidateQueries({ queryKey: ["booking", refund.booking_id] });
      onOpenChange(false);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Refund #{refund.booking_id.slice(-8).toUpperCase()}</DialogTitle>
          <DialogDescription>
            Send the money from the company account, then record it here. The
            customer sees each status in the app.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 rounded-md border p-3">
          <Detail label="Customer" value={refund.customer_name} />
          <Detail label="Phone" value={refund.customer_phone} />
          <Detail label="Reason" value={REFUND_REASON_LABEL[refund.reason]} />
          <Detail
            label={refund.reason === "deposit_refund" ? "Deposit paid" : "Paid"}
            value={formatInr(refund.amount_paid)}
          />
          {refund.cancellation_charge > 0 && (
            <Detail
              label={refund.reason === "deposit_refund" ? "Trip charges" : "Cancellation charge"}
              value={formatInr(refund.cancellation_charge)}
            />
          )}
          {refund.reason === "deposit_refund" && refund.status === "initiated" && (
            <p className="text-sm text-amber-700">
              Check the booking&apos;s Settlement for trip charges before paying.
            </p>
          )}
        </div>

        <div className="space-y-2 rounded-md border p-3">
          <p className="text-sm font-semibold">Customer bank account</p>
          {bank?.bank_account_number ? (
            <>
              <Detail label="Account holder" value={bank.bank_account_holder} />
              <Detail label="Account number" value={bank.bank_account_number} />
              <Detail label="IFSC" value={bank.ifsc_code} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              No bank account saved. Contact the customer for UPI or bank details.
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Status</Label>
            <Select value={status} onValueChange={(value) => setStatus(value as RefundStatus)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(REFUND_STATUS_LABEL) as RefundStatus[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {REFUND_STATUS_LABEL[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="refund-amount">Refund amount (₹)</Label>
            <Input
              id="refund-amount"
              type="number"
              min={0}
              max={refund.amount_paid}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="refund-reference">Transaction reference (UTR / UPI ref)</Label>
          <Input
            id="refund-reference"
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            placeholder="Required to mark completed"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="refund-note">Internal note</Label>
          <Textarea
            id="refund-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Only visible to admins"
          />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={isPending} onClick={() => save()}>
            {isPending ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
