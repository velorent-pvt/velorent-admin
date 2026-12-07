alter table public.cars
  add column if not exists service_start_date date,
  add column if not exists service_end_date date;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'cars_service_period_valid'
      and conrelid = 'public.cars'::regclass
  ) then
    alter table public.cars
      add constraint cars_service_period_valid
      check (
        (service_start_date is null and service_end_date is null)
        or (
          service_start_date is not null
          and service_end_date is not null
          and service_end_date >= service_start_date
        )
      );
  end if;
end
$$;

create or replace function public.schedule_car_service_end_reminder()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deeplink text := 'velorent-host://car/' || new.id::text;
  v_reminder_at timestamptz;
begin
  if tg_op = 'UPDATE' then
    delete from public.push_notification_jobs
    where user_id = old.host_id
      and title = 'Vehicle service period ends today'
      and deeplink = v_deeplink
      and status = 'queued';
  end if;

  if new.is_active is false and new.service_end_date is not null then
    v_reminder_at :=
      (new.service_end_date + time '09:00') at time zone 'Asia/Kolkata';

    perform public.enqueue_push_notification(
      new.host_id,
      'Vehicle service period ends today',
      'The service period for ' || new.registration_number ||
        ' ends today. Check the vehicle and reactivate its listing when it is ready.',
      '/car/' || new.id::text,
      v_deeplink,
      null,
      greatest(now(), v_reminder_at)
    );
  end if;

  return new;
end;
$$;

drop trigger if exists car_service_end_reminder on public.cars;
create trigger car_service_end_reminder
after insert or update of is_active, service_start_date, service_end_date
on public.cars
for each row
execute function public.schedule_car_service_end_reminder();
