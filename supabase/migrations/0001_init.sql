-- Guthrie's Operations Hub — Supabase schema
-- Two tables: `inspections` and `lp_audits`. Columns mirror the original
-- Google Sheet headers (Inspections + Loss Prevention Audits tabs) 1:1
-- but typed and snake_cased. R&M flows moved to First Choice and are not
-- modeled here.
--
-- Photos move from Google Drive -> Supabase Storage. Each row carries a
-- `photos` jsonb array of { path, url, name, mime } so the record links
-- straight to its uploaded images.

-- Shared updated_at trigger ----------------------------------------------
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Location is one of the 5 Burroughs stores (parity with FOLDER_IDS).
do $$ begin
  create type guthries_location as enum
    ('Collierville','Dexter','Whitehaven','Olive Branch','Oxford');
exception when duplicate_object then null;
end $$;

-- 1. Restaurant Inspections ----------------------------------------------
create table if not exists inspections (
  id                 uuid primary key default gen_random_uuid(),
  submitted_at       timestamptz not null default now(),  -- was "Timestamp"
  inspection_date    text,                                -- "Date" (free-form from form)
  location           guthries_location not null,
  inspector_name     text,
  store_manager      text,
  person_in_charge   text,
  start_time         text,
  end_time           text,
  health_inspection  text,
  previous_score     text,
  total_earned       numeric,
  total_possible     numeric,
  percentage         numeric,
  -- One element per section, in form order:
  --   [{ title: "Exterior", earned: 8, possible: 10, items: [...] }, ...]
  -- items[] preserves each question's answer/notes for downstream reporting.
  sections           jsonb not null default '[]'::jsonb,
  photos             jsonb not null default '[]'::jsonb,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create trigger inspections_set_updated_at
  before update on inspections
  for each row execute function set_updated_at();

-- 2. Loss Prevention Audits ----------------------------------------------
create table if not exists lp_audits (
  id               uuid primary key default gen_random_uuid(),
  submitted_at     timestamptz not null default now(),
  audit_date       text,
  location         guthries_location not null,
  auditor_name     text,
  manager_on_duty  text,
  start_time       text,
  end_time         text,
  total_earned     numeric,
  total_possible   numeric,
  percentage       numeric,
  -- One element per LP checklist item, in form order:
  --   [{ text: "Verify safe", pts: 5, answer: "yes"|"no", notes: "..." }, ...]
  items            jsonb not null default '[]'::jsonb,
  photos           jsonb not null default '[]'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create trigger lp_audits_set_updated_at
  before update on lp_audits
  for each row execute function set_updated_at();

-- Helpful indexes for the manager dashboard (filter by store + recency).
create index if not exists inspections_loc_date_idx        on inspections        (location, submitted_at desc);
create index if not exists lp_audits_loc_date_idx          on lp_audits          (location, submitted_at desc);

-- Storage: a single private bucket "guthries-photos"; objects keyed
-- <form_type>/<location>/<row_id>/<filename>. Bucket + policies are created
-- via the Storage API in the migration script, not here.
