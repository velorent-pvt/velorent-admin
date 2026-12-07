import { supabase } from "~/lib/supabase";

const AGREEMENTS_BUCKET = "booking-agreements";

/**
 * Asks the backend to (re)generate a booking's lease agreement PDF.
 * `force` rebuilds one that is already ready, for example after data changes.
 */
export async function generateBookingAgreement(bookingId: string, force = false) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Your login session has expired. Log in again.");

  const res = await fetch(`${import.meta.env.VITE_API_URL}/pdf/booking-agreement`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "ngrok-skip-browser-warning": "true",
    },
    body: JSON.stringify({ booking_id: bookingId, force }),
  });

  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) {
    throw new Error(body?.message ?? "Agreement generation failed.");
  }
}

/** Opens the stored agreement PDF in a new tab through a short-lived link. */
export async function openBookingAgreement(path: string) {
  // Open the tab first, inside the click, so popup blockers allow it.
  const tab = window.open("", "_blank");
  const { data, error } = await supabase.storage
    .from(AGREEMENTS_BUCKET)
    .createSignedUrl(path, 60 * 10);
  if (error || !data?.signedUrl) {
    tab?.close();
    throw new Error(error?.message ?? "Could not open the agreement.");
  }
  if (tab) tab.location.href = data.signedUrl;
  else window.location.href = data.signedUrl;
}
