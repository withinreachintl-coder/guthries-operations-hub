-- 0002_enable_rls.sql
-- Security advisor remediation (2026-07-08). Applied to prod project
-- xznmcaadudyxtnszcegj on the same date.
--
-- inspections + lp_audits shipped in 0001_init.sql without RLS, leaving them
-- exposed to the anon/authenticated roles (anyone with the anon key could
-- read/edit/delete every row). The app touches these tables ONLY through the
-- service-role admin client (src/lib/supabase.ts), which bypasses RLS; the
-- anon key is Storage-only (src/lib/uploadPhotos.js). Enabling RLS with no
-- policies denies anon/authenticated while leaving the service-role app path
-- untouched. If a browser client ever needs to read these tables, add explicit
-- policies then.

alter table public.inspections enable row level security;
alter table public.lp_audits    enable row level security;

-- Pin the trigger function search_path (advisor WARN 0011). Body only assigns
-- NEW.updated_at = now() (now() lives in pg_catalog), so an empty search_path
-- is safe.
alter function public.set_updated_at() set search_path = '';
