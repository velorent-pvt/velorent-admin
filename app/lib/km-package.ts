export type KmPackage = "limited" | "unlimited";

const LIMITED_KM_PER_DAY = 300;

/**
 * Rental for a booking. Must match create_dealer_booking in the database,
 * which works out the price that is actually saved.
 */
export function getRentalPricing(hourlyPrice: number, hours: number, kmPackage: KmPackage) {
  const rental = hourlyPrice * hours;
  const premium = hours <= 24 ? 0.3 : 0.2;
  const unlimitedKmFee =
    kmPackage === "unlimited" ? Math.round(rental * premium * 100) / 100 : 0;
  return {
    rental,
    unlimitedKmFee,
    total: rental + unlimitedKmFee,
    includedKm: Math.floor((LIMITED_KM_PER_DAY / 24) * hours),
  };
}
