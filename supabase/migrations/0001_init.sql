-- BranchOff cloud schema. Run in the Supabase SQL editor (or `supabase db push`).
-- Isolation: every table has row-level security; a row is visible/writable only when user_id = auth.uid().
-- user_id is filled by the database from the caller's session, so the client never chooses it.

create table public.profiles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  avatar_url   text,
  settings     jsonb not null default '{}'::jsonb,   -- includes sync consent: {"sync":"off|structure|content"}
  created_at   timestamptz not null default now()
);

create table public.branches (
  id               uuid primary key,                 -- client-generated (idempotent upserts, no duplicates)
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  parent_id        uuid,
  name             text not null check (char_length(name) between 1 and 200),
  description      text check (char_length(description) <= 600),
  conversation_url text not null,                    -- original conversation reference (not a credential)
  status           text not null check (status in ('active', 'merged', 'archived')),
  chat_url         text,                             -- ChatGPT conversation reference
  chat_id          text,
  session_state    text,
  anchor_text      text,                             -- consent-gated: only uploaded when content sync is on
  hidden_context   text,                             -- consent-gated
  rev              integer not null default 1,       -- optimistic concurrency
  created_at       timestamptz not null,
  updated_at       timestamptz not null,
  deleted_at       timestamptz                       -- tombstone, so deletes propagate between devices
);

create table public.messages (
  id         uuid primary key,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  branch_id  uuid not null references public.branches (id) on delete cascade,
  role       text not null check (role in ('user', 'assistant')),
  body       text not null check (char_length(body) <= 100000),   -- consent-gated
  shown      text,
  position   integer not null,
  source     text not null default 'local',
  created_at timestamptz not null,
  deleted_at timestamptz
);

create index branches_user_idx on public.branches (user_id, updated_at);
create index messages_branch_idx on public.messages (branch_id, position);

alter table public.profiles enable row level security;
alter table public.branches enable row level security;
alter table public.messages enable row level security;

create policy profiles_own on public.profiles for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy branches_own on public.branches for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- a message must belong to a branch of the same user
create policy messages_own on public.messages for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.branches b where b.id = branch_id and b.user_id = auth.uid()));

-- Optimistic concurrency: an update must carry the rev it was based on; the server bumps it.
create function public.branches_rev() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if new.rev is distinct from old.rev then
      raise exception 'rev_conflict' using errcode = '40001';
    end if;
    new.rev := old.rev + 1;
  end if;
  return new;
end $$;
create trigger branches_rev before update on public.branches for each row execute function public.branches_rev();

-- A profile row is created with every new auth user.
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id, display_name, avatar_url)
  values (new.id,
          coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
          new.raw_user_meta_data ->> 'avatar_url')
  on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Account deletion: the signed-in user deletes their own auth user; everything cascades.
create function public.delete_my_account() returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
