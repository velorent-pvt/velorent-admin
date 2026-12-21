import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";

import {
  createDealerBooking,
  getAssignableCars,
  setDealerPayment,
  type DealerPaymentMethod,
} from "~/api/bookings";
import { getAllCustomers } from "~/api/customer";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { ComboBox } from "~/components/ui/combo-box";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { PaymentMethodSelect } from "~/features/bookings/dealer-payment-panel";
import { getRentalPricing, type KmPackage } from "~/lib/km-package";

function formatInr(value: number) {
  return `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function Row({ label, value, bold }: { label: string; value: ReactNode; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 text-sm ${bold ? "border-t pt-2 font-semibold" : ""}`}>
      <span className={bold ? "" : "text-muted-foreground"}>{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}

/** Books a car for a customer at a discounted hourly price, without app fees. */
export function DealerBookingForm() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [customerId, setCustomerId] = useState("");
  const [carId, setCarId] = useState("");
  const [price, setPrice] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [kmPackage, setKmPackage] = useState<KmPackage>("limited");
  const [paymentReceived, setPaymentReceived] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<DealerPaymentMethod>("cash");

  const customersQuery = useQuery({
    queryKey: ["customer", "dealer-booking"],
    queryFn: () => getAllCustomers(),
  });
  const carsQuery = useQuery({ queryKey: ["assignable-cars"], queryFn: getAssignableCars });

  const customerOptions = useMemo(
    () =>
      (customersQuery.data ?? []).map((customer) => ({
        value: customer.id,
        label: [customer.full_name || "Unnamed", customer.phone, customer.email]
          .filter(Boolean)
          .join(" · "),
      })),
    [customersQuery.data],
  );
  const carOptions = useMemo(
    () =>
      (carsQuery.data ?? []).map((car) => ({
        value: car.id,
        label: `${car.name} · ${car.registration_number} · ${formatInr(car.hourly_price)}/hr`,
      })),
    [carsQuery.data],
  );

  const customer = customersQuery.data?.find((item) => item.id === customerId);
  const car = carsQuery.data?.find((item) => item.id === carId);

  const hourlyPrice = Number(price);
  const isPriceValid = !!car && hourlyPrice > 0 && hourlyPrice <= car.hourly_price;
  const durationMs = start && end ? new Date(end).getTime() - new Date(start).getTime() : 0;
  const hours = Math.ceil(durationMs / 3_600_000);

  const summary =
    car && isPriceValid && hours > 0 ? getRentalPricing(hourlyPrice, hours, kmPackage) : null;
  const commission =
    car && summary ? Math.round(summary.total * car.commission_percentage) / 100 : 0;

  const { mutate: generate, isPending } = useMutation({
    mutationFn: async () => {
      const bookingId = await createDealerBooking({
        customerId,
        carId,
        hourlyPrice,
        startTime: new Date(start).toISOString(),
        endTime: new Date(end).toISOString(),
        kmPackage,
      });
      // The booking exists now, so a failure here must not look like the
      // booking failed. The payment can be marked again on its page.
      if (paymentReceived) {
        await setDealerPayment(bookingId, paymentMethod).catch((error: Error) =>
          toast.error(`Booking created, but the payment was not marked: ${error.message}`),
        );
      }
      return bookingId;
    },
    onSuccess: (bookingId) => {
      toast.success("Dealer booking created.");
      queryClient.invalidateQueries({ queryKey: ["admin_bookings"] });
      queryClient.invalidateQueries({ queryKey: ["bookings"] });
      navigate(`/bookings/${bookingId}`);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const loadError = customersQuery.error ?? carsQuery.error;

  return (
    <>
      <div>
        <h1 className="text-3xl font-bold">Dealer Booking</h1>
        <p className="text-sm text-muted-foreground">
          Book a car for a user at a discounted price. No platform fee, trip
          protection or deposit is added.
        </p>
      </div>

      {loadError && (
        <p className="text-sm text-red-600">Could not load users or cars: {loadError.message}</p>
      )}

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr] lg:items-start">
        <Card>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label>User</Label>
              <ComboBox
                options={customerOptions}
                value={customerId}
                onChange={setCustomerId}
                placeholder={customersQuery.isLoading ? "Loading users..." : "Select user"}
                searchPlaceholder="Search name, phone or email"
                className="w-full"
              />
              {customer && customer.verification_pending > 0 && (
                <p className="text-sm text-amber-700">
                  This user&apos;s Aadhaar or driving licence is not verified yet.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label>Car</Label>
              <ComboBox
                options={carOptions}
                value={carId}
                onChange={(value) => {
                  setCarId(value);
                  // Start from the car's own price; the admin lowers it.
                  const selected = carsQuery.data?.find((item) => item.id === value);
                  setPrice(selected ? String(selected.hourly_price) : "");
                }}
                placeholder={carsQuery.isLoading ? "Loading cars..." : "Select car"}
                searchPlaceholder="Search car or registration number"
                className="w-full"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Hourly price</Label>
                <p className="flex h-9 items-center text-sm font-semibold">
                  {car ? `${formatInr(car.hourly_price)}/hr` : "Select a car"}
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="dealer-price">Discounted price per hour (₹)</Label>
                <Input
                  id="dealer-price"
                  type="number"
                  min={0}
                  step="0.01"
                  max={car?.hourly_price}
                  disabled={!car}
                  value={price}
                  onChange={(event) => setPrice(event.target.value)}
                />
                {car && price !== "" && !isPriceValid && (
                  <p className="text-sm text-red-600">
                    Enter a price above ₹0, up to {formatInr(car.hourly_price)}.
                  </p>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="dealer-start">Start date and time</Label>
                <Input
                  id="dealer-start"
                  type="datetime-local"
                  value={start}
                  onChange={(event) => setStart(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="dealer-end">End date and time</Label>
                <Input
                  id="dealer-end"
                  type="datetime-local"
                  min={start || undefined}
                  value={end}
                  onChange={(event) => setEnd(event.target.value)}
                />
                {start && end && hours <= 0 && (
                  <p className="text-sm text-red-600">End must be after the start.</p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Kilometres</Label>
              <div className="grid grid-cols-2 gap-3">
                {(["limited", "unlimited"] as const).map((option) => (
                  <Button
                    key={option}
                    type="button"
                    variant={kmPackage === option ? "default" : "outline"}
                    aria-pressed={kmPackage === option}
                    className="capitalize"
                    onClick={() => setKmPackage(option)}
                  >
                    {option}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Payment</Label>
              <div className="grid grid-cols-2 gap-3">
                {[false, true].map((received) => (
                  <Button
                    key={String(received)}
                    type="button"
                    variant={paymentReceived === received ? "default" : "outline"}
                    aria-pressed={paymentReceived === received}
                    onClick={() => setPaymentReceived(received)}
                  >
                    {received ? "Received" : "Pending"}
                  </Button>
                ))}
              </div>
              {paymentReceived && (
                <PaymentMethodSelect value={paymentMethod} onChange={setPaymentMethod} />
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {summary && car ? (
              <>
                <Row
                  label={`Rental (${formatInr(hourlyPrice)} × ${hours} hrs)`}
                  value={formatInr(summary.rental)}
                />
                <Row
                  label="Kilometres"
                  value={
                    kmPackage === "unlimited"
                      ? `Unlimited (+${formatInr(summary.unlimitedKmFee)})`
                      : `${summary.includedKm} km included`
                  }
                />
                <Row label="User pays" value={formatInr(summary.total)} bold />
                <Row
                  label={`Host commission (${car.commission_percentage}%)`}
                  value={`-${formatInr(commission)}`}
                />
                <Row label="Host earns" value={formatInr(summary.total - commission)} bold />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Choose a car, price and dates to see the total.
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              Collect the payment from the user yourself. It is not charged in the app.
            </p>
            <Button
              className="w-full"
              disabled={!customerId || !summary || isPending}
              onClick={() => generate()}
            >
              {isPending ? "Generating..." : "Generate Booking"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
