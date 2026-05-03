-- Run once if you already created interview_sessions without these columns.

alter table public.interview_sessions
  add column if not exists job_description text;

alter table public.interview_sessions
  add column if not exists resume_text text;
