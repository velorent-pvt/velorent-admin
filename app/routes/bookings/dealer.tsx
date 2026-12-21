import { DealerBookingForm } from "~/features/bookings/dealer-booking-form";

export default function DealerBookingPage() {
  return (
    <div className="max-w-5xl mx-auto flex flex-col gap-6 p-4 md:p-6 my-6">
      <DealerBookingForm />
    </div>
  );
}
