import { type ColumnDef } from "@tanstack/react-table";
import { AlertTriangle } from "lucide-react";
import { Link } from "react-router";

import type { AdminBooking, BookingStatus } from "~/api/bookings";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

function formatDateTime(value: string) {
  const date = new Date(value);
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function formatAmount(value: number) {
  return value.toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  });
}

const STATUS_CLASS: Record<BookingStatus, string> = {
  pending: "bg-amber-100 text-amber-800",
  confirmed: "bg-blue-100 text-blue-800",
  ongoing: "bg-emerald-100 text-emerald-800",
  completed: "bg-slate-100 text-slate-700",
  cancelled: "bg-red-100 text-red-700",
  rejected: "bg-red-100 text-red-700",
};

/** The trip should have ended, but the car hasn't been marked as returned. */
export function isReturnOverdue(booking: AdminBooking) {
  return booking.status === "ongoing" && Date.parse(booking.end_time) < Date.now();
}

function BookingInfo({ booking }: { booking: AdminBooking }) {
  return (
    <>
      <Link to={`/bookings/${booking.id}`} className="font-medium hover:underline">
        #{booking.booking_code}
      </Link>
      {booking.booking_source === "dealer" && (
        <div className="text-xs text-muted-foreground">
          Dealer ·{" "}
          <span className={cn(!booking.payment_received && "font-medium text-amber-700")}>
            {booking.payment_received ? "Paid" : "Unpaid"}
          </span>
        </div>
      )}
    </>
  );
}

function CarInfo({ booking }: { booking: AdminBooking }) {
  return (
    <>
      <div className="font-medium break-words">{booking.car_name}</div>
      <div className="text-xs text-muted-foreground">{booking.registration_number}</div>
    </>
  );
}

function PeopleInfo({ booking }: { booking: AdminBooking }) {
  return (
    <>
      <div className="font-medium break-words">{booking.customer_name}</div>
      <div className="text-xs break-words text-muted-foreground">Host: {booking.host_name}</div>
    </>
  );
}

function TripInfo({ booking }: { booking: AdminBooking }) {
  return (
    <>
      <div>{formatDateTime(booking.start_time)}</div>
      <div className="text-xs text-muted-foreground">to {formatDateTime(booking.end_time)}</div>
    </>
  );
}

function AmountInfo({ booking }: { booking: AdminBooking }) {
  return (
    <>
      <div className="font-semibold tabular-nums">{formatAmount(booking.total_amount)}</div>
      <div className="text-xs text-muted-foreground">{booking.total_hours} hrs</div>
    </>
  );
}

function StatusInfo({ booking }: { booking: AdminBooking }) {
  return (
    <>
      <Badge className={STATUS_CLASS[booking.status] ?? "bg-slate-100 text-slate-700"}>
        {booking.status.replace(/_/g, " ")}
      </Badge>
      {isReturnOverdue(booking) && (
        <div className="mt-1 flex items-center gap-1 text-xs font-medium text-amber-700">
          <AlertTriangle className="size-3.5 shrink-0" />
          Return overdue
        </div>
      )}
    </>
  );
}

function ViewButton({ booking }: { booking: AdminBooking }) {
  return (
    <Button asChild size="sm" variant="outline">
      <Link to={`/bookings/${booking.id}`}>View</Link>
    </Button>
  );
}

export function BookingCard({ booking }: { booking: AdminBooking }) {
  return (
    <div className="text-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <BookingInfo booking={booking} />
        </div>
        <div className="flex flex-col items-end">
          <StatusInfo booking={booking} />
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="min-w-0">
          <CarInfo booking={booking} />
        </div>
        <div className="min-w-0">
          <PeopleInfo booking={booking} />
        </div>
        <div>
          <TripInfo booking={booking} />
        </div>
        <div>
          <AmountInfo booking={booking} />
        </div>
      </div>
      <div className="mt-3 flex justify-end">
        <ViewButton booking={booking} />
      </div>
    </div>
  );
}

export const bookingColumns: ColumnDef<AdminBooking>[] = [
  {
    accessorKey: "booking_code",
    header: "Booking",
    cell: ({ row }) => <BookingInfo booking={row.original} />,
  },
  {
    accessorKey: "car_name",
    header: "Car",
    cell: ({ row }) => (
      <div className="max-w-48 whitespace-normal">
        <CarInfo booking={row.original} />
      </div>
    ),
  },
  {
    accessorKey: "customer_name",
    header: "Customer / Host",
    cell: ({ row }) => (
      <div className="max-w-48 whitespace-normal">
        <PeopleInfo booking={row.original} />
      </div>
    ),
  },
  {
    accessorKey: "start_time",
    header: "Trip",
    cell: ({ row }) => <TripInfo booking={row.original} />,
  },
  {
    accessorKey: "total_amount",
    header: "Amount",
    cell: ({ row }) => <AmountInfo booking={row.original} />,
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <StatusInfo booking={row.original} />,
  },
  {
    id: "actions",
    header: "",
    cell: ({ row }) => (
      <div className="text-right">
        <ViewButton booking={row.original} />
      </div>
    ),
  },
];
