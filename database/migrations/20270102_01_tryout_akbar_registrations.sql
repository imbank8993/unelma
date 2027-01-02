-- Pendaftaran acara Try Out Akbar. Hanya menambah satu tabel baru; tabel lama tidak diubah.
-- Aman dijalankan ulang. Wajib dijalankan sebelum laman /try-out-akbar dirilis.
--   psql "$DATABASE_URL_HOST" -f database/migrations/20270102_01_tryout_akbar_registrations.sql
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.cbt_tryout_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key text NOT NULL CHECK (length(event_key) BETWEEN 1 AND 80),
  -- Data pendaftar ikut terhapus bila akunnya dihapus.
  user_id uuid NOT NULL REFERENCES public.cbt_profiles(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL CHECK (length(full_name) BETWEEN 3 AND 100),
  school_name text NOT NULL CHECK (length(school_name) BETWEEN 3 AND 120),
  city text NOT NULL CHECK (length(city) BETWEEN 3 AND 100),
  province text NOT NULL,
  guardian_whatsapp text CHECK (guardian_whatsapp ~ '^08[0-9]{8,11}$'),
  guardian_consent_at timestamptz NOT NULL,
  marketing_opt_in boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cbt_tryout_registrations_event_user_unique UNIQUE (event_key, user_id)
);
CREATE INDEX IF NOT EXISTS cbt_tryout_registrations_event_created_idx
  ON public.cbt_tryout_registrations (event_key, created_at DESC);

COMMIT;
