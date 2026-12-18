-- ============================================================
-- Actualització per permetre més de 3 missions per comensal (fins a 10)
-- SENSE canviar els codis QR ja impresos.
-- Executa aquest script al SQL Editor de Supabase (Run).
-- ============================================================

-- 1. Ampliar la restricció de slot_index de (1..3) a (1..10)
alter table public.assignments
  drop constraint if exists assignments_slot_index_check;

alter table public.assignments
  add constraint assignments_slot_index_check check (slot_index >= 1 and slot_index <= 10);

-- 2. Desar el nombre de missions per comensal a game_settings
alter table public.game_settings
  add column if not exists missions_per_player integer not null default 3;

alter table public.game_settings
  drop constraint if exists game_settings_missions_per_player_check;

alter table public.game_settings
  add constraint game_settings_missions_per_player_check check (missions_per_player >= 1 and missions_per_player <= 10);

-- 3. Actualitzar funcions RPC perquè reflecteixin missions_per_player i compleixin WHERE obligatori
create or replace function public.admin_dashboard(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings jsonb;
  v_missions jsonb;
  v_players jsonb;
begin
  perform public._assert_admin(p_pin);

  select jsonb_build_object(
    'target_percent', target_percent,
    'surprise_text', surprise_text,
    'missions_per_player', missions_per_player,
    'updated_at', updated_at
  )
  into v_settings
  from public.game_settings
  where id = 1;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', m.id,
        'title', m.title,
        'repeat_count', m.repeat_count,
        'active', m.active,
        'created_at', m.created_at
      )
      order by m.id
    ),
    '[]'::jsonb
  )
  into v_missions
  from public.missions m;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'seat_number', p.seat_number,
        'token', p.token,
        'alias', p.alias,
        'accepted_rules', p.accepted_rules,
        'last_seen_at', p.last_seen_at,
        'assignments', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'id', a.id,
              'slot_index', a.slot_index,
              'mission_id', a.mission_id,
              'mission_text', a.mission_text,
              'completed', a.completed,
              'completed_at', a.completed_at
            )
            order by a.slot_index
          )
          from public.assignments a
          where a.player_id = p.id
        ), '[]'::jsonb)
      )
      order by p.seat_number
    ),
    '[]'::jsonb
  )
  into v_players
  from public.players p;

  return jsonb_build_object(
    'settings', v_settings,
    'missions', v_missions,
    'players', v_players,
    'global', public._build_global_stats()
  );
end;
$$;

create or replace function public.admin_apply_distribution(
  p_pin text,
  p_items jsonb,
  p_reset_completed boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_max_slot integer;
begin
  perform public._assert_admin(p_pin);

  select coalesce(max((elem->>'slot_index')::integer), 3)
    into v_max_slot
    from jsonb_array_elements(p_items) as elem;

  v_max_slot := greatest(1, least(10, v_max_slot));

  update public.game_settings
     set missions_per_player = v_max_slot,
         updated_at = now()
   where id = 1;

  if coalesce(p_reset_completed, true) then
    delete from public.assignments where id is not null;
    for v_item in select * from jsonb_array_elements(p_items)
    loop
      insert into public.assignments (player_id, mission_id, mission_text, slot_index, completed, completed_at)
      values (
        (v_item->>'player_id')::integer,
        nullif(v_item->>'mission_id', '')::integer,
        v_item->>'mission_text',
        (v_item->>'slot_index')::integer,
        false,
        null
      );
    end loop;
  else
    delete from public.assignments where slot_index > v_max_slot;
    for v_item in select * from jsonb_array_elements(p_items)
    loop
      insert into public.assignments (player_id, mission_id, mission_text, slot_index, completed, completed_at)
      values (
        (v_item->>'player_id')::integer,
        nullif(v_item->>'mission_id', '')::integer,
        v_item->>'mission_text',
        (v_item->>'slot_index')::integer,
        false,
        null
      )
      on conflict (player_id, slot_index) do update
        set mission_id = excluded.mission_id,
            mission_text = excluded.mission_text,
            completed = case
              when public.assignments.mission_id is not distinct from excluded.mission_id
              then public.assignments.completed
              else false
            end,
            completed_at = case
              when public.assignments.mission_id is not distinct from excluded.mission_id
              then public.assignments.completed_at
              else null
            end;
    end loop;
  end if;

  return public.admin_dashboard(p_pin);
end;
$$;

create or replace function public.admin_reset_progress(
  p_pin text,
  p_clear_aliases boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._assert_admin(p_pin);
  update public.assignments
     set completed = false,
         completed_at = null
   where id is not null;

  if coalesce(p_clear_aliases, false) then
    update public.players
       set alias = null,
           accepted_rules = false,
           last_seen_at = null
     where id is not null;
  end if;

  return public.admin_dashboard(p_pin);
end;
$$;

drop function if exists public.admin_update_settings(text, integer, text, text);

create or replace function public.admin_update_settings(
  p_pin text,
  p_target_percent integer,
  p_surprise_text text,
  p_new_pin text default null,
  p_missions_per_player integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next_pin text;
begin
  perform public._assert_admin(p_pin);

  update public.game_settings
     set target_percent = greatest(1, least(100, coalesce(p_target_percent, 95))),
         surprise_text = coalesce(nullif(trim(p_surprise_text), ''), surprise_text),
         missions_per_player = greatest(1, least(10, coalesce(p_missions_per_player, missions_per_player))),
         updated_at = now()
   where id = 1;

  v_next_pin := trim(coalesce(p_new_pin, ''));
  if v_next_pin <> '' then
    update public.admin_secrets
       set admin_pin = v_next_pin
     where id = 1;
  end if;

  return public.admin_dashboard(coalesce(nullif(v_next_pin, ''), p_pin));
end;
$$;

grant execute on function public.admin_update_settings(text, integer, text, text, integer) to anon, authenticated;
