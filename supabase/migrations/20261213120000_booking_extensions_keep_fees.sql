-- Booking extensions used to rebuild total_amount as base + delivery + deposit
-- and commission as base * %. That dropped the platform fee, trip protection
-- and coupon discount from the total, which made the host settlement
-- (total - deposit - trip protection - platform fee - commission) underpay
-- the host on extended bookings.
--
-- Extensions now only add the change in rental to total_amount and the
-- commission on that change to commission_amount. On unlimited-km bookings the
-- unlimited-km charge is scaled with the rental, since the extension is billed
-- at the same hourly rate (which already includes the unlimited premium).

create or replace function public.extend_booking_admin(
  p_booking_id uuid,
  p_end_time timestamptz
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings%rowtype;
  v_total_hours integer;
  v_hourly_rate numeric;
  v_base_amount numeric;
  v_delta numeric;
  v_km_package_fee numeric;
begin
  perform public.assert_admin_booking_access();

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if v_booking.status in ('completed', 'cancelled', 'rejected') then
    raise exception 'Only active bookings can be extended';
  end if;
  if p_end_time <= v_booking.start_time then
    raise exception 'New end time must be after the booking start time';
  end if;

  if exists (
    select 1 from public.bookings b
    where b.car_id = v_booking.car_id
      and b.id <> v_booking.id
      and b.status in ('pending', 'confirmed', 'ongoing')
      and b.start_time < p_end_time
      and greatest(b.end_time, now()) > v_booking.start_time
  ) then
    raise exception 'The car is unavailable for the requested extension period';
  end if;

  if exists (
    select 1 from public.car_availability a
    where a.car_id = v_booking.car_id
      and a.reason is distinct from ('booking:' || v_booking.id::text)
      and a.start_time < p_end_time and a.end_time > v_booking.start_time
  ) then
    raise exception 'The car has an unavailable period during the requested extension';
  end if;

  v_total_hours := ceiling(extract(epoch from (p_end_time - v_booking.start_time)) / 3600.0)::integer;
  v_hourly_rate := case when v_booking.total_hours > 0 then v_booking.base_amount / v_booking.total_hours else 0 end;
  v_base_amount := round(v_hourly_rate * v_total_hours, 2);
  v_delta := v_base_amount - v_booking.base_amount;
  v_km_package_fee := case
    when v_booking.km_package = 'unlimited' and v_booking.base_amount > 0
      then round(coalesce(v_booking.km_package_fee, 0) * v_base_amount / v_booking.base_amount, 2)
    else coalesce(v_booking.km_package_fee, 0)
  end;

  update public.bookings
  set end_time = p_end_time,
      total_hours = v_total_hours,
      base_amount = v_base_amount,
      km_package_fee = v_km_package_fee,
      commission_amount = round(coalesce(commission_amount, 0) + v_delta * commission_percentage / 100.0, 2),
      total_amount = round(coalesce(total_amount, 0) + v_delta, 2),
      updated_at = now()
  where id = v_booking.id
  returning * into v_booking;

  update public.car_availability
  set end_time = p_end_time, updated_at = now()
  where reason = ('booking:' || v_booking.id::text);

  return v_booking;
end;
$$;

create or replace function public.complete_customer_booking_extension(
  p_extension_id uuid,
  p_gateway_order_id text,
  p_gateway_payment_id text default null
)
returns public.bookings
language plpgsql security definer set search_path = public
as $$
declare
  v_extension public.booking_extensions%rowtype;
  v_booking public.bookings%rowtype;
  v_total_hours integer;
  v_base_amount numeric;
  v_km_package_fee numeric;
begin
  select * into v_extension from public.booking_extensions where id = p_extension_id for update;
  if not found then raise exception 'Extension quote not found'; end if;
  if auth.uid() is null or v_extension.customer_id <> auth.uid() then raise exception 'Not authorised'; end if;
  if v_extension.status = 'paid' then
    select * into v_booking from public.bookings where id = v_extension.booking_id;
    return v_booking;
  end if;
  if v_extension.status <> 'quoted' then raise exception 'This extension quote is no longer valid'; end if;
  select * into v_booking from public.bookings where id = v_extension.booking_id for update;
  if v_booking.status <> 'ongoing' or v_booking.end_time <> v_extension.original_end_time then
    raise exception 'The trip changed; request a new extension quote';
  end if;
  if trim(coalesce(p_gateway_order_id, '')) = '' then raise exception 'Payment reference is required'; end if;
  v_total_hours := ceiling(extract(epoch from (v_extension.requested_end_time - v_booking.start_time)) / 3600.0)::integer;
  v_base_amount := round(v_booking.base_amount + v_extension.amount, 2);
  v_km_package_fee := case
    when v_booking.km_package = 'unlimited' and v_booking.base_amount > 0
      then round(coalesce(v_booking.km_package_fee, 0) * v_base_amount / v_booking.base_amount, 2)
    else coalesce(v_booking.km_package_fee, 0)
  end;
  update public.bookings
  set end_time = v_extension.requested_end_time,
      total_hours = v_total_hours,
      base_amount = v_base_amount,
      km_package_fee = v_km_package_fee,
      commission_amount = round(coalesce(commission_amount, 0) + v_extension.amount * commission_percentage / 100.0, 2),
      total_amount = round(coalesce(total_amount, 0) + v_extension.amount, 2),
      updated_at = now()
  where id = v_booking.id returning * into v_booking;
  update public.car_availability set end_time = v_extension.requested_end_time, updated_at = now()
  where reason = ('booking:' || v_booking.id::text);
  update public.booking_extensions set status = 'paid', gateway_order_id = trim(p_gateway_order_id),
    gateway_payment_id = nullif(trim(coalesce(p_gateway_payment_id, '')), ''), paid_at = now(), updated_at = now()
  where id = v_extension.id;
  perform public.enqueue_push_notification(v_booking.customer_id, 'Trip extended', 'Your trip has been extended successfully.', '/bookings/' || v_booking.id::text, 'velorent://bookings/' || v_booking.id::text);
  perform public.enqueue_push_notification(v_booking.host_id, 'Trip extended', 'A customer extended booking #' || upper(right(v_booking.id::text, 8)) || '.', '/bookings/' || v_booking.id::text, 'velorent-host://bookings/' || v_booking.id::text);
  return v_booking;
end;
$$;

grant execute on function public.complete_customer_booking_extension(uuid, text, text) to authenticated;
