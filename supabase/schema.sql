-- ============================================================
-- Joc del Sopar de Nadal - Esquema i dades inicials (Supabase)
-- Executa aquest script sencer al SQL Editor de Supabase.
-- ============================================================

create table if not exists public.game_settings (
  id integer primary key check (id = 1),
  target_percent integer not null default 95 check (target_percent >= 1 and target_percent <= 100),
  missions_per_player integer not null default 3 check (missions_per_player >= 1 and missions_per_player <= 10),
  surprise_text text not null default 'Enhorabona! El cambrer us convida a una ronda de xupitos!!!',
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_secrets (
  id integer primary key check (id = 1),
  admin_pin text not null default '2026'
);

create table if not exists public.missions (
  id serial primary key,
  title text not null,
  repeat_count integer not null default 0 check (repeat_count >= 0 and repeat_count <= 10),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.players (
  id serial primary key,
  seat_number integer not null unique check (seat_number >= 1 and seat_number <= 10),
  token text not null unique,
  alias text,
  accepted_rules boolean not null default false,
  last_seen_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.assignments (
  id serial primary key,
  player_id integer not null references public.players(id) on delete cascade,
  mission_id integer references public.missions(id) on delete set null,
  mission_text text not null,
  slot_index integer not null check (slot_index >= 1 and slot_index <= 10),
  completed boolean not null default false,
  completed_at timestamptz,
  unique (player_id, slot_index)
);

-- Activem RLS i bloquejem l'accés directe des del client anònim.
-- Totes les lectures i escriptures passen per funcions RPC SECURITY DEFINER.
alter table public.game_settings enable row level security;
alter table public.admin_secrets enable row level security;
alter table public.missions enable row level security;
alter table public.players enable row level security;
alter table public.assignments enable row level security;

-- ============================================================
-- Funcions internes i públiques (RPC)
-- ============================================================

create or replace function public._build_global_stats()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_completed integer;
  v_total integer;
  v_percent numeric;
  v_target integer;
  v_surprise text;
begin
  select count(*) filter (where completed), count(*)
    into v_completed, v_total
    from public.assignments;

  select target_percent, surprise_text
    into v_target, v_surprise
    from public.game_settings
    where id = 1;

  v_target := coalesce(v_target, 95);
  v_surprise := coalesce(v_surprise, 'Enhorabona! El cambrer us convida a una ronda de xupitos!!!');

  if v_total > 0 then
    v_percent := round((v_completed::numeric * 100.0) / v_total::numeric, 1);
  else
    v_percent := 0;
  end if;

  return jsonb_build_object(
    'completed', v_completed,
    'total', v_total,
    'percent', v_percent,
    'target_percent', v_target,
    'unlocked', (v_total > 0 and ((v_completed::numeric * 100.0) / v_total::numeric) >= v_target),
    'surprise_text', v_surprise
  );
end;
$$;

create or replace function public.get_player_state(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_player public.players%rowtype;
  v_assignments jsonb;
begin
  select * into v_player
    from public.players
    where token = trim(coalesce(p_token, ''));

  if not found then
    return jsonb_build_object('found', false);
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'slot_index', a.slot_index,
        'mission_id', a.mission_id,
        'mission_text', a.mission_text,
        'completed', a.completed,
        'completed_at', a.completed_at
      )
      order by a.slot_index
    ),
    '[]'::jsonb
  )
  into v_assignments
  from public.assignments a
  where a.player_id = v_player.id;

  return jsonb_build_object(
    'found', true,
    'player', jsonb_build_object(
      'id', v_player.id,
      'seat_number', v_player.seat_number,
      'alias', v_player.alias,
      'accepted_rules', v_player.accepted_rules,
      'last_seen_at', v_player.last_seen_at
    ),
    'assignments', v_assignments,
    'global', public._build_global_stats()
  );
end;
$$;

create or replace function public.set_player_alias(
  p_token text,
  p_alias text,
  p_accept_rules boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_alias text;
begin
  v_clean_alias := left(trim(coalesce(p_alias, '')), 40);

  update public.players
     set alias = case when v_clean_alias <> '' then v_clean_alias else alias end,
         accepted_rules = accepted_rules or coalesce(p_accept_rules, true),
         last_seen_at = now()
   where token = trim(coalesce(p_token, ''));

  return public.get_player_state(p_token);
end;
$$;

create or replace function public.toggle_assignment(
  p_token text,
  p_assignment_id integer,
  p_completed boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_player_id integer;
begin
  select id into v_player_id
    from public.players
    where token = trim(coalesce(p_token, ''));

  if v_player_id is null then
    return jsonb_build_object('found', false);
  end if;

  update public.assignments
     set completed = p_completed,
         completed_at = case when p_completed then now() else null end
   where id = p_assignment_id
     and player_id = v_player_id;

  update public.players
     set last_seen_at = now()
   where id = v_player_id;

  return public.get_player_state(p_token);
end;
$$;

create or replace function public._assert_admin(p_pin text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.admin_secrets
     where id = 1 and admin_pin = coalesce(p_pin, '')
  ) then
    raise exception 'INVALID_PIN';
  end if;
end;
$$;

create or replace function public.admin_verify(p_pin text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  return exists (
    select 1 from public.admin_secrets
     where id = 1 and admin_pin = coalesce(p_pin, '')
  );
end;
$$;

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

create or replace function public.admin_save_mission(
  p_pin text,
  p_id integer,
  p_title text,
  p_repeat_count integer,
  p_active boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text;
  v_repeat integer;
begin
  perform public._assert_admin(p_pin);
  v_title := trim(coalesce(p_title, ''));
  if v_title = '' then
    raise exception 'EMPTY_TITLE';
  end if;
  v_repeat := greatest(0, least(10, coalesce(p_repeat_count, 0)));

  if p_id is null then
    insert into public.missions (title, repeat_count, active)
    values (v_title, v_repeat, coalesce(p_active, true));
  else
    update public.missions
       set title = v_title,
           repeat_count = v_repeat,
           active = coalesce(p_active, true)
     where id = p_id;

    update public.assignments
       set mission_text = v_title
     where mission_id = p_id;
  end if;

  return public.admin_dashboard(p_pin);
end;
$$;

create or replace function public.admin_delete_mission(p_pin text, p_id integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._assert_admin(p_pin);
  delete from public.missions where id = p_id;
  return public.admin_dashboard(p_pin);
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

create or replace function public.admin_toggle_assignment(
  p_pin text,
  p_assignment_id integer,
  p_completed boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._assert_admin(p_pin);
  update public.assignments
     set completed = p_completed,
         completed_at = case when p_completed then now() else null end
   where id = p_assignment_id;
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

revoke all on function public._build_global_stats() from public, anon, authenticated;
revoke all on function public._assert_admin(text) from public, anon, authenticated;

grant execute on function public.get_player_state(text) to anon, authenticated;
grant execute on function public.set_player_alias(text, text, boolean) to anon, authenticated;
grant execute on function public.toggle_assignment(text, integer, boolean) to anon, authenticated;
grant execute on function public.admin_verify(text) to anon, authenticated;
grant execute on function public.admin_dashboard(text) to anon, authenticated;
grant execute on function public.admin_save_mission(text, integer, text, integer, boolean) to anon, authenticated;
grant execute on function public.admin_delete_mission(text, integer) to anon, authenticated;
grant execute on function public.admin_apply_distribution(text, jsonb, boolean) to anon, authenticated;
grant execute on function public.admin_toggle_assignment(text, integer, boolean) to anon, authenticated;
grant execute on function public.admin_reset_progress(text, boolean) to anon, authenticated;
grant execute on function public.admin_update_settings(text, integer, text, text, integer) to anon, authenticated;

-- ============================================================
-- Dades inicials (idempotent)
-- ============================================================

insert into public.game_settings (id, target_percent, surprise_text)
values (1, 95, 'Enhorabona! El cambrer us convida a una ronda de xupitos!!!')
on conflict (id) do nothing;

insert into public.admin_secrets (id, admin_pin)
values (1, '2026')
on conflict (id) do nothing;

insert into public.players (seat_number, token)
select s, 'nadal-' || lpad(s::text, 2, '0') || '-' || substr(md5(random()::text || clock_timestamp()::text || s::text), 1, 8)
from generate_series(1, 10) as s
on conflict (seat_number) do nothing;

insert into public.missions (title, repeat_count, active)
select m.title, 0, true
from (
  values
    ('Cada vegada que algú s’aixequi de taula, pregunta-li: «On vas?»'),
    ('Crida «Bon Nadal!» tres vegades durant el sopar.'),
    ('Fes tres fotos creatives del got d’un company (demana-li permís).'),
    ('Després de cada plat, aixeca’t i fes uns estiraments.'),
    ('Aconsegueix que, com a mínim, dues persones brindin 3 vegades seguides amb tu en 1 minut.'),
    ('Fes servir la frase «M’he estat entrenant per a això» en tres converses diferents.'),
    ('Descriu la primera mossegada com si fossis jurat d’un programa de cuina amb paraules elegants i exagerades.'),
    ('Roba la forquilla o el ganivet del mateix company tres vegades durant el sopar.'),
    ('Aplaudeix ben fort cada vegada que algú arribi a la taula.'),
    ('Crida «Jo, jo, jo!» tres vegades durant el sopar.'),
    ('Digues «Mode vacances!» cada vegada que algú parli de feina.'),
    ('Quan algú faci un brindis, repeteix-ne l’última paraula com si fossis un eco.'),
    ('Quan algú s’aixequi de taula, digues-li: «Promet-me que tornaràs!»'),
    ('Canvia discretament de lloc les coses del company de la dreta: el got, els coberts, el plat…'),
    ('Fes arribar un tros de pa a l’altra punta de la taula sense que ningú se n’adoni.'),
    ('Aconsegueix que algú es posi el tovalló al cap.'),
    ('Aconsegueix que algú jugui a pedra, paper, tisores amb tu.'),
    ('Fes-te passar per influencer i grava un petit vídeo descrivint el plat com si tinguessis milions de seguidors.'),
    ('Tararea una cançó i aconsegueix que algú la segueixi.'),
    ('Aconsegueix que algú canti amb tu «All I Want for Christmas Is You» de Mariah Carey.')
) as m(title)
where not exists (select 1 from public.missions);

-- Repartiment inicial automàtic (30 cartes: 10 comensals x 3 missions)
do $$
declare
  v_players integer[];
  v_missions record;
  v_idx integer := 0;
  v_total_missions integer;
  v_slot integer;
  v_p integer;
  v_m_id integer;
  v_m_title text;
begin
  if exists (select 1 from public.assignments) then
    return;
  end if;

  select array_agg(id order by seat_number) into v_players from public.players;
  select count(*) into v_total_missions from public.missions where active = true;

  if v_total_missions = 0 or array_length(v_players, 1) is null then
    return;
  end if;

  for v_p in 1..array_length(v_players, 1) loop
    for v_slot in 1..3 loop
      v_idx := v_idx + 1;
      select id, title into v_m_id, v_m_title
        from public.missions
        where active = true
        order by id
        offset ((v_idx - 1) % v_total_missions)
        limit 1;

      insert into public.assignments (player_id, mission_id, mission_text, slot_index)
      values (v_players[v_p], v_m_id, v_m_title, v_slot);
    end loop;
  end loop;
end $$;
