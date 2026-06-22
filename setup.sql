-- LIVE BASKETBALL DRAFT - SUPABASE SETUP
-- Run this entire file in the Supabase SQL Editor once.
-- Default commissioner password: change-me-now
-- Change it in the final section before running, or call admin_change_password later.

create extension if not exists pgcrypto;

create table if not exists public.draft_settings (
  id bigint primary key default 1 check (id = 1),
  draft_name text not null default '2026 Basketball Draft',
  status text not null default 'setup' check (status in ('setup','live','paused','complete')),
  current_pick_number integer not null default 1,
  timer_duration integer not null default 120 check (timer_duration between 10 and 3600),
  timer_end_at timestamptz,
  timer_paused_remaining integer,
  updated_at timestamptz not null default now()
);

create table if not exists public.draft_secrets (
  id bigint primary key references public.draft_settings(id) on delete cascade,
  commissioner_password_hash text not null
);

create table if not exists public.teams (
  id bigint generated always as identity primary key,
  name text not null,
  abbreviation text not null,
  logo_url text not null default '',
  display_order integer not null,
  created_at timestamptz not null default now()
);

create table if not exists public.team_secrets (
  team_id bigint primary key references public.teams(id) on delete cascade,
  access_code_hash text not null
);

create table if not exists public.players (
  id bigint generated always as identity primary key,
  name text not null,
  position text not null default '',
  school text not null default '',
  height text not null default '',
  weight text not null default '',
  photo_url text not null default '',
  drafted boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.picks (
  id bigint generated always as identity primary key,
  round_number integer not null,
  pick_number integer not null unique,
  team_id bigint not null references public.teams(id) on delete cascade,
  player_id bigint references public.players(id),
  status text not null default 'pending' check (status in ('pending','selected')),
  selected_at timestamptz
);

insert into public.draft_settings (id) values (1) on conflict (id) do nothing;
insert into public.draft_secrets (id, commissioner_password_hash)
values (1, crypt('change-me-now', gen_salt('bf')))
on conflict (id) do nothing;

alter table public.draft_settings enable row level security;
alter table public.draft_secrets enable row level security;
alter table public.teams enable row level security;
alter table public.team_secrets enable row level security;
alter table public.players enable row level security;
alter table public.picks enable row level security;

grant usage on schema public to anon;
grant select on public.draft_settings, public.teams, public.players, public.picks to anon;

-- Public read-only information used by the three pages.
drop policy if exists "public read draft settings" on public.draft_settings;
create policy "public read draft settings" on public.draft_settings for select to anon using (true);
drop policy if exists "public read teams" on public.teams;
create policy "public read teams" on public.teams for select to anon using (true);
drop policy if exists "public read players" on public.players;
create policy "public read players" on public.players for select to anon using (true);
drop policy if exists "public read picks" on public.picks;
create policy "public read picks" on public.picks for select to anon using (true);

create or replace function public.is_valid_admin_password(p_password text)
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1 from public.draft_secrets
    where id = 1 and commissioner_password_hash = crypt(p_password, commissioner_password_hash)
  );
$$;

create or replace function public.require_admin(p_password text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_valid_admin_password(p_password) then
    raise exception 'Incorrect commissioner password.';
  end if;
end;
$$;

create or replace function public.validate_team_code(p_team_id bigint, p_access_code text)
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1 from public.team_secrets
    where team_id = p_team_id and access_code_hash = crypt(p_access_code, access_code_hash)
  );
$$;

create or replace function public.admin_change_password(p_old_password text, p_new_password text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin(p_old_password);
  if length(p_new_password) < 8 then raise exception 'New password must be at least 8 characters.'; end if;
  update public.draft_secrets set commissioner_password_hash = crypt(p_new_password, gen_salt('bf')) where id = 1;
end;
$$;

create or replace function public.admin_add_team(p_password text, p_name text, p_abbreviation text, p_logo_url text, p_access_code text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  perform public.require_admin(p_password);
  if length(trim(p_name)) = 0 or length(trim(p_abbreviation)) = 0 or length(trim(p_access_code)) < 4 then
    raise exception 'Team name, abbreviation, and a 4+ character access code are required.';
  end if;
  insert into public.teams(name, abbreviation, logo_url, display_order)
  values(trim(p_name), upper(trim(p_abbreviation)), coalesce(trim(p_logo_url),''), coalesce((select max(display_order)+1 from public.teams),1))
  returning id into v_id;
  insert into public.team_secrets(team_id, access_code_hash) values(v_id, crypt(p_access_code, gen_salt('bf')));
  return v_id;
end;
$$;

create or replace function public.admin_move_team(p_password text, p_team_id bigint, p_direction text)
returns void language plpgsql security definer set search_path = public as $$
declare v_current integer; v_swap_id bigint; v_swap_order integer;
begin
  perform public.require_admin(p_password);
  select display_order into v_current from public.teams where id=p_team_id;
  if p_direction='up' then
    select id,display_order into v_swap_id,v_swap_order from public.teams where display_order < v_current order by display_order desc limit 1;
  else
    select id,display_order into v_swap_id,v_swap_order from public.teams where display_order > v_current order by display_order asc limit 1;
  end if;
  if v_swap_id is not null then
    update public.teams set display_order=-1 where id=p_team_id;
    update public.teams set display_order=v_current where id=v_swap_id;
    update public.teams set display_order=v_swap_order where id=p_team_id;
  end if;
end;
$$;

create or replace function public.admin_delete_team(p_password text, p_team_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin(p_password);
  delete from public.teams where id=p_team_id;
  with ordered as (select id,row_number() over(order by display_order,id) rn from public.teams)
  update public.teams t set display_order=o.rn from ordered o where t.id=o.id;
end;
$$;

create or replace function public.admin_add_player(p_password text, p_name text, p_position text, p_school text, p_height text, p_weight text, p_photo_url text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  perform public.require_admin(p_password);
  if length(trim(p_name))=0 then raise exception 'Player name is required.'; end if;
  insert into public.players(name,position,school,height,weight,photo_url)
  values(trim(p_name),coalesce(trim(p_position),''),coalesce(trim(p_school),''),coalesce(trim(p_height),''),coalesce(trim(p_weight),''),coalesce(trim(p_photo_url),''))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.admin_delete_player(p_password text, p_player_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin(p_password);
  if exists(select 1 from public.picks where player_id=p_player_id) then raise exception 'Undo that player''s pick before deleting the player.'; end if;
  delete from public.players where id=p_player_id;
end;
$$;

create or replace function public.admin_generate_order(p_password text, p_rounds integer, p_snake boolean)
returns void language plpgsql security definer set search_path = public as $$
declare r integer; rec record; v_pick integer:=1;
begin
  perform public.require_admin(p_password);
  if p_rounds < 1 or p_rounds > 20 then raise exception 'Rounds must be between 1 and 20.'; end if;
  if not exists(select 1 from public.teams) then raise exception 'Add at least one team first.'; end if;
  delete from public.picks;
  update public.players set drafted=false;
  for r in 1..p_rounds loop
    if p_snake and mod(r,2)=0 then
      for rec in select id from public.teams order by display_order desc loop
        insert into public.picks(round_number,pick_number,team_id) values(r,v_pick,rec.id); v_pick:=v_pick+1;
      end loop;
    else
      for rec in select id from public.teams order by display_order asc loop
        insert into public.picks(round_number,pick_number,team_id) values(r,v_pick,rec.id); v_pick:=v_pick+1;
      end loop;
    end if;
  end loop;
  update public.draft_settings set status='setup',current_pick_number=1,timer_end_at=null,timer_paused_remaining=null,updated_at=now() where id=1;
end;
$$;

create or replace function public.admin_clear_order(p_password text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin(p_password);
  delete from public.picks; update public.players set drafted=false;
  update public.draft_settings set status='setup',current_pick_number=1,timer_end_at=null,timer_paused_remaining=null,updated_at=now() where id=1;
end;
$$;

create or replace function public.admin_set_timer_duration(p_password text, p_seconds integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin(p_password);
  if p_seconds < 10 or p_seconds > 3600 then raise exception 'Timer must be between 10 and 3600 seconds.'; end if;
  update public.draft_settings set timer_duration=p_seconds, timer_paused_remaining=case when status='paused' then p_seconds else timer_paused_remaining end, updated_at=now() where id=1;
end;
$$;

create or replace function public.admin_start_draft(p_password text)
returns void language plpgsql security definer set search_path = public as $$
declare v_first integer;
begin
  perform public.require_admin(p_password);
  select min(pick_number) into v_first from public.picks where player_id is null;
  if v_first is null then raise exception 'Generate a draft order first.'; end if;
  update public.draft_settings set status='live',current_pick_number=v_first,timer_end_at=now()+make_interval(secs=>timer_duration),timer_paused_remaining=null,updated_at=now() where id=1;
end;
$$;

create or replace function public.admin_pause_draft(p_password text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin(p_password);
  update public.draft_settings set status='paused',timer_paused_remaining=greatest(0,ceil(extract(epoch from (coalesce(timer_end_at,now())-now())))::integer),timer_end_at=null,updated_at=now() where id=1;
end;
$$;

create or replace function public.admin_resume_draft(p_password text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin(p_password);
  update public.draft_settings set status='live',timer_end_at=now()+make_interval(secs=>coalesce(timer_paused_remaining,timer_duration)),timer_paused_remaining=null,updated_at=now() where id=1;
end;
$$;

create or replace function public.admin_reset_timer(p_password text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin(p_password);
  update public.draft_settings set timer_end_at=case when status='live' then now()+make_interval(secs=>timer_duration) else null end,timer_paused_remaining=case when status='paused' then timer_duration else timer_paused_remaining end,updated_at=now() where id=1;
end;
$$;

create or replace function public.complete_current_pick(p_player_id bigint, p_expected_team_id bigint default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_pick public.picks%rowtype; v_next integer; v_duration integer;
begin
  select p.* into v_pick from public.picks p join public.draft_settings s on s.current_pick_number=p.pick_number where s.id=1 for update;
  if v_pick.id is null then raise exception 'There is no current pick.'; end if;
  if v_pick.player_id is not null then raise exception 'This pick is already complete.'; end if;
  if p_expected_team_id is not null and v_pick.team_id <> p_expected_team_id then raise exception 'This team is not on the clock.'; end if;
  if exists(select 1 from public.players where id=p_player_id and drafted=true) then raise exception 'That player is no longer available.'; end if;
  if not exists(select 1 from public.players where id=p_player_id) then raise exception 'Player not found.'; end if;
  update public.players set drafted=true where id=p_player_id;
  update public.picks set player_id=p_player_id,status='selected',selected_at=now() where id=v_pick.id;
  select min(pick_number) into v_next from public.picks where pick_number>v_pick.pick_number and player_id is null;
  select timer_duration into v_duration from public.draft_settings where id=1;
  if v_next is null then
    update public.draft_settings set status='complete',timer_end_at=null,timer_paused_remaining=null,updated_at=now() where id=1;
  else
    update public.draft_settings set status='live',current_pick_number=v_next,timer_end_at=now()+make_interval(secs=>v_duration),timer_paused_remaining=null,updated_at=now() where id=1;
  end if;
end;
$$;

create or replace function public.admin_make_pick(p_password text, p_player_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin perform public.require_admin(p_password); perform public.complete_current_pick(p_player_id,null); end;
$$;

create or replace function public.team_make_pick(p_team_id bigint, p_access_code text, p_player_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.validate_team_code(p_team_id,p_access_code) then raise exception 'Incorrect team access code.'; end if;
  if (select status from public.draft_settings where id=1) <> 'live' then raise exception 'The draft is not currently live.'; end if;
  perform public.complete_current_pick(p_player_id,p_team_id);
end;
$$;

create or replace function public.admin_undo_last_pick(p_password text)
returns void language plpgsql security definer set search_path = public as $$
declare v_pick public.picks%rowtype; v_duration integer;
begin
  perform public.require_admin(p_password);
  select * into v_pick from public.picks where player_id is not null order by selected_at desc nulls last limit 1 for update;
  if v_pick.id is null then raise exception 'There is no pick to undo.'; end if;
  update public.players set drafted=false where id=v_pick.player_id;
  update public.picks set player_id=null,status='pending',selected_at=null where id=v_pick.id;
  select timer_duration into v_duration from public.draft_settings where id=1;
  update public.draft_settings set status='paused',current_pick_number=v_pick.pick_number,timer_end_at=null,timer_paused_remaining=v_duration,updated_at=now() where id=1;
end;
$$;

create or replace function public.admin_reset_draft(p_password text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin(p_password);
  update public.players set drafted=false;
  update public.picks set player_id=null,status='pending',selected_at=null;
  update public.draft_settings set status='setup',current_pick_number=coalesce((select min(pick_number) from public.picks),1),timer_end_at=null,timer_paused_remaining=null,updated_at=now() where id=1;
end;
$$;

-- Lock down internal helpers and allow only the intended browser RPC functions.
revoke all on function public.require_admin(text) from public, anon;
revoke all on function public.complete_current_pick(bigint,bigint) from public, anon;
revoke all on function public.is_valid_admin_password(text) from public, anon;

grant execute on function public.validate_team_code(bigint,text) to anon;
grant execute on function public.admin_change_password(text,text) to anon;
grant execute on function public.admin_add_team(text,text,text,text,text) to anon;
grant execute on function public.admin_move_team(text,bigint,text) to anon;
grant execute on function public.admin_delete_team(text,bigint) to anon;
grant execute on function public.admin_add_player(text,text,text,text,text,text,text) to anon;
grant execute on function public.admin_delete_player(text,bigint) to anon;
grant execute on function public.admin_generate_order(text,integer,boolean) to anon;
grant execute on function public.admin_clear_order(text) to anon;
grant execute on function public.admin_set_timer_duration(text,integer) to anon;
grant execute on function public.admin_start_draft(text) to anon;
grant execute on function public.admin_pause_draft(text) to anon;
grant execute on function public.admin_resume_draft(text) to anon;
grant execute on function public.admin_reset_timer(text) to anon;
grant execute on function public.admin_make_pick(text,bigint) to anon;
grant execute on function public.admin_undo_last_pick(text) to anon;
grant execute on function public.admin_reset_draft(text) to anon;
grant execute on function public.team_make_pick(bigint,text,bigint) to anon;

-- Turn on Realtime for these tables in Supabase Dashboard:
-- Database > Replication > add draft_settings, teams, players, and picks.
