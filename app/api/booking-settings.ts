import { supabase } from "~/lib/supabase";

export const ALLOWED_MINIMUM_BOOKING_HOURS = [6, 12, 24] as const;
export type MinimumBookingHours = (typeof ALLOWED_MINIMUM_BOOKING_HOURS)[number];

export type PlatformFeeSettings = {
  /** Trips shorter than this many hours pay the short-trip fee. */
  thresholdHours: number;
  shortTripFee: number;
  longTripFee: number;
};

export type RejectionBlockSettings = {
  /** Rejections of one car within windowDays that trigger a block. */
  threshold: number;
  windowDays: number;
  /** How long the car stays blocked. */
  blockDays: number;
};

export type BookingSettings = {
  minimumBookingHours: MinimumBookingHours;
  rejectionBlock: RejectionBlockSettings;
  platformFee: PlatformFeeSettings;
  /**
   * Off: customers can only give two-wheeler collateral. On: they may
   * instead pay the car's refundable cash deposit.
   */
  depositEnabled: boolean;
};

function toNumber(value: unknown, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export async function getBookingSettings(): Promise<BookingSettings> {
  const { data, error } = await supabase
    .from("booking_settings")
    .select("*")
    .eq("id", true)
    .maybeSingle();
  if (error) throw error;
  const row = (data ?? {}) as Record<string, unknown>;
  const minimum = Number(row.minimum_booking_hours);
  return {
    minimumBookingHours: minimum === 12 || minimum === 24 ? minimum : 6,
    platformFee: {
      thresholdHours: toNumber(row.platform_fee_threshold_hours, 12),
      shortTripFee: toNumber(row.platform_fee_short_trip, 499),
      longTripFee: toNumber(row.platform_fee_long_trip, 199),
    },
    depositEnabled: row.deposit_enabled === true,
    rejectionBlock: {
      threshold: toNumber(row.rejection_block_threshold, 3),
      windowDays: toNumber(row.rejection_block_window_days, 30),
      blockDays: toNumber(row.rejection_block_days, 7),
    },
  };
}

async function updateSettings(values: Record<string, unknown>) {
  const { data, error } = await supabase
    .from("booking_settings")
    .update({ ...values, updated_at: new Date().toISOString() } as never)
    .eq("id", true)
    .select("id");
  if (error) throw error;
  // Row-level security makes a blocked update look like a success with no
  // rows changed, so check that the row was actually written.
  if (!data || data.length === 0) {
    throw new Error(`Settings were not saved. ${await explainBlockedSave()}`);
  }
}

/** Works out why an update changed no rows, for the error message. */
async function explainBlockedSave() {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return "Your login session has expired. Log out and log in again.";
  }

  const { data: row } = await supabase
    .from("booking_settings")
    .select("id")
    .eq("id", true)
    .maybeSingle();
  if (!row) {
    return "The booking_settings row is missing or cannot be read by your account.";
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role_id")
    .eq("id", user.id)
    .maybeSingle();
  if (error || !profile) {
    return `Signed in as ${user.email}, but your profile cannot be read, so the database cannot confirm you are an admin. Check the row-level security on profiles.`;
  }
  if (profile.role_id !== 1) {
    return `Signed in as ${user.email} (role ${profile.role_id ?? "none"}). Only admin accounts (role 1) can change booking settings.`;
  }
  return `Signed in as ${user.email} (admin), but the database still blocked the update. Check the update policy on booking_settings.`;
}

export type BookingSettingsUpdate = {
  minimumBookingHours: MinimumBookingHours;
  rejectionBlock: RejectionBlockSettings;
  platformFee: PlatformFeeSettings;
  depositEnabled: boolean;
};

/** Saves every booking setting in one update. */
export async function updateBookingSettings(next: BookingSettingsUpdate) {
  if (!ALLOWED_MINIMUM_BOOKING_HOURS.includes(next.minimumBookingHours)) {
    throw new Error("Choose 6, 12, or 24 hours.");
  }
  const fee = next.platformFee;
  if (!Number.isInteger(fee.thresholdHours) || fee.thresholdHours <= 0) {
    throw new Error("Short trip hours must be a whole number above 0.");
  }
  if (!(fee.shortTripFee >= 0) || !(fee.longTripFee >= 0)) {
    throw new Error("Fees must be 0 or more.");
  }
  const block = next.rejectionBlock;
  if (
    [block.threshold, block.windowDays, block.blockDays].some(
      (value) => !Number.isInteger(value) || value <= 0,
    )
  ) {
    throw new Error("Rejection block numbers must be whole numbers above 0.");
  }
  await updateSettings({
    minimum_booking_hours: next.minimumBookingHours,
    rejection_block_threshold: block.threshold,
    rejection_block_window_days: block.windowDays,
    rejection_block_days: block.blockDays,
    platform_fee_threshold_hours: fee.thresholdHours,
    platform_fee_short_trip: fee.shortTripFee,
    platform_fee_long_trip: fee.longTripFee,
    deposit_enabled: next.depositEnabled,
  });
}
