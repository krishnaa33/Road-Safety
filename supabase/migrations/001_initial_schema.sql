-- SETU 112 — Authoritative Supabase PostgreSQL Schema
-- Normalized 15-table relational design with UUID PKs, FKs, constraints, indexes,
-- status-transition validation triggers, hospital-scoped RLS, and Realtime.

create extension if not exists "pgcrypto";

-- Shared updated_at trigger function
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('CITIZEN', 'AMBULANCE', 'HOSPITAL', 'CONTROL_ROOM')),
  full_name text not null check (length(trim(full_name)) >= 2),
  phone text,
  hospital_id uuid,
  ambulance_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. hospitals
create table if not exists public.hospitals (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  trauma_level text not null check (trauma_level in ('LEVEL_1', 'LEVEL_2', 'LEVEL_3')),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  address text not null,
  operational_status text not null default 'ACCEPTING' check (operational_status in ('ACCEPTING', 'CRITICAL_LOAD', 'DIVERTED')),
  pm_rahat_covered boolean not null default true,
  phone text not null,
  heartbeat_interval_sec int not null default 60 check (heartbeat_interval_sec >= 15),
  last_heartbeat_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. hospital_resources
create table if not exists public.hospital_resources (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null unique references public.hospitals(id) on delete cascade,
  icu_beds_total int not null check (icu_beds_total >= 0),
  icu_beds_avail int not null check (icu_beds_avail >= 0 and icu_beds_avail <= icu_beds_total),
  er_bays_total int not null check (er_bays_total >= 0),
  er_bays_avail int not null check (er_bays_avail >= 0 and er_bays_avail <= er_bays_total),
  ventilators_avail int not null default 0 check (ventilators_avail >= 0),
  ct_ready boolean not null default true,
  ot_ready boolean not null default true,
  trauma_surgeon_avail boolean not null default true,
  er_physician_avail boolean not null default true,
  neuro_on_duty boolean not null default true,
  ortho_on_duty boolean not null default true,
  oxygen_avail boolean not null default true,
  blood_bank_status text not null default 'AVAILABLE' check (blood_bank_status in ('AVAILABLE', 'CRITICAL', 'DEPLETED')),
  blood_o_neg int not null default 0 check (blood_o_neg >= 0),
  blood_o_pos int not null default 0 check (blood_o_pos >= 0),
  updated_by text not null default 'System',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. ambulances
create table if not exists public.ambulances (
  id uuid primary key default gen_random_uuid(),
  call_sign text not null unique,
  unit_type text not null check (unit_type in ('TRAUMA_ICU', 'ALS', 'BLS')),
  operational_status text not null default 'AVAILABLE' check (
    operational_status in ('AVAILABLE', 'DISPATCHED', 'EN_ROUTE', 'AT_SCENE', 'TRANSPORTING', 'AT_HOSPITAL', 'OFFLINE')
  ),
  shift_status text not null default 'ON_DUTY' check (shift_status in ('ON_DUTY', 'ON_BREAK', 'OFF_SHIFT')),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  base_lat double precision not null check (base_lat between -90 and 90),
  base_lng double precision not null check (base_lng between -180 and 180),
  station_name text not null,
  driver_name text not null,
  emt_name text not null,
  phone text not null,
  equipment_json jsonb not null default '[]'::jsonb,
  current_incident_id uuid,
  eta_minutes double precision,
  speed_kmph double precision not null default 54 check (speed_kmph > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. incidents (Authoritative Incident Lifecycle State)
create table if not exists public.incidents (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  client_packet_id text unique,
  status text not null default 'CRASH_REPORTED' check (status in (
    'CRASH_REPORTED', 'TRIAGE', 'DISPATCH', 'AMBULANCE_EN_ROUTE',
    'HOSPITAL_MATCHING', 'ER_PRE_ALERT', 'PATIENT_ARRIVAL', 'ADMISSION', 'CASE_CLOSURE'
  )),
  severity text not null check (severity in ('CRITICAL', 'HIGH', 'MODERATE')),
  priority_tier text not null,
  triage_score int not null check (triage_score between 0 and 100),
  vehicle_category text not null,
  victims_count int not null default 1 check (victims_count between 1 and 99),
  location_lat double precision not null check (location_lat between -90 and 90),
  location_lng double precision not null check (location_lng between -180 and 180),
  location_label text not null,
  location_verified boolean not null default true,
  landmark text,
  reported_by_user_id uuid references auth.users(id),
  reported_by text not null,
  reporter_ref text,
  network_mode text not null default 'ONLINE' check (network_mode in ('ONLINE', 'LOW_NET', 'OFFLINE_SMS')),
  assigned_ambulance_id uuid references public.ambulances(id),
  support_ambulance_id uuid references public.ambulances(id),
  assigned_hospital_id uuid references public.hospitals(id),
  confirmed_blood_group text check (confirmed_blood_group is null or confirmed_blood_group in ('O-','O+','A+','A-','B+','B-','AB+','AB-')),
  reported_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  triaged_at timestamptz,
  dispatched_at timestamptz,
  accepted_at timestamptz,
  en_route_at timestamptz,
  on_scene_at timestamptz,
  transporting_at timestamptz,
  hospital_matched_at timestamptz,
  pre_alert_sent_at timestamptz,
  pre_alert_ack_at timestamptz,
  arrived_at timestamptz,
  admitted_at timestamptz,
  closed_at timestamptz,
  golden_hour_deadline timestamptz not null,
  platinum_hour_deadline timestamptz not null,
  escalated_at timestamptz,
  escalation_reason text,
  reroute_count int not null default 0,
  reroute_alert text,
  closure_outcome text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Link profiles / ambulances FKs cleanly after incidents & hospitals exist
alter table public.profiles
  drop constraint if exists profiles_hospital_fk,
  add constraint profiles_hospital_fk foreign key (hospital_id) references public.hospitals(id) on delete set null;
alter table public.profiles
  drop constraint if exists profiles_ambulance_fk,
  add constraint profiles_ambulance_fk foreign key (ambulance_id) references public.ambulances(id) on delete set null;
alter table public.ambulances
  drop constraint if exists ambulances_incident_fk,
  add constraint ambulances_incident_fk foreign key (current_incident_id) references public.incidents(id) on delete set null;

-- 6. triage_assessments
create table if not exists public.triage_assessments (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.incidents(id) on delete cascade,
  assessed_by_role text not null check (assessed_by_role in ('ORCHESTRATOR', 'AMBULANCE', 'HOSPITAL', 'CONTROL_ROOM')),
  assessed_by_name text not null,
  avpu text check (avpu in ('A', 'V', 'P', 'U')),
  airway text check (airway in ('PATENT', 'COMPROMISED', 'UNKNOWN')),
  breathing text check (breathing in ('NORMAL', 'ABNORMAL', 'ABSENT', 'UNKNOWN')),
  bleeding text check (bleeding in ('NONE', 'MINOR', 'MODERATE', 'SEVERE', 'UNCONTROLLED')),
  mechanism text,
  suspected_injuries_json jsonb not null default '[]'::jsonb,
  triage_score int not null check (triage_score between 0 and 100),
  observations_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7. vital_observations
create table if not exists public.vital_observations (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.incidents(id) on delete cascade,
  ambulance_id uuid references public.ambulances(id) on delete set null,
  hr int not null check (hr between 20 and 240),
  spo2 int not null check (spo2 between 40 and 100),
  bp_sys int not null check (bp_sys between 30 and 260),
  bp_dia int not null check (bp_dia between 15 and 180),
  gcs int not null check (gcs between 3 and 15),
  resp_rate int not null check (resp_rate between 4 and 60),
  temperature_c double precision check (temperature_c is null or temperature_c between 28 and 44),
  shock_index double precision not null,
  warning_alert text,
  interventions_json jsonb not null default '[]'::jsonb,
  recorded_by text not null,
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 8. dispatch_assignments
create table if not exists public.dispatch_assignments (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.incidents(id) on delete cascade,
  ambulance_id uuid not null references public.ambulances(id) on delete cascade,
  support_ambulance_id uuid references public.ambulances(id) on delete set null,
  dispatch_rule text not null,
  decision_status text not null default 'DISPATCHED' check (decision_status in ('DISPATCHED', 'ACCEPTED', 'REJECTED', 'RELEASED')),
  rejection_reason text,
  override_reason text,
  dispatched_by text not null,
  dispatched_at timestamptz not null default now(),
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 9. hospital_acceptances
create table if not exists public.hospital_acceptances (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.incidents(id) on delete cascade,
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  ambulance_id uuid references public.ambulances(id) on delete set null,
  acceptance_status text not null default 'SENT' check (
    acceptance_status in ('SENT', 'ACKNOWLEDGED', 'BAY_ASSIGNED', 'ARRIVED', 'ADMITTED', 'REJECTED', 'REROUTED')
  ),
  assigned_bay text,
  blood_reserved_units int not null default 0 check (blood_reserved_units >= 0),
  mist_json jsonb,
  er_mrn text,
  ack_by text,
  ack_at timestamptz,
  arrived_at timestamptz,
  admitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 10. audit_logs (Append-only audit trail)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid references public.incidents(id) on delete cascade,
  hospital_id uuid references public.hospitals(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_role text not null,
  actor_name text not null,
  action_type text not null,
  entity_table text not null,
  entity_id text,
  previous_state_json jsonb,
  new_state_json jsonb,
  message text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 11. emergency_messages (SMS S112/GH1, Info Requests, MIST Handover)
create table if not exists public.emergency_messages (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid references public.incidents(id) on delete set null,
  channel text not null check (channel in ('SMS_S112', 'SMS_GH1', 'ER_INFO_REQUEST', 'MIST_HANDOVER')),
  raw_payload text not null,
  packet_hash text unique,
  sender_role text not null,
  sender_name text not null,
  status text not null default 'RECEIVED' check (status in ('RECEIVED', 'DECODED', 'DUPLICATE_BLOCKED', 'INVALID')),
  error_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 12. trauma_passports (De-identified, Integrity-Verified QR Passports)
create table if not exists public.trauma_passports (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.incidents(id) on delete cascade,
  schema_version text not null default '2.0',
  integrity_hash text not null unique,
  deidentified_payload_json jsonb not null,
  imported_by_hospital_id uuid references public.hospitals(id) on delete set null,
  imported_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 13. scheme_packets (Sandbox Administrative Prep)
create table if not exists public.scheme_packets (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.incidents(id) on delete cascade,
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  scheme_type text not null check (scheme_type in ('PM_RAHAT', 'ABHA_PHID', 'TMS_2_0', 'E_DAR')),
  payload_json jsonb not null,
  missing_docs_json jsonb not null default '[]'::jsonb,
  readiness_score int not null default 0 check (readiness_score between 0 and 100),
  sandbox_status text not null default 'SANDBOX_PREPARED',
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 14. response_resources (Fire, Extrication, Green Corridor Units)
create table if not exists public.response_resources (
  id uuid primary key default gen_random_uuid(),
  call_sign text not null unique,
  resource_type text not null check (resource_type in ('FIRE_EXTRICATION', 'TRAFFIC_CORRIDOR', 'HEAVY_RESCUE')),
  status text not null default 'STANDBY' check (status in ('STANDBY', 'NOTIFIED', 'EN_ROUTE', 'ON_SCENE')),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  station_name text not null,
  assigned_incident_id uuid references public.incidents(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 15. notification_events (Cross-Role Alert Bus)
create table if not exists public.notification_events (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid references public.incidents(id) on delete cascade,
  target_role text not null check (target_role in ('CITIZEN', 'AMBULANCE', 'HOSPITAL', 'CONTROL_ROOM', 'ALL')),
  target_hospital_id uuid references public.hospitals(id) on delete cascade,
  target_ambulance_id uuid references public.ambulances(id) on delete cascade,
  event_type text not null,
  title text not null,
  body text not null,
  delivered boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Incident Status Validation Trigger (Enforces continuous 9-stage progression)
create or replace function public.validate_incident_status_transition()
returns trigger
language plpgsql
as $$
declare
  stages text[] := array[
    'CRASH_REPORTED', 'TRIAGE', 'DISPATCH', 'AMBULANCE_EN_ROUTE',
    'HOSPITAL_MATCHING', 'ER_PRE_ALERT', 'PATIENT_ARRIVAL', 'ADMISSION', 'CASE_CLOSURE'
  ];
  old_idx int;
  new_idx int;
begin
  if new.status = old.status then
    return new;
  end if;

  old_idx := array_position(stages, old.status);
  new_idx := array_position(stages, new.status);

  if old_idx is null or new_idx is null then
    raise exception 'Invalid incident status transition: % -> %', old.status, new.status;
  end if;

  -- Allow forward transitions; allow DISPATCH -> TRIAGE only when ambulance rejects dispatch; disallow reopening CASE_CLOSURE
  if old.status = 'CASE_CLOSURE' then
    raise exception 'Cannot transition closed incident % out of CASE_CLOSURE', old.code;
  end if;

  if new_idx < old_idx and not (old.status = 'DISPATCH' and new.status = 'TRIAGE') then
    raise exception 'Backward status transition blocked: % -> %', old.status, new.status;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validate_incident_status on public.incidents;
create trigger trg_validate_incident_status
  before update on public.incidents
  for each row execute function public.validate_incident_status_transition();

-- Attach updated_at triggers across all tables
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'hospitals', 'hospital_resources', 'ambulances', 'incidents',
    'triage_assessments', 'vital_observations', 'dispatch_assignments',
    'hospital_acceptances', 'audit_logs', 'emergency_messages', 'trauma_passports',
    'scheme_packets', 'response_resources', 'notification_events'
  ] loop
    execute format('drop trigger if exists trg_%s_updated_at on public.%s', t, t);
    execute format('create trigger trg_%s_updated_at before update on public.%s for each row execute function public.set_updated_at()', t, t);
  end loop;
end;
$$;

-- Performance Indexes
create index if not exists idx_incidents_status on public.incidents(status);
create index if not exists idx_incidents_hospital on public.incidents(assigned_hospital_id);
create index if not exists idx_incidents_ambulance on public.incidents(assigned_ambulance_id);
create index if not exists idx_incidents_reported_at on public.incidents(reported_at desc);
create index if not exists idx_triage_incident on public.triage_assessments(incident_id);
create index if not exists idx_vitals_incident on public.vital_observations(incident_id, recorded_at desc);
create index if not exists idx_dispatch_incident on public.dispatch_assignments(incident_id);
create index if not exists idx_acceptances_hospital on public.hospital_acceptances(hospital_id, acceptance_status);
create index if not exists idx_audit_incident on public.audit_logs(incident_id, created_at desc);
create index if not exists idx_audit_hospital on public.audit_logs(hospital_id, created_at desc);
create index if not exists idx_notifications_target on public.notification_events(target_role, target_hospital_id, created_at desc);

-- Security Helper Functions for RLS
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.current_user_hospital_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select hospital_id from public.profiles where id = auth.uid();
$$;

create or replace function public.current_user_ambulance_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select ambulance_id from public.profiles where id = auth.uid();
$$;

-- Enable Row Level Security on all 15 tables
alter table public.profiles enable row level security;
alter table public.hospitals enable row level security;
alter table public.hospital_resources enable row level security;
alter table public.ambulances enable row level security;
alter table public.incidents enable row level security;
alter table public.triage_assessments enable row level security;
alter table public.vital_observations enable row level security;
alter table public.dispatch_assignments enable row level security;
alter table public.hospital_acceptances enable row level security;
alter table public.audit_logs enable row level security;
alter table public.emergency_messages enable row level security;
alter table public.trauma_passports enable row level security;
alter table public.scheme_packets enable row level security;
alter table public.response_resources enable row level security;
alter table public.notification_events enable row level security;

-- RLS Policies (Role-Based + Hospital-Scoped Data Restrictions)
create policy "Users view own profile" on public.profiles
  for select to authenticated using (id = auth.uid() or public.current_user_role() = 'CONTROL_ROOM');

create policy "Operational roles read hospitals & resources" on public.hospitals
  for select to authenticated using (true);
create policy "Hospital updates own hospital operational status" on public.hospitals
  for update to authenticated using (
    public.current_user_role() = 'CONTROL_ROOM'
    or (public.current_user_role() = 'HOSPITAL' and id = public.current_user_hospital_id())
  );

create policy "Operational roles read hospital resources" on public.hospital_resources
  for select to authenticated using (true);
create policy "Hospital updates own hospital resources only" on public.hospital_resources
  for update to authenticated using (
    public.current_user_role() = 'CONTROL_ROOM'
    or (public.current_user_role() = 'HOSPITAL' and hospital_id = public.current_user_hospital_id())
  );

create policy "Operational roles read ambulances" on public.ambulances
  for select to authenticated using (true);
create policy "Ambulance updates own unit or Control Room updates all" on public.ambulances
  for update to authenticated using (
    public.current_user_role() = 'CONTROL_ROOM'
    or (public.current_user_role() = 'AMBULANCE' and id = public.current_user_ambulance_id())
  );

-- Incidents: Citizens only see incidents they reported; Hospitals only see incidents routed to their hospital; Ambulance/Control see operational cases
create policy "Role-scoped incident visibility" on public.incidents
  for select to authenticated using (
    public.current_user_role() = 'CONTROL_ROOM'
    or (public.current_user_role() = 'AMBULANCE' and (assigned_ambulance_id = public.current_user_ambulance_id() or status in ('TRIAGE', 'DISPATCH')))
    or (public.current_user_role() = 'HOSPITAL' and assigned_hospital_id = public.current_user_hospital_id())
    or (reported_by_user_id = auth.uid())
  );

create policy "Authenticated users create SOS incident" on public.incidents
  for insert to authenticated with check (true);

create policy "Authorized responders update incidents" on public.incidents
  for update to authenticated using (
    public.current_user_role() = 'CONTROL_ROOM'
    or (public.current_user_role() = 'AMBULANCE' and assigned_ambulance_id = public.current_user_ambulance_id())
    or (public.current_user_role() = 'HOSPITAL' and assigned_hospital_id = public.current_user_hospital_id())
  );

-- Clinical data restricted from unauthorized roles (Citizens cannot view others' triage/vitals/hospital packets)
create policy "Clinical staff view triage" on public.triage_assessments
  for select to authenticated using (
    public.current_user_role() in ('CONTROL_ROOM', 'AMBULANCE')
    or (public.current_user_role() = 'HOSPITAL' and exists (
      select 1 from public.incidents i where i.id = incident_id and i.assigned_hospital_id = public.current_user_hospital_id()
    ))
  );

create policy "Clinical staff view vitals" on public.vital_observations
  for select to authenticated using (
    public.current_user_role() in ('CONTROL_ROOM', 'AMBULANCE')
    or (public.current_user_role() = 'HOSPITAL' and exists (
      select 1 from public.incidents i where i.id = incident_id and i.assigned_hospital_id = public.current_user_hospital_id()
    ))
  );

create policy "Responders view dispatch assignments" on public.dispatch_assignments
  for select to authenticated using (public.current_user_role() in ('CONTROL_ROOM', 'AMBULANCE'));

create policy "Hospital-scoped acceptances" on public.hospital_acceptances
  for select to authenticated using (
    public.current_user_role() in ('CONTROL_ROOM', 'AMBULANCE')
    or (public.current_user_role() = 'HOSPITAL' and hospital_id = public.current_user_hospital_id())
  );

create policy "Hospital-scoped scheme packets" on public.scheme_packets
  for select to authenticated using (
    public.current_user_role() = 'CONTROL_ROOM'
    or (public.current_user_role() = 'HOSPITAL' and hospital_id = public.current_user_hospital_id())
  );

create policy "Hospital-scoped trauma passports" on public.trauma_passports
  for select to authenticated using (
    public.current_user_role() in ('CONTROL_ROOM', 'AMBULANCE')
    or (public.current_user_role() = 'HOSPITAL' and (
      imported_by_hospital_id = public.current_user_hospital_id()
      or exists (select 1 from public.incidents i where i.id = incident_id and i.assigned_hospital_id = public.current_user_hospital_id())
    ))
  );

create policy "Control & Ambulance view emergency messages" on public.emergency_messages
  for select to authenticated using (public.current_user_role() in ('CONTROL_ROOM', 'AMBULANCE', 'HOSPITAL'));

create policy "Responders view response resources" on public.response_resources
  for select to authenticated using (public.current_user_role() in ('CONTROL_ROOM', 'AMBULANCE'));

create policy "Append-only audit log read" on public.audit_logs
  for select to authenticated using (
    public.current_user_role() = 'CONTROL_ROOM'
    or (public.current_user_role() = 'HOSPITAL' and hospital_id = public.current_user_hospital_id())
  );

create policy "Role-targeted notifications" on public.notification_events
  for select to authenticated using (
    target_role = 'ALL'
    or target_role = public.current_user_role()
    or (target_hospital_id is not null and target_hospital_id = public.current_user_hospital_id())
    or (target_ambulance_id is not null and target_ambulance_id = public.current_user_ambulance_id())
  );

-- Supabase Realtime Publication (Single Source of Truth)
alter publication supabase_realtime add table
  public.incidents,
  public.ambulances,
  public.hospitals,
  public.hospital_resources,
  public.dispatch_assignments,
  public.hospital_acceptances,
  public.vital_observations,
  public.response_resources,
  public.notification_events;

-- Storage bucket for crash scene photos / e-PCR exports
insert into storage.buckets (id, name, public)
values ('incident-media', 'incident-media', false)
on conflict (id) do nothing;
