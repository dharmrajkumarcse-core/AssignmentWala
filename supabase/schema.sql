-- ============================================================================
-- AssignmentWala (AW) — Supabase Free Tier Schema & Row-Level Security (RLS)
-- Run in Supabase SQL Editor when moving from local MVP to Supabase cloud.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. User profiles linked to Supabase Auth
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 80),
  role text not null default 'student' check (role in ('student', 'admin')),
  education_level text not null default 'undergraduate' check (
    education_level in ('school_6_8', 'school_9_10', 'school_11_12', 'btech', 'undergraduate', 'diploma', 'other')
  ),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Helper function to check admin role without recursive RLS loops
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

create policy "Users can insert own student profile"
  on public.profiles for insert
  with check (auth.uid() = id and role = 'student');

create policy "Users can update own non-role fields"
  on public.profiles for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
  );

-- 2. Assignment Guidance Requests
create table if not exists public.assignment_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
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
  study_outline text,
  mentor_notes text default '',
  attachment_path text,
  attachment_name text,
  attachment_size integer check (attachment_size is null or (attachment_size > 0 and attachment_size <= 5242880)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.assignment_requests enable row level security;

create policy "Students view own requests and admins view all"
  on public.assignment_requests for select
  using (auth.uid() = student_id or public.is_admin());

create policy "Students create own requests as submitted"
  on public.assignment_requests for insert
  with check (
    auth.uid() = student_id
    and status = 'submitted'
    and coalesce(mentor_notes, '') = ''
  );

create policy "Admins review and update requests"
  on public.assignment_requests for update
  using (public.is_admin())
  with check (public.is_admin());

-- 3. Private Storage Bucket for Student Attachments (5 MB max, safe MIME list)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'assignment-attachments',
  'assignment-attachments',
  false,
  5242880,
  array[
    'application/pdf',
    'text/plain',
    'image/png',
    'image/jpeg',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do nothing;

create policy "Students upload only inside their own user folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'assignment-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Students read own files and admins read all files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'assignment-attachments'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

-- 4. Open Study Chat with server-side 30-second cooldown
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references public.profiles (id) on delete set null,
  author_name text not null check (char_length(author_name) between 2 and 30),
  author_role text not null default 'student' check (author_role in ('student', 'admin', 'guest')),
  topic text not null default 'General Study' check (char_length(topic) between 2 and 40),
  message text not null check (char_length(message) between 2 and 500),
  created_at timestamptz not null default now()
);

alter table public.chat_messages enable row level security;

create policy "Anyone can read open study chat"
  on public.chat_messages for select
  using (true);

create policy "Authenticated users post with 30s cooldown"
  on public.chat_messages for insert
  to authenticated
  with check (
    auth.uid() = author_id
    and not exists (
      select 1 from public.chat_messages m
      where m.author_id = auth.uid()
        and m.created_at > now() - interval '30 seconds'
    )
  );

create policy "Admins can delete chat messages"
  on public.chat_messages for delete
  to authenticated
  using (public.is_admin());

