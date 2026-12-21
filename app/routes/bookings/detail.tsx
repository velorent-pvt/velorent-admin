import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "react-router";
import {
  getBookingById,
  markHostPayoutPaidAdmin,
  updateDepositStatusAdmin,
  updateBookingStatus,
  changeBookingCarAdmin,
  getAssignableCars,
  type BookingStatus,
} from "~/api/bookings";
import { supabase } from "~/lib/supabase";
import { AgreementPanel } from "~/features/bookings/agreement-panel";
import { DealerPaymentPanel } from "~/features/bookings/dealer-payment-panel";
import { settleDepositRefund } from "~/api/refunds";
import { RefundPanel } from "~/features/refunds/refund-panel";
import { Loader } from "~/components/shared/Loader";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import {
  ArrowLeft,
  Ban,
  Calendar,
  Car,
  CheckCircle2,
  CheckCheck,
  Clock,
  CreditCard,
  ExternalLink,
  Download,
  Flag,
  Gauge,
  Hash,
  Mail,
  MapPin,
  MessageCircleWarning,
  Phone,
  Play,
  Plus,
  Shield,
  Truck,
  Undo2,
  User,
  Banknote,
  Bike,
  Ticket,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Input } from "~/components/ui/input";
import { DatePicker } from "~/components/ui/date-picker";

import { toast } from "sonner";

// ────────────────────────────────────────────────
// Types / constants
// ────────────────────────────────────────────────

const STATUS_OPTIONS: BookingStatus[] = [
  "pending",
  "confirmed",
  "ongoing",
  "completed",
  "cancelled",
  "rejected",
];

const CHECKUP_POSITIONS = ["front", "rear", "left", "right", "interior", "odometer"];
const INCLUDED_KM_PER_24_HOURS = 300;
const EXTRA_KM_RATE = 8;
const OVERSTAY_SURCHARGE = 30;

const STATUS_COLORS: Record<BookingStatus, string> = {
  pending: "bg-yellow-100 text-yellow-800 border-yellow-200",
  confirmed: "bg-blue-100 text-blue-800 border-blue-200",
  ongoing: "bg-indigo-100 text-indigo-800 border-indigo-200",
  completed: "bg-green-100 text-green-800 border-green-200",
  cancelled: "bg-gray-100 text-gray-700 border-gray-200",
  rejected: "bg-red-100 text-red-800 border-red-200",
};

const tabTriggerClass =
  "bg-transparent border-0 border-b-2 border-b-gray-200 " +
  "data-[state=active]:border-primary " +
  "data-[state=active]:bg-primary/10 " +
  "data-[state=active]:shadow-none " +
  "p-4 rounded-none";

type EventUi = {
  label: string;
  Icon: React.ElementType;
  colorClass: string;
  bgClass: string;
};

function getEventUi(eventType: string | null | undefined): EventUi {
  switch (String(eventType ?? "").toLowerCase()) {
    case "created":
      return {
        label: "Booking Created",
        Icon: Plus,
        colorClass: "text-emerald-600",
        bgClass: "bg-emerald-50",
      };
    case "handover_confirmed":
      return {
        label: "Handover Confirmed",
        Icon: Car,
        colorClass: "text-blue-600",
        bgClass: "bg-blue-50",
      };
    case "trip_started":
      return {
        label: "Trip Started",
        Icon: Play,
        colorClass: "text-emerald-600",
        bgClass: "bg-emerald-50",
      };
    case "trip_ended":
      return {
        label: "Trip Ended",
        Icon: Flag,
        colorClass: "text-blue-600",
        bgClass: "bg-blue-50",
      };
    case "returned":
      return {
        label: "Vehicle Returned",
        Icon: CheckCheck,
        colorClass: "text-emerald-600",
        bgClass: "bg-emerald-50",
      };
    case "cancelled_by_customer":
      return {
        label: "Cancelled by Customer",
        Icon: Ban,
        colorClass: "text-red-600",
        bgClass: "bg-red-50",
      };
    case "rejected_by_host":
      return {
        label: "Rejected by Host",
        Icon: Ban,
        colorClass: "text-red-600",
        bgClass: "bg-red-50",
      };
    default:
      return {
        label: String(eventType ?? "Activity")
          .replace(/_/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase()),
        Icon: Clock,
        colorClass: "text-slate-500",
        bgClass: "bg-slate-50",
      };
  }
}

// ────────────────────────────────────────────────
// Small helpers
// ────────────────────────────────────────────────

function fmt(dateStr: string) {
  return new Date(dateStr).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmtCurrency(amount: number) {
  return `₹${Number(amount).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function isSuccessfulPayment(status: unknown) {
  return ["successful", "success", "paid", "completed"].includes(
    String(status ?? "").toLowerCase(),
  );
}

function pickFirstString(
  source: Record<string, unknown>,
  keys: string[],
): string | undefined {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

function formatAddress(raw?: string): string {
  if (!raw) return "—";
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .join(", ");
}

function SummaryRow({
  icon: Icon,
  label,
  value,
  valueClass,
}: {
  icon: React.ElementType;
  label: string;
  value: React.ReactNode;
  valueClass?: string;
}) {
  return (
    <div className="flex items-center gap-3 py-3 border-b last:border-0">
      <div className="h-8 w-8 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
        <Icon className="h-4 w-4 text-primary" />
      </div>
      <span className="text-sm text-muted-foreground flex-1">{label}</span>
      <span className={`text-sm font-semibold text-right ${valueClass ?? ""}`}>
        {value}
      </span>
    </div>
  );
}

function ProofImage({ url, label }: { url?: string | null; label: string }) {
  if (!url) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs text-muted-foreground font-medium">{label}</p>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="group relative block"
      >
        <img
          src={url}
          alt={label}
          className="w-full h-40 object-cover rounded-xl border bg-muted"
        />
        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity rounded-xl flex items-center justify-center">
          <ExternalLink className="h-5 w-5 text-white" />
        </div>
      </a>
    </div>
  );
}

function Detail({ label, value }: { label: string; value?: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-3">
      <span className="text-muted-foreground text-sm">{label}</span>
      <span className="font-medium text-right text-sm">{value ?? "—"}</span>
    </div>
  );
}

// ────────────────────────────────────────────────
// Page
// ────────────────────────────────────────────────

export default function BookingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [selectedStatus, setSelectedStatus] = useState<BookingStatus | "">("");
  const [settlementTarget, setSettlementTarget] = useState<
    "host" | "customer" | ""
  >("");
  const [damageChargeInput, setDamageChargeInput] = useState("");

  const [replacementCarId, setReplacementCarId] = useState("");

  // Core booking
  const { data: booking, isLoading } = useQuery({
    queryKey: ["booking", id],
    queryFn: () => getBookingById(id!),
    enabled: !!id,
  });

  const { data: hostPayoutData } = useQuery({
    queryKey: ["host-payout", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("host_payouts")
        .select("status, payout_completed_at, payout_initiated_at")
        .eq("booking_id", id!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: bookingPayments = [], isLoading: paymentsLoading } = useQuery({
    queryKey: ["booking-payments", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("payments")
        .select("amount, status, payment_gateway, payment_method")
        .eq("booking_id", id!);
      if (error) throw error;
      return data ?? [];
    },
  });

  // Extensions the customer paid for in the app. Their payments are stored on
  // booking_extensions, not in payments, so count them as already paid.
  const { data: paidExtensions = [] } = useQuery({
    queryKey: ["booking-paid-extensions", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("booking_extensions" as any)
        .select("amount")
        .eq("booking_id", id!)
        .eq("status", "paid");
      if (error) throw error;
      return (data ?? []) as unknown as { amount: number | string }[];
    },
  });

  const { data: assignableCars = [] } = useQuery({
    queryKey: ["assignable-cars"],
    queryFn: getAssignableCars,
  });

  // Activity events
  const { data: bookingEventsData } = useQuery({
    queryKey: ["booking-events", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("booking_events")
        .select("id, event_type, created_at")
        .eq("booking_id", id!)
        .order("created_at", { ascending: true });
      if (error) {
        const msg = String(error.message ?? "").toLowerCase();
        if (msg.includes("booking_events")) return [];
        throw error;
      }
      return data ?? [];
    },
  });

  // Handover details
  const { data: handoverData } = useQuery({
    queryKey: ["booking-handover-details", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("booking_handover_details")
        .select(
          "id, start_odometer_km, odometer_proof_url, customer_photo_url, handover_proof_url, created_at",
        )
        .eq("booking_id", id!)
        .maybeSingle();
      if (error) {
        const msg = String(error.message ?? "").toLowerCase();
        if (msg.includes("booking_handover_details")) return null;
        throw error;
      }
      return data;
    },
  });

  // Return details
  const { data: checkupPhotos = [] } = useQuery({
    queryKey: ["booking-checkup-photos", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("booking_checkup_photos" as any)
        .select("position, photo_url, uploaded_by, status, reject_reason")
        .eq("booking_id", id!);
      if (error) throw error;
      return (data ?? []) as unknown as {
        position: string;
        photo_url: string;
        uploaded_by: "customer" | "host";
        status: "pending" | "accepted" | "rejected";
        reject_reason: string | null;
      }[];
    },
  });

  const { data: returnData } = useQuery({
    queryKey: ["booking-return-details", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("booking_return_details")
        .select(
          "id, end_odometer_km, odometer_proof_url, return_proof_url, created_at",
        )
        .eq("booking_id", id!)
        .maybeSingle();
      if (error) {
        const msg = String(error.message ?? "").toLowerCase();
        if (msg.includes("booking_return_details")) return null;
        throw error;
      }
      return data;
    },
  });

  // Disputes
  const { data: disputesData } = useQuery({
    queryKey: ["booking-disputes", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("disputes")
        .select("id, dispute_type, description, status, created_at")
        .eq("booking_id", id!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: couponUsageData } = useQuery({
    queryKey: ["booking-coupon", id, booking?.customer_id, booking?.created_at],
    enabled: !!booking?.customer_id && !!booking?.created_at,
    queryFn: async () => {
      const bookingTime = new Date(booking!.created_at!);
      const windowStart = new Date(
        bookingTime.getTime() - 10 * 60 * 1000,
      ).toISOString();
      const windowEnd = new Date(
        bookingTime.getTime() + 10 * 60 * 1000,
      ).toISOString();
      const { data, error } = await supabase
        .from("coupon_usages")
        .select(`coupon:coupons(code, discount_type, discount_value), used_at`)
        .eq("customer_id", booking!.customer_id)
        .gte("used_at", windowStart)
        .lte("used_at", windowEnd)
        .maybeSingle();
      if (error) return null;
      return data;
    },
  });

  const { mutate: changeStatus, status: mutationStatus } = useMutation({
    mutationFn: ({ status }: { status: BookingStatus }) =>
      updateBookingStatus(id!, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["booking", id] });
      queryClient.invalidateQueries({ queryKey: ["bookings"] });
      setSelectedStatus("");
    },
  });

  const invalidateBookingData = () => {
    queryClient.invalidateQueries({ queryKey: ["booking", id] });
    queryClient.invalidateQueries({ queryKey: ["bookings"] });
    queryClient.invalidateQueries({ queryKey: ["admin_bookings"] });
  };

  const { mutate: changeCar, status: carChangeStatus } = useMutation({
    mutationFn: () => {
      if (!replacementCarId) throw new Error("Choose a replacement car");
      return changeBookingCarAdmin(id!, replacementCarId);
    },
    onSuccess: () => {
      invalidateBookingData();
      setReplacementCarId("");
      toast.success("Booking car changed. Pricing was not changed.");
    },
    onError: (error: any) => {
      toast.error(
        error?.message ?? "Selected car is unavailable for this booking",
      );
    },
  });

  // Settlement mutation
  const { mutate: processSettlement, status: settlementStatus } = useMutation({
    mutationFn: async () => {
      if (!booking) throw new Error("Booking not found");

      if (settlementTarget === "host") {
        await markHostPayoutPaidAdmin({
          bookingId: booking.id,
          hostId: booking.host_id,
          grossBookingAmount: Number(booking.total_amount ?? 0),
          securityDepositAmount: Number(booking.deposit_amount ?? 0),
          commissionAmount: Number(booking.commission_amount ?? 0),
          basePayoutAmount: hostBaseShare,
          extraDistanceCharge: extraFare,
          extraDistanceHostShare: hostExtraShare,
          overstayCharge: lateReturnCharge,
          overstayHostShare: hostLateReturnShare,
          settlementAmount: hostSettlementAmount,
          notes: "Marked as paid manually by admin",
        });
        return { mode: "host_payout_paid" };
      }

      if (settlementTarget !== "customer") {
        throw new Error("Please choose a settlement target");
      }

      if (hasTwoWheelerCollateral) {
        await updateDepositStatusAdmin(booking.id, "refunded");
        return { mode: "collateral_returned" };
      }

      // Takes the charges off the deposit. The payout is then recorded in the
      // Deposit refund panel, which also updates the payment and deposit status.
      if (paidDeposit > 0) {
        await settleDepositRefund(booking.id, customerRefundAmount);
        return {
          mode: customerRefundAmount > 0 ? "refund_settled" : "deposit_forfeited",
        };
      }

      if (customerPayableAmount > 0) {
        await updateDepositStatusAdmin(booking.id, "forfeited");
        return { mode: "deposit_forfeited" };
      }

      throw new Error("No settlement action available for this booking");
    },
    onSuccess: (result: any) => {
      queryClient.invalidateQueries({ queryKey: ["booking", id] });
      queryClient.invalidateQueries({ queryKey: ["bookings"] });
      queryClient.invalidateQueries({ queryKey: ["admin_bookings"] });
      queryClient.invalidateQueries({ queryKey: ["admin_payments"] });
      queryClient.invalidateQueries({ queryKey: ["refund", id] });
      queryClient.invalidateQueries({ queryKey: ["refunds"] });
      setSettlementTarget("");
      if (result?.mode === "refund_settled") {
        toast.success(
          "Deposit refund amount set. Pay the customer, then record it in Deposit refund.",
        );
        return;
      }
      if (result?.mode === "collateral_returned") {
        toast.success("Collateral return marked successfully.");
        return;
      }
      if (result?.mode === "deposit_forfeited") {
        toast.success(
          "Deposit marked as forfeited. Collect remaining amount manually.",
        );
        return;
      }
      if (result?.mode === "host_payout_paid") {
        toast.success("Host payout marked as paid.");
        return;
      }
      toast.success("Settlement recorded successfully!");
    },
    onError: (err: any) => {
      toast.error(
        typeof err?.message === "string"
          ? err.message
          : "Failed to process settlement",
      );
    },
  });

  const hostPayoutStatusForEffect = String(
    hostPayoutData?.status ?? "",
  ).toLowerCase();
  const isHostPayoutPaidForEffect =
    hostPayoutStatusForEffect === "paid" ||
    hostPayoutStatusForEffect === "success" ||
    !!hostPayoutData?.payout_completed_at;
  const customerDepositStatusForEffect = String(
    booking?.deposit_status ?? "",
  ).toLowerCase();
  const isCustomerSettlementDoneForEffect =
    customerDepositStatusForEffect === "refunded" ||
    customerDepositStatusForEffect === "forfeited";

  useEffect(() => {
    if (isHostPayoutPaidForEffect && settlementTarget === "host") {
      setSettlementTarget("");
    }
    if (isCustomerSettlementDoneForEffect && settlementTarget === "customer") {
      setSettlementTarget("");
    }
  }, [
    isHostPayoutPaidForEffect,
    isCustomerSettlementDoneForEffect,
    settlementTarget,
  ]);

  if (isLoading) return <Loader />;
  if (!booking)
    return (
      <div className="flex items-center justify-center min-h-[60vh] text-muted-foreground">
        Booking not found.
      </div>
    );

  const car = booking.car as any;
  const customer = booking.customer as any;
  const host = car?.host as any;
  const brand = car?.car_brands?.name ?? "";
  const model = car?.car_models?.name ?? "";
  const images: any[] = car?.car_images ?? [];
  const primaryImage =
    images.find((i) => i.is_primary)?.image_url || images[0]?.image_url;
  const pickup = car?.car_pickup_addresses?.[0];
  const currentStatus = booking.status as BookingStatus;

  // Additional details added from types.ts
  const customerDetails = booking.customer_details || {};
  const hostDetails = booking.host_details || {};
  const customerPhone =
    customer?.phone ||
    pickFirstString(customerDetails, ["phone", "mobile", "contact_number"]) ||
    "No Phone";
  const customerEmail =
    customer?.email ||
    pickFirstString(customerDetails, ["email", "mail"]) ||
    "No Email";
  const hostPhone =
    host?.phone ||
    pickFirstString(hostDetails, ["phone", "mobile", "contact_number"]) ||
    "No Phone";
  const hostEmail =
    host?.email ||
    pickFirstString(hostDetails, ["email", "mail"]) ||
    "No Email";
  const aadhaarAddress = pickFirstString(customerDetails, [
    "aadhaar_address",
    "aadhar_address",
    "aadhaar_full_address",
    "aadhar_full_address",
    "aadhaar_current_address",
    "aadhar_current_address",
  ]);
  const dlAddress = pickFirstString(customerDetails, [
    "dl_address",
    "driving_license_address",
    "driving_licence_address",
    "dl_full_address",
    "license_address",
    "licence_address",
  ]);

  // Activity timeline — fallback to synthetic events if table is empty
  const rawEvents = Array.isArray(bookingEventsData) ? bookingEventsData : [];
  const fallbackEvents = [
    { id: "fb-created", event_type: "created", created_at: booking.created_at },
    ...(["ongoing", "completed"].includes(booking.status)
      ? [
          {
            id: "fb-handover",
            event_type: "handover_confirmed",
            created_at: booking.start_time,
          },
          {
            id: "fb-started",
            event_type: "trip_started",
            created_at: booking.start_time,
          },
        ]
      : []),
    ...(booking.status === "completed"
      ? [
          {
            id: "fb-ended",
            event_type: "trip_ended",
            created_at: booking.end_time,
          },
          {
            id: "fb-returned",
            event_type: "returned",
            created_at: booking.end_time,
          },
        ]
      : []),
    ...(booking.status === "cancelled"
      ? [
          {
            id: "fb-cancelled",
            event_type: "cancelled_by_customer",
            created_at: booking.updated_at,
          },
        ]
      : []),
    ...(booking.status === "rejected"
      ? [
          {
            id: "fb-rejected",
            event_type: "rejected_by_host",
            created_at: booking.updated_at,
          },
        ]
      : []),
  ];
  const bookingEvents = rawEvents.length > 0 ? rawEvents : fallbackEvents;

  const handoverDetails = (handoverData as any) ?? null;
  const returnDetails = (returnData as any) ?? null;
  const disputes: any[] = Array.isArray(disputesData) ? disputesData : [];

  const hasDistance =
    handoverDetails?.start_odometer_km != null &&
    returnDetails?.end_odometer_km != null;
  const distanceTravelled = hasDistance
    ? returnDetails.end_odometer_km - handoverDetails.start_odometer_km
    : null;
  // Unlimited-km bookings paid upfront, so they never owe extra distance.
  const isUnlimitedKm = booking.km_package === "unlimited";
  const includedKm =
    (Number(booking.total_hours ?? 0) / 24) * INCLUDED_KM_PER_24_HOURS;
  const extraDistanceKm = isUnlimitedKm
    ? 0
    : Math.max(0, Number(distanceTravelled ?? 0) - includedKm);
  const extraFare = extraDistanceKm * EXTRA_KM_RATE;
  const hostExtraShare = extraFare * 0.5;
  // Host revenue = rental (incl. unlimited-km charge) + delivery − coupon,
  // less commission. Trip Protection, the platform fee and the deposit are in
  // total_amount but are Velorent's / refundable, never the host's.
  const baseAmount = Number(booking.base_amount ?? 0);
  const unlimitedKmCharge = isUnlimitedKm
    ? Number(booking.km_package_fee ?? 0)
    : 0;
  const baseRentalOnly = baseAmount - unlimitedKmCharge;
  const deliveryAmount = Number(booking.delivery_amount ?? 0);
  const tripProtectionFee = Number(booking.trip_protection_fee ?? 0);
  const platformFee = Number(booking.platform_fee ?? 0);
  const commissionAmount = Number(booking.commission_amount ?? 0);
  // The coupon discount is not stored; it is whatever the total is short by.
  const couponDiscount = Math.max(
    0,
    Math.round(
      (baseAmount +
        deliveryAmount +
        Number(booking.deposit_amount ?? 0) +
        tripProtectionFee +
        platformFee -
        Number(booking.total_amount ?? 0)) *
        100,
    ) / 100,
  );
  const hostGrossAmount = Math.max(
    0,
    baseAmount + deliveryAmount - couponDiscount,
  );
  const hostBaseShare = hostGrossAmount - commissionAmount;
  const couponCode = (couponUsageData?.coupon as any)?.code as
    | string
    | undefined;

  const scheduledReturnTime = new Date(booking.end_time).getTime();
  const actualReturnTime = returnDetails?.created_at
    ? new Date(returnDetails.created_at).getTime()
    : scheduledReturnTime;
  const lateReturnHours =
    actualReturnTime > scheduledReturnTime
      ? Math.ceil((actualReturnTime - scheduledReturnTime) / (1000 * 60 * 60))
      : 0;
  const vehiclePricePerHour =
    Number(booking.total_hours ?? 0) > 0
      ? Math.round(
          Number(booking.base_amount ?? 0) / Number(booking.total_hours),
        )
      : 0;
  const overstayRatePerHour = vehiclePricePerHour + OVERSTAY_SURCHARGE;
  const lateReturnCharge = lateReturnHours * overstayRatePerHour;
  const hostLateReturnShare = lateReturnCharge * 0.5;
  const hostSettlementAmount = Math.max(
    0,
    hostBaseShare + hostExtraShare + hostLateReturnShare,
  );
  const damageCharge = Math.max(0, Number(damageChargeInput || 0));
  const dealerPayment = (bookingPayments as any[]).find((payment) =>
    ["successful", "refunded"].includes(payment.status),
  );
  const checkoutAmountPaid = bookingPayments
    .filter((payment: any) => isSuccessfulPayment(payment.status))
    .reduce(
      (total: number, payment: any) => total + Number(payment.amount ?? 0),
      0,
    );
  const paidExtensionsAmount = paidExtensions.reduce(
    (total, extension) => total + Number(extension.amount ?? 0),
    0,
  );
  const amountAlreadyPaid = checkoutAmountPaid + paidExtensionsAmount;
  // An admin extension increases booking.total_amount but takes no payment;
  // in-app extensions are paid (paidExtensionsAmount). Only charge the unpaid
  // difference when an initial successful payment is recorded.
  const extensionCharge =
    checkoutAmountPaid > 0
      ? Math.max(0, Number(booking.total_amount ?? 0) - amountAlreadyPaid)
      : 0;
  const customerExtraCharges =
    extensionCharge + extraFare + lateReturnCharge + damageCharge;
  const paidDeposit =
    booking.deposit_status === "paid" ? Number(booking.deposit_amount ?? 0) : 0;
  const customerRefundAmount = Math.max(0, paidDeposit - customerExtraCharges);
  const customerPayableAmount = Math.max(0, customerExtraCharges - paidDeposit);

  const collateralType = (
    pickFirstString(customerDetails, [
      "collateral_type",
      "security_collateral_type",
      "collateral_vehicle_type",
      "security_type",
    ]) ?? ""
  ).toLowerCase();
  const hasTwoWheelerCollateral =
    collateralType.includes("two") ||
    collateralType.includes("2") ||
    collateralType.includes("bike") ||
    collateralType.includes("scooter") ||
    collateralType.includes("motorcycle") ||
    customerDetails?.two_wheeler_collateral === true ||
    (Number(booking.deposit_amount ?? 0) <= 0 &&
      String(booking.deposit_status ?? "").toLowerCase() === "pending");
  const securityDepositDisplay = hasTwoWheelerCollateral ? (
    <span
      className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-blue-700"
      title="Two-wheeler collateral"
    >
      <Bike className="h-4 w-4" />
    </span>
  ) : (
    `${fmtCurrency(booking.deposit_amount)} (${booking.deposit_status})`
  );

  const hostPayoutStatus = String(hostPayoutData?.status ?? "").toLowerCase();
  const isHostPayoutPaid =
    hostPayoutStatus === "paid" ||
    hostPayoutStatus === "success" ||
    !!hostPayoutData?.payout_completed_at;
  const customerDepositStatus = String(
    booking.deposit_status ?? "",
  ).toLowerCase();
  const isCustomerSettlementDone =
    customerDepositStatus === "refunded" ||
    customerDepositStatus === "forfeited";
  const hasSettlementOptions = !isHostPayoutPaid || !isCustomerSettlementDone;

  const settlementButtonLabel =
    settlementTarget === "host"
      ? "Mark as Paid Manually"
      : settlementTarget === "customer" && hasTwoWheelerCollateral
        ? "Mark Collateral Returned"
        : settlementTarget === "customer" && customerRefundAmount > 0
          ? "Set Deposit Refund Amount"
          : settlementTarget === "customer" && customerPayableAmount > 0
            ? "Collect Payment"
            : settlementTarget === "customer" && paidDeposit > 0
              ? "Close Deposit (Nothing to Refund)"
              : "No Action Required";
  const isSettlementDisabled =
    !settlementTarget ||
    settlementStatus === "pending" ||
    (settlementTarget === "host" && isHostPayoutPaid) ||
    (settlementTarget === "customer" && isCustomerSettlementDone) ||
    (settlementTarget === "customer" &&
      !hasTwoWheelerCollateral &&
      paidDeposit <= 0 &&
      customerPayableAmount <= 0);

  return (
    <div className="mx-auto my-10 flex w-full max-w-7xl flex-col gap-6 p-4 md:p-6">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_2fr] lg:items-end">
        <div className="flex flex-col gap-3">
          <Button
            variant="outline"
            size="sm"
            asChild
            className="mb-1 w-fit rounded-full px-4"
          >
            <Link to="/bookings">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back
            </Link>
          </Button>
          <h1 className="text-3xl font-bold tracking-tight">
            Booking #{id?.slice(-8).toUpperCase()}
            {booking.booking_source === "dealer" && (
              <Badge variant="outline" className="ml-3 align-middle">
                Dealer
              </Badge>
            )}
          </h1>
          <p className="text-sm text-muted-foreground">
            {brand} {model} - {car?.registration_number}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[2fr_1fr]">
        <div className="order-2 flex h-fit flex-col gap-6 lg:order-2">
          {booking.booking_source === "dealer" && !paymentsLoading && (
            <DealerPaymentPanel
              bookingId={booking.id}
              amount={Number(dealerPayment?.amount ?? booking.total_amount ?? 0)}
              receivedMethod={dealerPayment ? (dealerPayment.payment_method ?? "") : null}
              locked={["cancelled", "rejected"].includes(currentStatus)}
            />
          )}
          {currentStatus !== "completed" && (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg font-semibold tracking-tight">
                  Status Update
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm text-muted-foreground">
                    Current Status
                  </span>
                  <Badge
                    className={`capitalize text-xs font-semibold ${STATUS_COLORS[currentStatus]}`}
                    variant="outline"
                  >
                    {currentStatus}
                  </Badge>
                </div>
                <Select
                  value={selectedStatus}
                  onValueChange={(v) => setSelectedStatus(v as BookingStatus)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Choose new status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {STATUS_OPTIONS.filter((s) => s !== currentStatus).map(
                        (s) => (
                          <SelectItem key={s} value={s} className="capitalize">
                            {s}
                          </SelectItem>
                        ),
                      )}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <Button
                  className="w-full mt-2"
                  disabled={!selectedStatus || mutationStatus === "pending"}
                  onClick={() =>
                    selectedStatus &&
                    changeStatus({ status: selectedStatus as BookingStatus })
                  }
                >
                  {mutationStatus === "pending" ? "Saving..." : "Update Status"}
                </Button>
              </CardContent>
            </Card>
          )}

          {currentStatus === "completed" && (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg font-semibold tracking-tight">
                  Settlement
                </CardTitle>
                <CardDescription>Settle payments manually</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {hasSettlementOptions ? (
                  <Select
                    value={settlementTarget}
                    onValueChange={(v) => setSettlementTarget(v as any)}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Pay To..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {!isHostPayoutPaid && (
                          <SelectItem value="host">Host</SelectItem>
                        )}
                        {!isCustomerSettlementDone && (
                          <SelectItem value="customer">Customer</SelectItem>
                        )}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                ) : (
                  <p className="text-xs text-muted-foreground border rounded-md px-3 py-2">
                    No settlement actions remaining for this booking.
                  </p>
                )}

                {isHostPayoutPaid && (
                  <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">
                    Host payout is already marked as paid.
                  </p>
                )}
                {isCustomerSettlementDone && (
                  <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">
                    Customer settlement is already completed (
                    {customerDepositStatus}).
                  </p>
                )}

                {settlementTarget === "host" && (
                  <div className="border rounded-md p-3 text-sm space-y-1">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Base rental</span>
                      <span>{fmtCurrency(baseRentalOnly)}</span>
                    </div>
                    {unlimitedKmCharge > 0 && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">
                          Unlimited km charge
                        </span>
                        <span>{fmtCurrency(unlimitedKmCharge)}</span>
                      </div>
                    )}
                    {deliveryAmount > 0 && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">
                          Delivery charge
                        </span>
                        <span>{fmtCurrency(deliveryAmount)}</span>
                      </div>
                    )}
                    {couponDiscount > 0 && (
                      <div className="flex justify-between text-amber-700">
                        <span>
                          Coupon applied{couponCode ? ` (${couponCode})` : ""}
                        </span>
                        <span>-{fmtCurrency(couponDiscount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Commission ({booking.commission_percentage}%)
                      </span>
                      <span className="text-red-600">
                        -{fmtCurrency(commissionAmount)}
                      </span>
                    </div>
                    <div className="flex justify-between font-medium border-t pt-1">
                      <span className="text-muted-foreground">
                        Host base share
                      </span>
                      <span>{fmtCurrency(Math.max(0, hostBaseShare))}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Extra fare share (50%)
                      </span>
                      <span>{fmtCurrency(hostExtraShare)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Overstay share (50%) @{" "}
                        {fmtCurrency(overstayRatePerHour)}/hr
                      </span>
                      <span>
                        {lateReturnHours > 0
                          ? `${fmtCurrency(hostLateReturnShare)} (${lateReturnHours} hr${lateReturnHours > 1 ? "s" : ""})`
                          : fmtCurrency(0)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Included distance
                      </span>
                      <span>{includedKm.toFixed(1)} km</span>
                    </div>
                    <div className="flex justify-between font-semibold pt-1 border-t mt-1">
                      <span>Host payout</span>
                      <span>{fmtCurrency(hostSettlementAmount)}</span>
                    </div>
                    {(tripProtectionFee > 0 || platformFee > 0) && (
                      <p className="text-xs text-muted-foreground pt-1">
                        Not paid to host:{" "}
                        {[
                          tripProtectionFee > 0 &&
                            `Trip Protection ${fmtCurrency(tripProtectionFee)}`,
                          platformFee > 0 &&
                            `Platform fee ${fmtCurrency(platformFee)}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}{" "}
                        (Velorent revenue).
                      </p>
                    )}
                  </div>
                )}

                {settlementTarget === "customer" && (
                  <div className="border rounded-md p-3 text-sm space-y-3">
                    <div>
                      <p className="text-xs text-muted-foreground mb-1">
                        Damage / misc charges
                      </p>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={damageChargeInput}
                        onChange={(e) => setDamageChargeInput(e.target.value)}
                        placeholder="0"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">
                          Unpaid extension charge
                        </span>
                        <span>{fmtCurrency(extensionCharge)}</span>
                      </div>
                      {paidExtensionsAmount > 0 && (
                        <div className="flex justify-between text-xs">
                          <span className="text-muted-foreground">
                            Extensions already paid in app
                          </span>
                          <span>{fmtCurrency(paidExtensionsAmount)}</span>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">
                          Extra distance @ {fmtCurrency(EXTRA_KM_RATE)}/km
                        </span>
                        <span>
                          {fmtCurrency(extraFare)}
                          {hasDistance
                            ? ` (${extraDistanceKm.toFixed(1)} km)`
                            : ""}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">
                          Overstay @ {fmtCurrency(overstayRatePerHour)}/hr
                        </span>
                        <span>
                          {lateReturnHours > 0
                            ? `${fmtCurrency(lateReturnCharge)} (${lateReturnHours} hr${lateReturnHours > 1 ? "s" : ""})`
                            : fmtCurrency(0)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">
                          Damage charges
                        </span>
                        <span>{fmtCurrency(damageCharge)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">
                          Total charges
                        </span>
                        <span>{fmtCurrency(customerExtraCharges)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">
                          Paid deposit to adjust
                        </span>
                        <span>{fmtCurrency(paidDeposit)}</span>
                      </div>
                      {hasTwoWheelerCollateral ? (
                        <p className="text-xs text-amber-600 pt-1 border-t mt-1">
                          Two-wheeler collateral detected. Settlement should be
                          resolved via collateral flow.
                        </p>
                      ) : (
                        <div className="flex justify-between font-semibold pt-1 border-t mt-1">
                          <span>
                            {customerRefundAmount > 0
                              ? "Refund to customer"
                              : "Collect from customer"}
                          </span>
                          <span>
                            {fmtCurrency(
                              customerRefundAmount > 0
                                ? customerRefundAmount
                                : customerPayableAmount,
                            )}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <Button
                  variant="default"
                  className="w-full mt-2"
                  disabled={isSettlementDisabled}
                  onClick={() => processSettlement()}
                >
                  {settlementStatus === "pending"
                    ? "Processing..."
                    : settlementButtonLabel}
                </Button>
              </CardContent>
            </Card>
          )}

          {!["cancelled", "rejected"].includes(currentStatus) && (
            <Card>
              <CardContent className="flex flex-col gap-6">
                <div className="flex flex-col gap-3">
                  <div>
                    <p className="text-sm font-medium">Change car</p>
                  </div>
                  <Select
                    value={replacementCarId}
                    onValueChange={setReplacementCarId}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Choose an active replacement car" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {assignableCars
                          .filter(
                            (candidate) => candidate.id !== booking.car_id,
                          )
                          .map((candidate) => (
                            <SelectItem key={candidate.id} value={candidate.id}>
                              {candidate.image_url && (
                                <img
                                  src={candidate.image_url}
                                  alt=""
                                  className="mr-2 inline-block h-8 w-12 rounded object-cover"
                                />
                              )}
                              {candidate.name} · {candidate.registration_number}
                            </SelectItem>
                          ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <Button
                    className="w-full"
                    disabled={
                      !replacementCarId || carChangeStatus === "pending"
                    }
                    onClick={() => changeCar()}
                  >
                    {carChangeStatus === "pending"
                      ? "Changing car..."
                      : "Change car"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {["confirmed", "ongoing", "completed"].includes(currentStatus) && (
            <AgreementPanel booking={booking} />
          )}
          {["cancelled", "rejected", "completed"].includes(currentStatus) && (
            <RefundPanel bookingId={booking.id} bookingStatus={currentStatus} />
          )}
        </div>

        {/* ── RIGHT MAIN ── */}
        <div className="order-1 space-y-5 lg:order-1">
          {/* Car Detail Preview */}
          <div className="flex items-center gap-4 border bg-card p-4">
            {primaryImage ? (
              <img
                src={primaryImage}
                alt={`${brand} ${model}`}
                className="h-20 w-28 object-cover rounded-xl border shrink-0"
              />
            ) : (
              <div className="h-20 w-28 rounded-xl bg-muted shrink-0 flex items-center justify-center text-muted-foreground text-xs">
                No image
              </div>
            )}
            <div className="flex flex-1 flex-col gap-1">
              <p className="text-lg font-bold leading-tight">
                {booking.total_hours}h /{" "}
                {booking.pickup_type === "self_pickup"
                  ? "Self Pickup"
                  : "Home Delivery"}
              </p>
              <p className="text-sm text-muted-foreground">
                {brand} {model}
              </p>
            </div>
            <div className="rounded-xl bg-primary/10 px-4 py-2 text-right">
              <p className="text-xs font-medium text-muted-foreground">Total</p>
              <p className="text-base font-bold text-primary">
                {fmtCurrency(booking.total_amount)}
              </p>
            </div>
          </div>

          <Tabs defaultValue="activity" className="w-full">
            <div>
              <TabsList className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 bg-transparent w-full">
                <TabsTrigger value="activity" className={tabTriggerClass}>
                  Activity
                </TabsTrigger>
                <TabsTrigger value="trip" className={tabTriggerClass}>
                  Trip Details
                </TabsTrigger>
                <TabsTrigger value="customer" className={tabTriggerClass}>
                  Customer
                </TabsTrigger>
                <TabsTrigger value="host" className={tabTriggerClass}>
                  Host
                </TabsTrigger>
                <TabsTrigger value="handover" className={tabTriggerClass}>
                  Handover
                </TabsTrigger>
                <TabsTrigger value="return" className={tabTriggerClass}>
                  Return
                </TabsTrigger>
              </TabsList>
            </div>

            {/* TAB: Activity */}
            <TabsContent value="activity" className="mt-6">
              <div className="grid grid-cols-1 gap-6 border bg-card p-4 md:p-6">
                <div>
                  <h3 className="text-lg font-semibold mb-6 flex items-center gap-2">
                    <Clock className="w-5 h-5 text-primary" /> Timeline
                  </h3>
                  <ol className="relative ml-10 border-l border-muted">
                    {bookingEvents.map((event: any, index: number) => {
                      const ui = getEventUi(event?.event_type);
                      const Icon = ui.Icon;
                      const isLast = index === bookingEvents.length - 1;
                      return (
                        <li
                          key={event?.id ?? index}
                          className={`ml-6 ${isLast ? "pb-0" : "pb-8"}`}
                        >
                          <span
                            className={`absolute -left-4 flex h-8 w-8 items-center justify-center rounded-full ${ui.bgClass} border border-background`}
                          >
                            <Icon className={`h-4 w-4 ${ui.colorClass}`} />
                          </span>
                          <p className="text-sm font-semibold text-foreground leading-tight">
                            {ui.label}
                          </p>
                          <time className="text-xs text-muted-foreground mt-1 block">
                            {fmt(event?.created_at ?? booking.created_at)}
                          </time>
                        </li>
                      );
                    })}
                  </ol>
                </div>

                {disputes.length > 0 && (
                  <div className="pt-6 mt-2 border-t">
                    <h3 className="text-lg font-semibold mb-4 flex items-center gap-2 text-destructive">
                      <MessageCircleWarning className="w-5 h-5" /> Disputes
                    </h3>
                    <div className="flex flex-col gap-4">
                      {disputes.map((dispute: any) => {
                        const ds = String(dispute?.status ?? "").toLowerCase();
                        const badgeClass =
                          ds === "in_review"
                            ? "bg-yellow-100 text-yellow-800 border-yellow-200"
                            : ds === "resolved"
                              ? "bg-green-100 text-green-800 border-green-200"
                              : ds === "rejected"
                                ? "bg-red-100 text-red-800 border-red-200"
                                : ds === "open"
                                  ? "bg-blue-100 text-blue-800 border-blue-200"
                                  : "bg-gray-100 text-gray-700 border-gray-200";
                        return (
                          <div
                            key={dispute.id}
                            className="p-4 rounded-xl border bg-muted/30"
                          >
                            <div className="flex items-start justify-between gap-3 mb-2">
                              <p className="text-sm font-semibold capitalize">
                                {String(dispute.dispute_type ?? "Dispute")
                                  .replace(/_/g, " ")
                                  .replace(/\b\w/g, (c: string) =>
                                    c.toUpperCase(),
                                  )}
                              </p>
                              <Badge
                                className={`capitalize border text-xs shrink-0 ${badgeClass}`}
                                variant="outline"
                              >
                                {String(dispute.status ?? "—").replace(
                                  /_/g,
                                  " ",
                                )}
                              </Badge>
                            </div>
                            {dispute.description && (
                              <p className="text-sm text-muted-foreground">
                                {dispute.description}
                              </p>
                            )}
                            <p className="text-xs text-muted-foreground mt-2">
                              {fmt(dispute.created_at)}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </TabsContent>

            {/* TAB: Trip Details */}
            <TabsContent value="trip" className="mt-6">
              <div className="flex flex-col gap-6 border bg-card p-4 md:p-6">
                <div>
                  <h3 className="text-base font-semibold mb-4 flex items-center gap-2 border-b pb-2">
                    <Flag className="w-4 h-4 text-primary" /> Logistics
                  </h3>
                  <div className="divide-y divide-muted">
                    <Detail
                      label="Pick-up Time"
                      value={fmt(booking.start_time)}
                    />
                    <Detail
                      label="Drop-off Time"
                      value={fmt(booking.end_time)}
                    />
                    <Detail
                      label="Total Duration"
                      value={`${booking.total_hours} hours`}
                    />
                    <Detail
                      label="Pickup Type"
                      value={
                        booking.pickup_type === "home_delivery"
                          ? "Home Delivery"
                          : "Self Pickup"
                      }
                    />
                    <Detail
                      label="Handover OTP"
                      value={booking.handover_otp || "—"}
                    />
                    <Detail
                      label="Return OTP"
                      value={booking.return_otp || "—"}
                    />
                    {booking.delivery_address && (
                      <Detail
                        label="Delivery Address"
                        value={booking.delivery_address}
                      />
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="text-base font-semibold mb-4 flex items-center gap-2 border-b pb-2">
                    <CreditCard className="w-4 h-4 text-primary" /> Finance
                    Breakdown
                  </h3>
                  <div className="divide-y divide-muted">
                    <Detail
                      label="Base Rental"
                      value={fmtCurrency(baseRentalOnly)}
                    />
                    <Detail
                      label="KM Package"
                      value={
                        isUnlimitedKm
                          ? `Unlimited (+${fmtCurrency(unlimitedKmCharge)})`
                          : "Limited"
                      }
                    />
                    <Detail
                      label="Delivery Charge"
                      value={fmtCurrency(booking.delivery_amount)}
                    />
                    {couponDiscount > 0 && (
                      <Detail
                        label={`Coupon Discount${couponCode ? ` (${couponCode})` : ""}`}
                        value={`-${fmtCurrency(couponDiscount)}`}
                      />
                    )}
                    {Number(booking.trip_protection_fee ?? 0) > 0 && (
                      <Detail
                        label={`Trip Protection${booking.trip_protection_plan ? ` (${booking.trip_protection_plan})` : ""}`}
                        value={`${fmtCurrency(booking.trip_protection_fee)} · Velorent`}
                      />
                    )}
                    {Number(booking.platform_fee ?? 0) > 0 && (
                      <Detail
                        label="Platform Fee"
                        value={`${fmtCurrency(booking.platform_fee)} · Velorent`}
                      />
                    )}
                    <Detail
                      label="Security Deposit"
                      value={securityDepositDisplay}
                    />
                    <Detail
                      label="Commission"
                      value={`${fmtCurrency(booking.commission_amount)} (${booking.commission_percentage}%)`}
                    />
                    <Detail
                      label="Host Earnings (before extras)"
                      value={fmtCurrency(Math.max(0, hostBaseShare))}
                    />
                    <Detail
                      label="Total Amount"
                      value={
                        <span className="font-bold text-lg text-primary">
                          {fmtCurrency(booking.total_amount)}
                        </span>
                      }
                    />
                  </div>
                </div>

                {couponUsageData?.coupon && (
                  <div>
                    <h3 className="text-base font-semibold mb-4 flex items-center gap-2 border-b pb-2">
                      <Ticket className="w-4 h-4 text-primary" />
                      Coupon Applied
                    </h3>
                    <div className="flex items-center gap-3 px-4 py-3">
                      <span className="text-green-700 text-sm font-bold">
                        {(couponUsageData.coupon as any).code}
                      </span>
                      <span className="text-sm text-muted-foreground ml-auto">
                        {(couponUsageData.coupon as any).discount_type ===
                        "percentage"
                          ? `${(couponUsageData.coupon as any).discount_value}% off`
                          : `₹${(couponUsageData.coupon as any).discount_value} flat off`}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </TabsContent>

            {/* TAB: Customer */}
            <TabsContent value="customer" className="mt-6">
              <div className="flex flex-col gap-6 border bg-card p-4 md:p-6">
                <div className="flex items-center gap-4 border-b pb-6">
                  <Avatar className="h-16 w-16">
                    <AvatarImage
                      src={customer?.avatar_url ?? undefined}
                      alt={customer?.full_name}
                    />
                    <AvatarFallback className="text-lg">
                      {customer?.full_name?.[0]?.toUpperCase() ?? "?"}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <h3 className="text-xl font-bold">
                      {customer?.full_name ?? "Unknown Customer"}
                    </h3>
                    <p className="text-sm text-muted-foreground flex items-center gap-2 mt-1">
                      <Phone className="h-3 w-3" /> {customerPhone}
                    </p>
                    <p className="text-sm text-muted-foreground flex items-center gap-2">
                      <Mail className="h-3 w-3" /> {customerEmail}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 divide-y md:divide-y-0 divide-muted">
                  <div className="divide-y divide-muted">
                    <Detail
                      label="Aadhaar Name"
                      value={customerDetails.aadhaar_name}
                    />
                    <Detail
                      label="Aadhaar Number"
                      value={customerDetails.aadhaar_number}
                    />
                    <div className="py-3">
                      <p className="text-sm text-muted-foreground mb-1">
                        Aadhaar Address
                      </p>
                      <p className="text-sm font-medium whitespace-normal wrap-break-word leading-relaxed">
                        {formatAddress(aadhaarAddress)}
                      </p>
                    </div>
                  </div>
                  <div className="divide-y divide-muted h-fit">
                    <Detail label="DL Name" value={customerDetails.dl_name} />
                    <Detail
                      label="DL Number"
                      value={customerDetails.dl_number}
                    />
                    <div className="py-3">
                      <p className="text-sm text-muted-foreground mb-1">
                        DL Address
                      </p>
                      <p className="text-sm font-medium whitespace-normal wrap-break-word leading-relaxed">
                        {formatAddress(dlAddress)}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-6 mt-2 border-t">
                  <h3 className="text-base font-semibold mb-4 flex items-center gap-2">
                    <Banknote className="w-4 h-4 text-primary" /> Bank Details
                  </h3>
                  <div className="divide-y divide-muted">
                    <Detail
                      label="Account Holder"
                      value={customerDetails.bank_account_holder}
                    />
                    <Detail
                      label="Account Number"
                      value={customerDetails.bank_account_number}
                    />
                    <Detail
                      label="IFSC Code"
                      value={customerDetails.ifsc_code}
                    />
                  </div>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="host" className="mt-6">
              <div className="flex flex-col gap-6 border bg-card p-4 md:p-6">
                {!host ? (
                  <p className="text-muted-foreground text-center py-10">
                    Host information is unavailable.
                  </p>
                ) : (
                  <>
                    <div className="flex items-center gap-4 border-b pb-6">
                      <Avatar className="h-16 w-16">
                        <AvatarFallback className="text-lg bg-primary/10 text-primary">
                          {host.full_name?.[0]?.toUpperCase() ?? "H"}
                        </AvatarFallback>
                      </Avatar>
                      <div>
                        <h3 className="text-xl font-bold">{host.full_name}</h3>
                        <p className="text-sm text-muted-foreground flex items-center gap-2 mt-1">
                          <Phone className="h-3 w-3" /> {hostPhone}
                        </p>
                        <p className="text-sm text-muted-foreground flex items-center gap-2">
                          <Mail className="h-3 w-3" /> {hostEmail}
                        </p>
                      </div>
                    </div>

                    <div className="divide-y divide-muted">
                      <Detail
                        label="Account Holder"
                        value={hostDetails.bank_account_holder}
                      />
                      <Detail
                        label="Account Number"
                        value={hostDetails.bank_account_number}
                      />
                      <Detail label="IFSC Code" value={hostDetails.ifsc_code} />
                    </div>
                  </>
                )}
              </div>
            </TabsContent>

            <TabsContent value="handover" className="mt-6">
              <div className="min-h-[300px] border bg-card p-4 md:p-6">
                {checkupPhotos.length > 0 && (
                  <div className="mb-6 space-y-3">
                    <p className="text-sm font-semibold">Pickup photos</p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      {CHECKUP_POSITIONS.map((position) => {
                        const photo = checkupPhotos.find((item) => item.position === position);
                        return photo ? (
                          <ProofImage
                            key={position}
                            url={photo.photo_url}
                            label={`${position[0].toUpperCase()}${position.slice(1)} · ${photo.status}${photo.reject_reason ? ` (${photo.reject_reason})` : ""} · by ${photo.uploaded_by}`}
                          />
                        ) : null;
                      })}
                    </div>
                  </div>
                )}
                {!handoverDetails ? (
                  <div className="flex flex-col items-center justify-center h-full text-muted-foreground py-10 gap-2">
                    <Car className="w-12 h-12 opacity-20" />
                    <p>Handover details have not been uploaded yet.</p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-6">
                    <div className="divide-y divide-muted mb-2">
                      <Detail
                        label="Odometer Opening"
                        value={
                          <span className="font-bold text-lg">
                            {handoverDetails.start_odometer_km} km
                          </span>
                        }
                      />
                      <Detail
                        label="Handover Time"
                        value={fmt(
                          handoverDetails.created_at ?? booking.start_time,
                        )}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <ProofImage
                        url={handoverDetails.odometer_proof_url}
                        label="Odometer Initial"
                      />
                      <ProofImage
                        url={handoverDetails.customer_photo_url}
                        label="Customer with Car"
                      />
                      <ProofImage
                        url={handoverDetails.handover_proof_url}
                        label="Handover Photo"
                      />
                    </div>
                  </div>
                )}
              </div>
            </TabsContent>

            {/* TAB: Return */}
            <TabsContent value="return" className="mt-6">
              <div className="min-h-[300px] border bg-card p-4 md:p-6">
                {!returnDetails ? (
                  <div className="flex flex-col items-center justify-center h-full text-muted-foreground py-10 gap-2">
                    <Undo2 className="w-12 h-12 opacity-20" />
                    <p>Return details have not been uploaded yet.</p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-6">
                    <div className="divide-y divide-muted mb-2">
                      <Detail
                        label="Odometer Closing"
                        value={
                          <span className="font-bold text-lg">
                            {returnDetails.end_odometer_km} km
                          </span>
                        }
                      />
                      {distanceTravelled != null && (
                        <Detail
                          label="Distance Travelled"
                          value={
                            <strong className="text-primary">
                              {distanceTravelled} km
                            </strong>
                          }
                        />
                      )}
                      <Detail
                        label="Return Time"
                        value={fmt(
                          returnDetails.created_at ?? booking.end_time,
                        )}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <ProofImage
                        url={returnDetails.odometer_proof_url}
                        label="Odometer Final"
                      />
                      <ProofImage
                        url={returnDetails.return_proof_url}
                        label="Condition After Return"
                      />
                    </div>
                  </div>
                )}
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}
