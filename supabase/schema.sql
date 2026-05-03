-- AI Interviewer Agent — run in Supabase SQL Editor or via migration

create extension if not exists "pgcrypto";

create table if not exists public.interview_sessions (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'active'
    check (status in ('active', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  evaluation_json jsonb,
  agent_state_json jsonb,
  job_description text,
  resume_text text
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.interview_sessions (id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists messages_session_id_idx on public.messages (session_id);
create index if not exists messages_session_created_idx on public.messages (session_id, created_at);

alter table public.interview_sessions enable row level security;
alter table public.messages enable row level security;

-- RLS on with no permissive policies: only roles that bypass RLS (e.g. service_role from API routes)
-- can access rows. Add policies here if you introduce Supabase Auth and client-side reads/writes.
