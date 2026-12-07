import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileText, RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { generateBookingAgreement, openBookingAgreement } from "~/api/agreements";
import type { AdminBooking } from "~/api/bookings";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";

const STATUS_LABEL: Record<string, { label: string; className: string }> = {
  ready: { label: "Ready", className: "bg-green-600 hover:bg-green-600" },
  pending: { label: "Waiting", className: "bg-amber-500 hover:bg-amber-500" },
  generating: { label: "Generating", className: "bg-blue-600 hover:bg-blue-600" },
  failed: { label: "Failed", className: "bg-red-600 hover:bg-red-600" },
  none: { label: "Not generated", className: "bg-slate-500 hover:bg-slate-500" },
};

/** The booking's lease agreement: status, view, and generate / retry. */
export function AgreementPanel({ booking }: { booking: AdminBooking }) {
  const queryClient = useQueryClient();
  const [isOpening, setIsOpening] = useState(false);
  const status = booking.agreement_status ?? "none";
  const isReady = status === "ready" && !!booking.agreement_path;

  const { mutate: generate, isPending } = useMutation({
    mutationFn: () => generateBookingAgreement(booking.id, isReady),
    onSuccess: () => toast.success("Agreement generated."),
    onError: (error: Error) => toast.error(error.message),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["booking", booking.id] }),
  });

  const view = async () => {
    if (!booking.agreement_path) return;
    setIsOpening(true);
    try {
      await openBookingAgreement(booking.agreement_path);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open the agreement.");
    } finally {
      setIsOpening(false);
    }
  };

  const badge = STATUS_LABEL[status] ?? STATUS_LABEL.none;
  const generateLabel = isReady
    ? "Regenerate"
    : status === "failed"
      ? "Retry"
      : "Generate";

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Lease agreement</CardTitle>
        <Badge className={badge.className}>{isPending ? "Generating" : badge.label}</Badge>
      </CardHeader>
      <CardContent className="space-y-3">
        {booking.agreement_generated_at && (
          <p className="text-sm text-muted-foreground">
            Generated{" "}
            {new Date(booking.agreement_generated_at).toLocaleString("en-IN", {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </p>
        )}
        {status === "failed" && booking.agreement_error && (
          <p className="text-sm text-red-600 break-words">{booking.agreement_error}</p>
        )}
        <div className="flex gap-2">
          {isReady && (
            <Button className="flex-1" onClick={view} disabled={isOpening}>
              <FileText className="mr-2 h-4 w-4" />
              {isOpening ? "Opening..." : "View"}
            </Button>
          )}
          <Button
            className="flex-1"
            variant={isReady ? "outline" : "default"}
            disabled={isPending}
            onClick={() => {
              if (isReady && !confirm("Rebuild this agreement from the current booking data?")) return;
              generate();
            }}
          >
            <RefreshCw className={`mr-2 h-4 w-4 ${isPending ? "animate-spin" : ""}`} />
            {isPending ? "Generating..." : generateLabel}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
