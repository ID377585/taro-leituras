alter table public.nfc_readers
  add column if not exists sensor_ready boolean,
  add column if not exists sensor_reported_at timestamptz;
