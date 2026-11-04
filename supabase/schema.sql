-- TuneRoom database setup
-- Run this entire file in Supabase Dashboard > SQL Editor.

create table if not exists public.rooms (
  id text primary key,
  current_video_id text,
  current_video_title text,
  playback_state text not null default 'paused',
  current_time double precision not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.queue_items (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references public.rooms(id) on delete cascade,
  video_id text not null,
  title text not null,
  thumbnail text,
  added_by text,
  created_at timestamptz not null default now()
);

create index if not exists queue_items_room_created_idx
  on public.queue_items(room_id, created_at);

alter table public.rooms enable row level security;
alter table public.queue_items enable row level security;

-- MVP access model: anyone with the room code can read/write that room.
-- Do not store private information in rooms. Add authentication/rate limits before
-- using this for a large public audience.
drop policy if exists "rooms are publicly readable" on public.rooms;
create policy "rooms are publicly readable" on public.rooms
  for select to anon, authenticated using (true);
drop policy if exists "rooms can be created by guests" on public.rooms;
create policy "rooms can be created by guests" on public.rooms
  for insert to anon, authenticated with check (true);
drop policy if exists "rooms can be updated by guests" on public.rooms;
create policy "rooms can be updated by guests" on public.rooms
  for update to anon, authenticated using (true) with check (true);

drop policy if exists "queue is publicly readable" on public.queue_items;
create policy "queue is publicly readable" on public.queue_items
  for select to anon, authenticated using (true);
drop policy if exists "guests can add queue items" on public.queue_items;
create policy "guests can add queue items" on public.queue_items
  for insert to anon, authenticated with check (true);
drop policy if exists "guests can remove queue items" on public.queue_items;
create policy "guests can remove queue items" on public.queue_items
  for delete to anon, authenticated using (true);

-- Enable realtime updates for room state and queue changes.
do $$
begin
  alter publication supabase_realtime add table public.rooms;
exception when duplicate_object then null;
when undefined_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.queue_items;
exception when duplicate_object then null;
when undefined_object then null;
end $$;
