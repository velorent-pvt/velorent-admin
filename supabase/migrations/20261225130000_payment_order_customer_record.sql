-- A paid order could never become a booking when the customer had no row in
-- public.customers: payments.customer_id references customers, but the app
-- only creates that row on ID verification or when bank details are saved.
-- finalize_payment_order then failed and the order stayed "created".
--
-- Now: starting a payment always makes sure the customer row exists.

create or replace function public.ensure_payment_order_customer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.customers (id)
  values (new.customer_id)
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.ensure_payment_order_customer() from public, anon, authenticated;

drop trigger if exists trg_ensure_payment_order_customer on public.payment_orders;
create trigger trg_ensure_payment_order_customer
before insert on public.payment_orders
for each row
execute function public.ensure_payment_order_customer();

-- Orders already waiting for a payment check.
insert into public.customers (id)
select distinct customer_id
from public.payment_orders
where status = 'created'
on conflict (id) do nothing;
