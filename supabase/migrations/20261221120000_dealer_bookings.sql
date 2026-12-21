-- Dealer bookings: an admin books a car for a customer at a discounted hourly
-- price. No platform fee, trip protection, delivery, coupon or deposit; the
-- host still pays the car's normal commission, on the discounted rental.
-- Money is collected outside the app, so no payment row is created.
--
-- Run after 20261220120000_cancellation_rpcs_and_deposit_refunds.sql.

alter table public.bookings
  add column if not exists booking_source text not null default 'app';

alter table public.bookings
  drop constraint if exists bookings_booking_source_check;
alter table public.bookings
  add constraint bookings_booking_source_check
  check (booking_source in ('app', 'dealer'));

-- Unlimited-km premium (30% up to 24 hours, 20% beyond) matches
-- lib/km-package.ts in the customer app and app/lib/km-package.ts here.
create or replace function public.create_dealer_booking(
  p_customer_id uuid,
  p_car_id uuid,
  p_hourly_price numeric,
  p_start_time timestamptz,
  p_end_time timestamptz,
  p_km_package text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_car public.cars%rowtype;
  v_hours integer;
  v_rental numeric(10, 2);
  v_km_fee numeric(10, 2) := 0;
  v_base numeric(10, 2);
  v_commission_pct numeric;
  v_booking_id uuid;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles where id = auth.uid() and role_id = 1
  ) then
    raise exception 'Only admins can create dealer bookings';
  end if;
  if p_km_package is null or p_km_package not in ('limited', 'unlimited') then
    raise exception 'Choose limited or unlimited km';
  end if;
  if p_start_time is null or p_end_time is null or p_end_time <= p_start_time then
    raise exception 'End time must be after the start time';
  end if;
  if p_end_time <= now() then
    raise exception 'End time must be in the future';
  end if;
  if not exists (select 1 from public.customers where id = p_customer_id) then
    raise exception 'This user has no customer record yet';
  end if;

  -- Same lock as finalize_payment_order, so an app payment and a dealer
  -- booking can't take the same car at once.
  perform pg_advisory_xact_lock(hashtext('payment_orders:car:' || p_car_id::text));

  select * into v_car from public.cars
  where id = p_car_id and coalesce(is_verified, false) and coalesce(is_active, false);
  if not found then
    raise exception 'Selected car is not active and verified';
  end if;
  if p_hourly_price is null or p_hourly_price <= 0 then
    raise exception 'Discounted price must be more than 0';
  end if;
  if p_hourly_price > v_car.hourly_price then
    raise exception 'Discounted price can''t be more than the car''s price of % per hour',
      v_car.hourly_price;
  end if;

  if exists (
    select 1 from public.bookings b
    where b.car_id = p_car_id
      and b.status in ('pending', 'confirmed', 'ongoing')
      and b.start_time < p_end_time
      and greatest(b.end_time, now()) > p_start_time
  ) or exists (
    select 1 from public.car_availability a
    where a.car_id = p_car_id
      and a.start_time < p_end_time
      and a.end_time > p_start_time
  ) then
    raise exception 'This car is not available for the selected dates';
  end if;

  v_hours := ceiling(extract(epoch from (p_end_time - p_start_time)) / 3600.0)::integer;
  v_rental := round(p_hourly_price * v_hours, 2);
  if p_km_package = 'unlimited' then
    v_km_fee := round(v_rental * case when v_hours <= 24 then 0.3 else 0.2 end, 2);
  end if;
  v_base := v_rental + v_km_fee;
  v_commission_pct := least(100, greatest(0, coalesce(v_car.commission_percentage, 0)));

  insert into public.bookings (
    car_id, customer_id, host_id, start_time, end_time, total_hours,
    base_amount, km_package, km_package_fee,
    commission_percentage, commission_amount, total_amount,
    pickup_type, status, booking_source
  ) values (
    p_car_id, p_customer_id, v_car.host_id, p_start_time, p_end_time, v_hours,
    v_base, p_km_package, v_km_fee,
    v_commission_pct, round(v_base * v_commission_pct / 100.0, 2), v_base,
    'self_pickup', 'confirmed', 'dealer'
  )
  returning id into v_booking_id;

  insert into public.car_availability (car_id, start_time, end_time, status, reason)
  values (p_car_id, p_start_time, p_end_time, 'blocked', 'booking:' || v_booking_id::text);

  return v_booking_id;
end;
$$;

revoke all on function public.create_dealer_booking(uuid, uuid, numeric, timestamptz, timestamptz, text)
  from public, anon;
grant execute on function public.create_dealer_booking(uuid, uuid, numeric, timestamptz, timestamptz, text)
  to authenticated;

-- Same as before, plus: a dealer booking has no in-app payment, so cancelling
-- it must not create a refund for money the app never received.
create or replace function public.record_cancellation_refund(
  p_booking public.bookings,
  p_reason text,
  p_cancelled_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_paid numeric(10, 2) := greatest(coalesce(p_booking.total_amount, 0), 0);
  v_charge numeric(10, 2) := 0;
begin
  if p_booking.booking_source = 'dealer' and not exists (
    select 1 from public.payments
    where booking_id = p_booking.id and status = 'successful'
  ) then
    return;
  end if;

  if p_reason = 'customer_cancelled'
     and p_cancelled_at > p_booking.start_time - interval '12 hours' then
    v_charge := least(500, v_paid);
  end if;

  if v_paid - v_charge <= 0 then
    return;
  end if;

  insert into public.booking_refunds (
    booking_id, customer_id, reason, amount_paid, cancellation_charge, refund_amount
  )
  values (
    p_booking.id, p_booking.customer_id, p_reason, v_paid, v_charge, v_paid - v_charge
  )
  on conflict (booking_id) do nothing;
end;
$$;

-- Same as before, plus: a dealer booking without an in-app payment reports no
-- cancellation charge.
create or replace function public.cancel_my_booking(p_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings%rowtype;
  v_refund public.booking_refunds%rowtype;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to cancel a booking';
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Booking not found';
  end if;
  if v_booking.customer_id is distinct from auth.uid() then
    raise exception 'You can only cancel your own bookings';
  end if;
  if v_booking.status not in ('pending', 'confirmed') then
    raise exception 'This booking cannot be cancelled at this stage';
  end if;

  update public.bookings
  set status = 'cancelled', updated_at = now()
  where id = p_booking_id
  returning * into v_booking;

  perform public.record_cancellation_refund(v_booking, 'customer_cancelled', now());

  select * into v_refund from public.booking_refunds where booking_id = p_booking_id;

  return jsonb_build_object(
    'refund_amount', coalesce(v_refund.refund_amount, 0),
    'cancellation_charge',
      case
        when v_refund.id is null and v_booking.booking_source = 'dealer' then 0
        else coalesce(v_refund.cancellation_charge, greatest(coalesce(v_booking.total_amount, 0), 0))
      end
  );
end;
$$;
