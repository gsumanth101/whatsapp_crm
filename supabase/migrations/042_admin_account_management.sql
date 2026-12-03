-- ============================================================
-- 042_admin_account_management.sql
-- WACRM Account Management & Public Signup Control
-- Adds account status, plan, limits, feature access, and system settings.
-- ============================================================

-- 1. Extend accounts table
ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'Professional',
  ADD COLUMN IF NOT EXISTS limits JSONB NOT NULL DEFAULT '{"whatsapp_connections": 2, "team_members": 5, "contacts": 10000, "campaigns": 20, "messages": 50000, "storage_gb": 5}'::jsonb,
  ADD COLUMN IF NOT EXISTS feature_access JSONB NOT NULL DEFAULT '{"whatsapp": true, "contacts": true, "campaigns": true, "broadcast": true, "templates": true, "automation": true, "api": true, "reports": true, "team_management": true}'::jsonb,
  ADD COLUMN IF NOT EXISTS disabled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS disabled_reason TEXT;

-- 2. Create system_settings table
CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE system_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read system_settings" ON system_settings;
CREATE POLICY "Anyone can read system_settings" ON system_settings
  FOR SELECT USING (true);

DROP TRIGGER IF EXISTS set_updated_at ON system_settings;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON system_settings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Seed initial signup setting if not already present
INSERT INTO system_settings (key, value)
VALUES ('allow_public_signup', 'true'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- 3. Update handle_new_user trigger function to enforce public signup control
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_signup_enabled BOOLEAN := TRUE;
  v_setting_val JSONB;
  v_created_by_admin BOOLEAN := FALSE;
BEGIN
  -- Check if signup is allowed
  SELECT value INTO v_setting_val FROM public.system_settings WHERE key = 'allow_public_signup';
  IF v_setting_val IS NOT NULL THEN
    IF v_setting_val->>'allow_public_signup' = 'false' OR v_setting_val::text = 'false' THEN
      v_signup_enabled := FALSE;
    END IF;
  END IF;

  -- Check if admin created this account
  IF NEW.raw_user_meta_data->>'created_by_admin' = 'true' THEN
    v_created_by_admin := TRUE;
  END IF;

  IF NOT v_signup_enabled AND NOT v_created_by_admin THEN
    RAISE EXCEPTION 'Public signup is currently disabled by administrator.';
  END IF;

  -- Create profile and personal account as normal
  INSERT INTO public.profiles (user_id, full_name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    NEW.email
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Failed to handle new user %: %', NEW.id, SQLERRM;
  -- Reraise exception if signup is disabled so auth.users insertion fails
  IF SQLERRM LIKE '%Public signup is currently disabled%' THEN
    RAISE EXCEPTION '%', SQLERRM;
  END IF;
  RETURN NEW;
END;
$$;
