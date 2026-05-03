-- Per-session agent memory: rubric rollups + turn log for steering and final report context.
alter table public.interview_sessions
  add column if not exists agent_state_json jsonb;

comment on column public.interview_sessions.agent_state_json is
  'Zara-style agent state: skill EMAs, weak areas, last rubric scores, recent turn summaries for evaluator.';
