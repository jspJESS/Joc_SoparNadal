-- Executa aquest script al SQL Editor de Supabase per arreglar els botons de reiniciar i repartir cartes
-- (Supabase requereix clàusula WHERE en UPDATE i DELETE).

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
begin
  perform public._assert_admin(p_pin);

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
