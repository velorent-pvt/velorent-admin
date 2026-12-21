-- Lets an admin mark a dealer booking's payment as received or pending.
--
-- Received = a 'manual' row in public.payments, so it counts in revenue and a
-- later cancellation creates a refund like any paid booking.
-- Pending  = no such row.
--
-- Run after 20261221120000_dealer_bookings.sql.

create or replace function public.set_dealer_payment(
  p_booking_id uuid,
  p_received boolean,
  p_method text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings%rowtype;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles where id = auth.uid() and role_id = 1
  ) then
    raise exception 'Only admins can change the payment status';
  end if;
  if p_received is null then
    raise exception 'Choose received or pending';
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Booking not found';
  end if;
  if v_booking.booking_source <> 'dealer' then
    raise exception 'Only dealer bookings can be marked manually';
  end if;
  -- The refund was decided from the payment status at cancellation.
  if v_booking.status in ('cancelled', 'rejected') then
    raise exception 'The payment can''t be changed after the booking is cancelled or rejected';
  end if;

  if not p_received then
    delete from public.payments
    where booking_id = p_booking_id
      and payment_gateway = 'manual'
      and status = 'successful'
      and refunded_amount = 0;
    return;
  end if;

  if p_method is null or p_method not in ('cash', 'upi', 'bank_transfer') then
    raise exception 'Choose how the payment was received';
  end if;
  if exists (
    select 1 from public.payments
    where booking_id = p_booking_id and status in ('successful', 'refunded')
  ) then
    return;
  end if;

  insert into public.payments (
    booking_id, customer_id, amount, currency, payment_gateway, payment_method,
    status, updated_at
  ) values (
    p_booking_id, v_booking.customer_id, v_booking.total_amount, 'INR', 'manual',
    p_method, 'successful', now()
  );
end;
$$;

revoke all on function public.set_dealer_payment(uuid, boolean, text) from public, anon;
grant execute on function public.set_dealer_payment(uuid, boolean, text) to authenticated;
