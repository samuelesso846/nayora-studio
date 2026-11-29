-- NAYORA Studio — secure public brief intake
-- Apply this migration in the Supabase SQL Editor before deploying submit-brief.

create table if not exists public.brief_requests (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default ('NYR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  service text not null check (service in ('contenus', 'donnees', 'sites')),
  service_detail text not null check (char_length(service_detail) between 1 and 160),
  name text not null check (char_length(name) between 2 and 120),
  email text not null check (char_length(email) between 5 and 254),
  message text not null check (char_length(message) between 10 and 4000),
  consent boolean not null default false check (consent = true),
  status text not null default 'received' check (status in ('received', 'to_qualify', 'quote_sent', 'accepted', 'in_production', 'delivered', 'declined')),
  source text not null default 'website',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists brief_requests_created_at_idx on public.brief_requests (created_at desc);
create index if not exists brief_requests_status_idx on public.brief_requests (status, created_at desc);

alter table public.brief_requests enable row level security;
revoke all on table public.brief_requests from anon, authenticated;
-- No anon/authenticated policies are intentionally created. Only the Edge Function's
-- server-side service_role can insert/read these records.

create table if not exists public.intake_rate_limits (
  ip_hash text not null,
  bucket timestamptz not null,
  request_count integer not null default 0 check (request_count >= 0),
  primary key (ip_hash, bucket)
);
alter table public.intake_rate_limits enable row level security;
revoke all on table public.intake_rate_limits from anon, authenticated;

create or replace function public.consume_intake_rate_limit(
  p_ip_hash text,
  p_bucket timestamptz,
  p_limit integer default 5
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  current_count integer;
begin
  insert into public.intake_rate_limits (ip_hash, bucket, request_count)
  values (p_ip_hash, p_bucket, 1)
  on conflict (ip_hash, bucket)
  do update set request_count = public.intake_rate_limits.request_count + 1
  returning request_count into current_count;

  return current_count <= greatest(1, least(p_limit, 20));
end;
$$;

revoke all on function public.consume_intake_rate_limit(text, timestamptz, integer) from public, anon, authenticated;
grant execute on function public.consume_intake_rate_limit(text, timestamptz, integer) to service_role;

-- Keep the rate-limit table bounded; run this manually or schedule it later.
-- delete from public.intake_rate_limits where bucket < now() - interval '2 days';
