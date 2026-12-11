-- ============================================================================
-- AssignmentWala (AW) — Supabase Free Tier Schema & Private Storage
-- Run this SQL once in Supabase Dashboard -> SQL Editor before deploying.
-- All tables enable RLS with no public anon policies: traffic routes through
-- the AssignmentWala server (/api/*) using SUPABASE_SERVICE_ROLE_KEY.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Users (students & admin mentors)
create table if not exists public.aw_users (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  email text not null unique check (char_length(email) <= 120),
  password_hash text not null,
  role text not null default 'student' check (role in ('student', 'admin')),
  education_level text not null default 'undergraduate' check (
    education_level in ('school_6_8', 'school_9_10', 'school_11_12', 'btech', 'undergraduate', 'diploma', 'other')
  ),
  created_at timestamptz not null default now()
);

alter table public.aw_users enable row level security;

-- 2. Assignment Guidance Requests
create table if not exists public.aw_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.aw_users (id) on delete cascade,
  student_name text not null,
  student_email text not null,
  title text not null check (char_length(title) between 5 and 120),
  subject text not null check (char_length(subject) between 2 and 60),
  education_level text not null check (
    education_level in ('school_6_8', 'school_9_10', 'school_11_12', 'btech', 'undergraduate', 'diploma', 'other')
  ),
  instructions text not null check (char_length(instructions) between 20 and 4000),
  deadline timestamptz not null,
  status text not null default 'submitted' check (
    status in ('submitted', 'in_review', 'needs_clarification', 'guidance_ready', 'completed')
  ),
  study_outline text default '',
  mentor_notes text default '',
  reviewed_by text,
  attachment_original_name text,
  attachment_stored_name text,
  attachment_mime_type text,
  attachment_size integer check (attachment_size is null or (attachment_size > 0 and attachment_size <= 5242880)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_aw_requests_student_id on public.aw_requests (student_id, created_at desc);
alter table public.aw_requests enable row level security;

-- 3. Community Messages (Open Study Chat with 30-second cooldown)
create table if not exists public.aw_chat_messages (
  id uuid primary key default gen_random_uuid(),
  author_id text not null,
  author_name text not null check (char_length(author_name) between 2 and 30),
  author_role text not null default 'guest' check (author_role in ('student', 'admin', 'guest')),
  topic text not null default 'General Study' check (char_length(topic) between 2 and 40),
  message text not null check (char_length(message) between 2 and 500),
  created_at timestamptz not null default now()
);

create index if not exists idx_aw_chat_author_created on public.aw_chat_messages (author_id, created_at desc);
alter table public.aw_chat_messages enable row level security;

-- 4. B.Tech Coding Lab Saved Attempts
create table if not exists public.aw_practice_attempts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.aw_users (id) on delete cascade,
  problem_id text not null,
  language text not null check (language in ('javascript', 'python', 'cpp')),
  code text not null check (char_length(code) between 5 and 10000),
  passed_count integer not null check (passed_count >= 0),
  total_count integer not null check (total_count > 0),
  solved boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (student_id, problem_id)
);

alter table public.aw_practice_attempts enable row level security;

-- 5. Private Storage Bucket for Student Attachments (4 MB safe for Vercel serverless)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'assignment-attachments',
  'assignment-attachments',
  false,
  4194304,
  array[
    'application/pdf',
    'text/plain',
    'image/png',
    'image/jpeg',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do nothing;
