import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import {
  ALLOWED_MINIMUM_BOOKING_HOURS,
  type BookingSettings as Settings,
  getBookingSettings,
  type MinimumBookingHours,
  updateBookingSettings,
} from "~/api/booking-settings";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Switch } from "~/components/ui/switch";

const QUERY_KEY = ["booking-settings"];

export default function BookingSettings() {
  const { data, isLoading, error } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: getBookingSettings,
  });
  // Kept here: the form remounts after a save.
  const [justSaved, setJustSaved] = useState(false);

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold">Booking Settings</h1>
        <p className="text-sm text-muted-foreground">
          Rules that apply to every new booking in the customer app.
        </p>
      </div>
      {error && (
        <p className="text-sm text-destructive">
          Unable to load booking settings.
        </p>
      )}
      {isLoading && (
        <p className="text-sm text-muted-foreground">Loading settings...</p>
      )}
      {/* Remount when saved values change, so the form resets to them. */}
      {data && (
        <SettingsForm
          key={JSON.stringify(data)}
          saved={data}
          justSaved={justSaved}
          onSaved={setJustSaved}
        />
      )}
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </div>
  );
}

function SettingsForm({
  saved,
  justSaved,
  onSaved,
}: {
  saved: Settings;
  justSaved: boolean;
  onSaved: (saved: boolean) => void;
}) {
  const client = useQueryClient();
  const [minimumHours, setMinimumHours] = useState(saved.minimumBookingHours);
  const [threshold, setThreshold] = useState(String(saved.platformFee.thresholdHours));
  const [shortFee, setShortFee] = useState(String(saved.platformFee.shortTripFee));
  const [longFee, setLongFee] = useState(String(saved.platformFee.longTripFee));
  const [depositEnabled, setDepositEnabled] = useState(saved.depositEnabled);
  const [rejectionLimit, setRejectionLimit] = useState(String(saved.rejectionBlock.threshold));
  const [rejectionWindow, setRejectionWindow] = useState(String(saved.rejectionBlock.windowDays));
  const [blockDays, setBlockDays] = useState(String(saved.rejectionBlock.blockDays));
  const mutation = useMutation({
    mutationFn: updateBookingSettings,
    onMutate: () => onSaved(false),
    onSuccess: async () => {
      onSaved(true);
      await client.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });

  const next = {
    minimumBookingHours: minimumHours,
    platformFee: {
      thresholdHours: Number(threshold),
      shortTripFee: Number(shortFee),
      longTripFee: Number(longFee),
    },
    rejectionBlock: {
      threshold: Number(rejectionLimit),
      windowDays: Number(rejectionWindow),
      blockDays: Number(blockDays),
    },
    depositEnabled,
  };
  const changed =
    next.minimumBookingHours !== saved.minimumBookingHours ||
    next.platformFee.thresholdHours !== saved.platformFee.thresholdHours ||
    next.platformFee.shortTripFee !== saved.platformFee.shortTripFee ||
    next.platformFee.longTripFee !== saved.platformFee.longTripFee ||
    next.rejectionBlock.threshold !== saved.rejectionBlock.threshold ||
    next.rejectionBlock.windowDays !== saved.rejectionBlock.windowDays ||
    next.rejectionBlock.blockDays !== saved.rejectionBlock.blockDays ||
    next.depositEnabled !== saved.depositEnabled;
  const hours = threshold || "?";

  return (
    <div className="rounded-lg border bg-card p-6 space-y-6">
      <Section
        title="Minimum booking duration"
      >
        <Select
          value={String(minimumHours)}
          onValueChange={(value) => setMinimumHours(Number(value) as MinimumBookingHours)}
        >
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Select duration" />
          </SelectTrigger>
          <SelectContent>
            {ALLOWED_MINIMUM_BOOKING_HOURS.map((option) => (
              <SelectItem key={option} value={String(option)}>
                {option} hours
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Section>

      <Section
        title="Platform fee"
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="fee-threshold">Short trip is under (hours)</Label>
            <Input
              id="fee-threshold"
              type="number"
              min={1}
              step={1}
              value={threshold}
              onChange={(event) => setThreshold(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="fee-short">Fee below {hours} hours (₹)</Label>
            <Input
              id="fee-short"
              type="number"
              min={0}
              value={shortFee}
              onChange={(event) => setShortFee(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="fee-long">Fee for {hours}+ hours (₹)</Label>
            <Input
              id="fee-long"
              type="number"
              min={0}
              value={longFee}
              onChange={(event) => setLongFee(event.target.value)}
            />
          </div>
        </div>
      </Section>

      <Section
        title="Block cars for frequent rejections"
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="reject-limit">Rejections</Label>
            <Input
              id="reject-limit"
              type="number"
              min={1}
              step={1}
              value={rejectionLimit}
              onChange={(event) => setRejectionLimit(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="reject-window">Within (days)</Label>
            <Input
              id="reject-window"
              type="number"
              min={1}
              step={1}
              value={rejectionWindow}
              onChange={(event) => setRejectionWindow(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="block-days">Block for (days)</Label>
            <Input
              id="block-days"
              type="number"
              min={1}
              step={1}
              value={blockDays}
              onChange={(event) => setBlockDays(event.target.value)}
            />
          </div>
        </div>
      </Section>

      <div className="flex items-center justify-between gap-6">
        <h2 className="font-semibold">Cash security deposit</h2>
        <Switch
          checked={depositEnabled}
          onCheckedChange={setDepositEnabled}
          aria-label="Offer cash security deposit"
        />
      </div>

      <div className="flex items-center gap-4">
        <Button
          disabled={mutation.isPending || !changed}
          onClick={() => mutation.mutate(next)}
        >
          {mutation.isPending ? "Saving..." : "Save settings"}
        </Button>
        {mutation.error && (
          <p className="text-sm text-destructive">{mutation.error.message}</p>
        )}
        {justSaved && !changed && !mutation.error && (
          <p className="text-sm text-green-600">Settings saved.</p>
        )}
      </div>
    </div>
  );
}
