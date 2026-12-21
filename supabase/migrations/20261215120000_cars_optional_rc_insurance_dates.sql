-- RC verification does not always return the RC expiry or insurance expiry
-- date. The host app previously sent "" for missing values, which Postgres
-- rejects for `date` columns ("invalid input syntax for type date"). Allow
-- these to be unknown (NULL) so listing a car is not blocked; admins can
-- check the dates against the uploaded RC during review.
alter table public.cars
  alter column rc_valid_till drop not null,
  alter column insurance_valid_till drop not null;
