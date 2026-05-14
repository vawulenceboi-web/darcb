-- Darcbugs Unified Database Schema
-- Safe to run multiple times (idempotent).
-- Covers:
-- 1) Frontend Next.js DB-backed APIs
-- 2) FastAPI backend models

BEGIN;

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE OR REPLACE FUNCTION set_updated_at_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- Frontend Next.js local DB-backed tables
-- =====================================================

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS otp_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  purpose TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rental_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_type TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  duration_days INTEGER NOT NULL,
  daily_rate INTEGER,
  subtotal INTEGER,
  discount INTEGER,
  total_amount INTEGER,
  deposit_amount INTEGER,
  total_with_deposit INTEGER,
  location_address TEXT NOT NULL,
  location_latitude TEXT,
  location_longitude TEXT,
  pickup_date DATE NOT NULL,
  notes TEXT,
  payment_method TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS staff_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS web_push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh_key TEXT NOT NULL,
  auth_key TEXT NOT NULL,
  user_agent TEXT,
  device_label TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_success_at TIMESTAMPTZ,
  last_failure_at TIMESTAMPTZ,
  last_error TEXT
);

CREATE TABLE IF NOT EXISTS office_cash_payments (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  amount_ngn INTEGER NOT NULL CHECK (amount_ngn > 0),
  purpose TEXT NOT NULL,
  payment_channel TEXT NOT NULL DEFAULT 'cash',
  recorded_by_user_id UUID,
  recorded_by_email TEXT NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Compatibility patching for previously created tables.

-- Frontend indexes
CREATE INDEX IF NOT EXISTS users_created_idx ON users(created_at DESC);
CREATE INDEX IF NOT EXISTS otp_codes_user_idx ON otp_codes(user_id);
CREATE INDEX IF NOT EXISTS otp_codes_user_purpose_expires_idx ON otp_codes(user_id, purpose, expires_at DESC);
CREATE INDEX IF NOT EXISTS otp_codes_active_idx ON otp_codes(user_id, expires_at DESC) WHERE consumed_at IS NULL;

CREATE INDEX IF NOT EXISTS rental_orders_user_idx ON rental_orders(user_id);
CREATE INDEX IF NOT EXISTS rental_orders_status_idx ON rental_orders(status);
CREATE INDEX IF NOT EXISTS rental_orders_created_idx ON rental_orders(created_at DESC);

CREATE INDEX IF NOT EXISTS staff_accounts_role_idx ON staff_accounts(role);
CREATE INDEX IF NOT EXISTS admin_audit_logs_created_idx ON admin_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS web_push_subscriptions_user_idx ON web_push_subscriptions(user_id);

CREATE INDEX IF NOT EXISTS office_cash_payments_customer_idx ON office_cash_payments(customer_id);
CREATE INDEX IF NOT EXISTS office_cash_payments_created_idx ON office_cash_payments(created_at DESC);

-- =====================================================
-- FastAPI backend tables
-- =====================================================

CREATE TABLE IF NOT EXISTS student_registrations (
  id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
  full_name VARCHAR(140) NOT NULL,
  phone_number VARCHAR(30) NOT NULL,
  department VARCHAR(120) NOT NULL,
  level VARCHAR(50) NOT NULL,
  matric_number VARCHAR(80) NOT NULL UNIQUE,
  hostel_address TEXT NOT NULL,
  emergency_contact_name VARCHAR(140) NOT NULL,
  emergency_contact_phone VARCHAR(30) NOT NULL,
  kyc_provider VARCHAR(80),
  kyc_session_id VARCHAR(140),
  kyc_reference VARCHAR(140),
  kyc_status VARCHAR(40) NOT NULL DEFAULT 'not_started',
  kyc_verification_url TEXT,
  kyc_last_error TEXT,
  kyc_verified_at TIMESTAMPTZ,
  kyc_payload_json TEXT,
  registration_fee_ngn INTEGER NOT NULL DEFAULT 500,
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'pending', 'paid', 'failed')),
  payment_reference VARCHAR(120),
  verification_status TEXT NOT NULL DEFAULT 'profile_submitted' CHECK (
    verification_status IN (
      'profile_submitted',
      'selfie_uploaded',
      'liveness_verified',
      'payment_pending',
      'pending_admin_approval',
      'approved',
      'rejected',
      'restricted',
      'deactivated'
    )
  ),
  account_active BOOLEAN NOT NULL DEFAULT FALSE,
  restricted BOOLEAN NOT NULL DEFAULT FALSE,
  deactivated BOOLEAN NOT NULL DEFAULT FALSE,
  admin_reviewed_by VARCHAR(120),
  admin_note TEXT,
  admin_reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE IF EXISTS student_registrations
  ADD COLUMN IF NOT EXISTS kyc_provider VARCHAR(80);
ALTER TABLE IF EXISTS student_registrations
  ADD COLUMN IF NOT EXISTS kyc_session_id VARCHAR(140);
ALTER TABLE IF EXISTS student_registrations
  ADD COLUMN IF NOT EXISTS kyc_reference VARCHAR(140);
ALTER TABLE IF EXISTS student_registrations
  ADD COLUMN IF NOT EXISTS kyc_status VARCHAR(40) NOT NULL DEFAULT 'not_started';
ALTER TABLE IF EXISTS student_registrations
  ADD COLUMN IF NOT EXISTS kyc_verification_url TEXT;
ALTER TABLE IF EXISTS student_registrations
  ADD COLUMN IF NOT EXISTS kyc_last_error TEXT;
ALTER TABLE IF EXISTS student_registrations
  ADD COLUMN IF NOT EXISTS kyc_verified_at TIMESTAMPTZ;
ALTER TABLE IF EXISTS student_registrations
  ADD COLUMN IF NOT EXISTS kyc_payload_json TEXT;

ALTER TABLE IF EXISTS student_registrations
  DROP COLUMN IF EXISTS selfie_image_path;
ALTER TABLE IF EXISTS student_registrations
  DROP COLUMN IF EXISTS blink_verified;
ALTER TABLE IF EXISTS student_registrations
  DROP COLUMN IF EXISTS nod_verified;
ALTER TABLE IF EXISTS student_registrations
  DROP COLUMN IF EXISTS open_mouth_verified;
ALTER TABLE IF EXISTS student_registrations
  DROP COLUMN IF EXISTS head_turn_verified;
ALTER TABLE IF EXISTS student_registrations
  DROP COLUMN IF EXISTS liveness_verified_at;

CREATE TABLE IF NOT EXISTS registration_card_pins (
  id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
  registration_id VARCHAR(36) NOT NULL UNIQUE REFERENCES student_registrations(id) ON DELETE CASCADE,
  pin_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TABLE IF EXISTS liveness_events;

CREATE TABLE IF NOT EXISTS payment_transactions (
  id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
  registration_id VARCHAR(36) NOT NULL REFERENCES student_registrations(id) ON DELETE CASCADE,
  provider VARCHAR(80) NOT NULL DEFAULT 'mockpay',
  reference VARCHAR(120) NOT NULL,
  amount_ngn INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'initiated' CHECK (status IN ('initiated', 'paid', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS restriction_requests (
  id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
  registration_id VARCHAR(36) NOT NULL REFERENCES student_registrations(id) ON DELETE CASCADE,
  request_type TEXT NOT NULL CHECK (request_type IN ('restriction', 'deactivation')),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by VARCHAR(120),
  reviewed_note TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wallets (
  id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
  registration_id VARCHAR(36) NOT NULL UNIQUE REFERENCES student_registrations(id) ON DELETE CASCADE,
  balance_ngn INTEGER NOT NULL DEFAULT 0,
  currency VARCHAR(10) NOT NULL DEFAULT 'NGN',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wallet_adjustment_logs (
  id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
  wallet_id VARCHAR(36) NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
  registration_id VARCHAR(36) NOT NULL REFERENCES student_registrations(id) ON DELETE CASCADE,
  delta_ngn INTEGER NOT NULL,
  balance_before_ngn INTEGER NOT NULL,
  balance_after_ngn INTEGER NOT NULL,
  reason TEXT NOT NULL,
  adjusted_by VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS access_cards (
  id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
  card_id VARCHAR(40) NOT NULL UNIQUE,
  token VARCHAR(120) NOT NULL UNIQUE,
  internal_verification_code_hash VARCHAR(255) NOT NULL,
  pdf417_payload TEXT NOT NULL,
  qr_payload TEXT,
  status TEXT NOT NULL DEFAULT 'unregistered' CHECK (status IN ('unregistered', 'active', 'blocked', 'disabled', 'lost')),
  registration_id VARCHAR(36) REFERENCES student_registrations(id) ON DELETE SET NULL,
  replacement_for_card_id VARCHAR(36) REFERENCES access_cards(id) ON DELETE SET NULL,
  replaced_by_card_id VARCHAR(36) REFERENCES access_cards(id) ON DELETE SET NULL,
  last_scanned_at TIMESTAMPTZ,
  activated_by VARCHAR(120),
  activated_at TIMESTAMPTZ,
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS access_card_scan_logs (
  id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
  card_pk VARCHAR(36) REFERENCES access_cards(id) ON DELETE SET NULL,
  scanned_card_id VARCHAR(40),
  scanned_token VARCHAR(120),
  scan_channel TEXT NOT NULL DEFAULT 'pdf417' CHECK (scan_channel IN ('pdf417', 'qr', 'manual')),
  scanner_ref VARCHAR(140),
  is_valid BOOLEAN NOT NULL DEFAULT FALSE,
  card_status_at_scan TEXT CHECK (card_status_at_scan IN ('unregistered', 'active', 'blocked', 'disabled', 'lost')),
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS power_bank_units (
  id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
  unit_code VARCHAR(60) NOT NULL UNIQUE,
  model_name VARCHAR(120) NOT NULL,
  capacity_mah INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'rented', 'damaged', 'lost', 'maintenance')),
  battery_health_percent INTEGER NOT NULL DEFAULT 100,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS power_bank_rentals (
  id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
  registration_id VARCHAR(36) NOT NULL REFERENCES student_registrations(id) ON DELETE CASCADE,
  card_pk VARCHAR(36) NOT NULL REFERENCES access_cards(id) ON DELETE RESTRICT,
  power_bank_unit_id VARCHAR(36) NOT NULL REFERENCES power_bank_units(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'overdue', 'returned', 'damaged', 'lost')),
  started_at TIMESTAMPTZ NOT NULL,
  due_at TIMESTAMPTZ NOT NULL,
  returned_at TIMESTAMPTZ,
  last_status_at TIMESTAMPTZ NOT NULL,
  base_fee_ngn INTEGER NOT NULL,
  late_fee_per_hour_ngn INTEGER NOT NULL,
  late_fee_deducted_ngn INTEGER NOT NULL DEFAULT 0,
  total_deducted_ngn INTEGER NOT NULL DEFAULT 0,
  return_condition TEXT CHECK (return_condition IN ('good', 'damaged', 'lost')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rental_penalties (
  id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
  registration_id VARCHAR(36) NOT NULL REFERENCES student_registrations(id) ON DELETE CASCADE,
  rental_id VARCHAR(36) REFERENCES power_bank_rentals(id) ON DELETE SET NULL,
  amount_ngn INTEGER NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'outstanding' CHECK (status IN ('outstanding', 'cleared')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cleared_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS rental_penalty_events (
  id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
  registration_id VARCHAR(36) NOT NULL REFERENCES student_registrations(id) ON DELETE CASCADE,
  rental_id VARCHAR(36) REFERENCES power_bank_rentals(id) ON DELETE SET NULL,
  penalty_id VARCHAR(36) REFERENCES rental_penalties(id) ON DELETE SET NULL,
  event_type VARCHAR(60) NOT NULL,
  amount_ngn INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rental_notifications (
  id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
  registration_id VARCHAR(36) NOT NULL REFERENCES student_registrations(id) ON DELETE CASCADE,
  rental_id VARCHAR(36) REFERENCES power_bank_rentals(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (
    category IN (
      'due_reminder',
      'overdue_alert',
      'late_fee_deduction',
      'penalty_update',
      'account_restriction',
      'lost_escalation'
    )
  ),
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  dedupe_key VARCHAR(180),
  metadata_json TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS rental_incidents (
  id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
  rental_id VARCHAR(36) NOT NULL REFERENCES power_bank_rentals(id) ON DELETE CASCADE,
  incident_type TEXT NOT NULL CHECK (incident_type IN ('damaged', 'lost', 'other')),
  report_note TEXT NOT NULL,
  reported_by VARCHAR(140),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS platform_staff_accounts (
  id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
  email VARCHAR(180) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role TEXT NOT NULL DEFAULT 'viewer' CHECK (
    role IN (
      'super_admin',
      'verification_officer',
      'rental_officer',
      'finance_officer',
      'support_officer',
      'viewer'
    )
  ),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by VARCHAR(36) REFERENCES platform_staff_accounts(id) ON DELETE SET NULL,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS platform_admin_audit_logs (
  id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
  actor_id VARCHAR(36) REFERENCES platform_staff_accounts(id) ON DELETE SET NULL,
  actor_email VARCHAR(180) NOT NULL,
  actor_role TEXT CHECK (
    actor_role IN (
      'super_admin',
      'verification_officer',
      'rental_officer',
      'finance_officer',
      'support_officer',
      'viewer'
    )
  ),
  action VARCHAR(120) NOT NULL,
  resource_type VARCHAR(120) NOT NULL,
  resource_id VARCHAR(120),
  metadata_json TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Backend indexes
CREATE INDEX IF NOT EXISTS student_registrations_verification_idx ON student_registrations(verification_status);
CREATE INDEX IF NOT EXISTS student_registrations_created_idx ON student_registrations(created_at DESC);
CREATE INDEX IF NOT EXISTS student_registrations_kyc_status_idx ON student_registrations(kyc_status);
CREATE INDEX IF NOT EXISTS student_registrations_kyc_reference_idx ON student_registrations(kyc_reference);
CREATE INDEX IF NOT EXISTS student_registrations_kyc_session_idx ON student_registrations(kyc_session_id);

CREATE INDEX IF NOT EXISTS registration_card_pins_registration_idx ON registration_card_pins(registration_id);
DROP INDEX IF EXISTS liveness_events_registration_idx;

CREATE UNIQUE INDEX IF NOT EXISTS payment_transactions_reference_uidx ON payment_transactions(reference);
CREATE INDEX IF NOT EXISTS payment_transactions_registration_idx ON payment_transactions(registration_id, created_at DESC);

CREATE INDEX IF NOT EXISTS restriction_requests_registration_idx ON restriction_requests(registration_id, created_at DESC);

CREATE INDEX IF NOT EXISTS wallets_registration_idx ON wallets(registration_id);
CREATE INDEX IF NOT EXISTS wallet_adjustment_logs_wallet_created_idx ON wallet_adjustment_logs(wallet_id, created_at DESC);
CREATE INDEX IF NOT EXISTS wallet_adjustment_logs_registration_created_idx ON wallet_adjustment_logs(registration_id, created_at DESC);

CREATE INDEX IF NOT EXISTS access_cards_registration_status_idx ON access_cards(registration_id, status);
CREATE INDEX IF NOT EXISTS access_cards_last_scanned_idx ON access_cards(last_scanned_at DESC);
CREATE INDEX IF NOT EXISTS access_card_scan_logs_card_created_idx ON access_card_scan_logs(card_pk, created_at DESC);
CREATE INDEX IF NOT EXISTS access_card_scan_logs_scanned_card_idx ON access_card_scan_logs(scanned_card_id, created_at DESC);

CREATE INDEX IF NOT EXISTS power_bank_units_status_idx ON power_bank_units(status);
CREATE INDEX IF NOT EXISTS power_bank_rentals_registration_status_idx ON power_bank_rentals(registration_id, status);
CREATE INDEX IF NOT EXISTS power_bank_rentals_status_due_idx ON power_bank_rentals(status, due_at);
CREATE INDEX IF NOT EXISTS power_bank_rentals_started_idx ON power_bank_rentals(started_at DESC);

CREATE INDEX IF NOT EXISTS rental_penalties_registration_status_idx ON rental_penalties(registration_id, status);
CREATE INDEX IF NOT EXISTS rental_penalties_rental_status_idx ON rental_penalties(rental_id, status);

CREATE INDEX IF NOT EXISTS rental_penalty_events_registration_created_idx ON rental_penalty_events(registration_id, created_at DESC);
CREATE INDEX IF NOT EXISTS rental_notifications_registration_created_idx ON rental_notifications(registration_id, created_at DESC);
CREATE INDEX IF NOT EXISTS rental_notifications_unread_idx ON rental_notifications(registration_id, is_read, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS rental_notifications_dedupe_uidx ON rental_notifications(dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS rental_incidents_rental_created_idx ON rental_incidents(rental_id, created_at DESC);

CREATE INDEX IF NOT EXISTS platform_staff_accounts_role_active_idx ON platform_staff_accounts(role, is_active);
CREATE INDEX IF NOT EXISTS platform_admin_audit_logs_created_idx ON platform_admin_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS platform_admin_audit_logs_actor_idx ON platform_admin_audit_logs(actor_id, created_at DESC);

-- =====================================================
-- updated_at triggers (safe repeated)
-- =====================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'set_users_updated_at') THEN
    CREATE TRIGGER set_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'set_rental_orders_updated_at') THEN
    CREATE TRIGGER set_rental_orders_updated_at BEFORE UPDATE ON rental_orders
    FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'set_staff_accounts_updated_at') THEN
    CREATE TRIGGER set_staff_accounts_updated_at BEFORE UPDATE ON staff_accounts
    FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'set_web_push_subscriptions_updated_at') THEN
    CREATE TRIGGER set_web_push_subscriptions_updated_at BEFORE UPDATE ON web_push_subscriptions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'set_student_registrations_updated_at') THEN
    CREATE TRIGGER set_student_registrations_updated_at BEFORE UPDATE ON student_registrations
    FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'set_registration_card_pins_updated_at') THEN
    CREATE TRIGGER set_registration_card_pins_updated_at BEFORE UPDATE ON registration_card_pins
    FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'set_payment_transactions_updated_at') THEN
    CREATE TRIGGER set_payment_transactions_updated_at BEFORE UPDATE ON payment_transactions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'set_wallets_updated_at') THEN
    CREATE TRIGGER set_wallets_updated_at BEFORE UPDATE ON wallets
    FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'set_access_cards_updated_at') THEN
    CREATE TRIGGER set_access_cards_updated_at BEFORE UPDATE ON access_cards
    FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'set_power_bank_units_updated_at') THEN
    CREATE TRIGGER set_power_bank_units_updated_at BEFORE UPDATE ON power_bank_units
    FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'set_power_bank_rentals_updated_at') THEN
    CREATE TRIGGER set_power_bank_rentals_updated_at BEFORE UPDATE ON power_bank_rentals
    FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'set_platform_staff_accounts_updated_at') THEN
    CREATE TRIGGER set_platform_staff_accounts_updated_at BEFORE UPDATE ON platform_staff_accounts
    FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();
  END IF;
END
$$;

-- =====================================================
-- Optional Supabase RLS (enabled only when auth.uid() exists)
-- =====================================================
DO $$
DECLARE
  has_auth_uid BOOLEAN;
BEGIN
  SELECT to_regprocedure('auth.uid()') IS NOT NULL INTO has_auth_uid;

  IF has_auth_uid THEN
    ALTER TABLE users ENABLE ROW LEVEL SECURITY;
    ALTER TABLE rental_orders ENABLE ROW LEVEL SECURITY;
    ALTER TABLE web_push_subscriptions ENABLE ROW LEVEL SECURITY;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'users' AND policyname = 'users_select_own') THEN
      CREATE POLICY users_select_own ON users FOR SELECT USING (auth.uid() = id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'users' AND policyname = 'users_insert_own') THEN
      CREATE POLICY users_insert_own ON users FOR INSERT WITH CHECK (auth.uid() = id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'users' AND policyname = 'users_update_own') THEN
      CREATE POLICY users_update_own ON users FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'rental_orders' AND policyname = 'rental_orders_select_own') THEN
      CREATE POLICY rental_orders_select_own ON rental_orders FOR SELECT USING (auth.uid() = user_id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'rental_orders' AND policyname = 'rental_orders_insert_own') THEN
      CREATE POLICY rental_orders_insert_own ON rental_orders FOR INSERT WITH CHECK (auth.uid() = user_id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'rental_orders' AND policyname = 'rental_orders_update_own') THEN
      CREATE POLICY rental_orders_update_own ON rental_orders FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'web_push_subscriptions' AND policyname = 'web_push_select_own') THEN
      CREATE POLICY web_push_select_own ON web_push_subscriptions FOR SELECT USING (auth.uid() = user_id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'web_push_subscriptions' AND policyname = 'web_push_insert_own') THEN
      CREATE POLICY web_push_insert_own ON web_push_subscriptions FOR INSERT WITH CHECK (auth.uid() = user_id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'web_push_subscriptions' AND policyname = 'web_push_update_own') THEN
      CREATE POLICY web_push_update_own ON web_push_subscriptions FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
    END IF;

  END IF;
END
$$;

COMMIT;
