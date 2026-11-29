-- =====================================================================
-- NINA NAILS — functions.sql  (rode DEPOIS de schema.sql)
-- Toda regra sensível roda aqui, no banco. O navegador só chama RPCs.
-- =====================================================================

-- Admin? Consulta a tabela profiles com o auth.uid() do JWT (não confia no navegador).
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin');
$$;

-- Lê configuração numérica (ignora RLS, pois roda como dono).
create or replace function public.get_setting_int(p_key text, p_default integer) returns integer
language plpgsql stable security definer set search_path = public as $$
declare v text;
begin
  select setting_value #>> '{}' into v from public.site_settings where setting_key = p_key;
  if v is null or v !~ '^[0-9]+$' then return p_default; end if;
  return v::integer;
end $$;

-- ---------------------------------------------------------------------
-- Cálculo interno de horários livres (NÃO exposto ao público).
-- ---------------------------------------------------------------------
create or replace function public._available_slots(p_service_id uuid, p_date date)
returns table (slot_time time)
language plpgsql stable security definer set search_path = public as $$
declare
  v_duration integer;
  v_interval integer := greatest(public.get_setting_int('slot_interval_minutes', 30), 5);
  v_buffer   integer := public.get_setting_int('buffer_minutes', 0);
  v_notice   integer := public.get_setting_int('min_notice_hours', 2);
  v_max_days integer := public.get_setting_int('max_advance_days', 60);
  v_now      timestamp := (now() at time zone 'America/Sao_Paulo');
  v_bh       public.business_hours%rowtype;
begin
  select duration_minutes into v_duration
    from public.services where id = p_service_id and is_active;
  if v_duration is null then return; end if;

  if p_date < v_now::date or p_date > v_now::date + v_max_days then return; end if;
  if exists (select 1 from public.blocked_dates where blocked_date = p_date) then return; end if;

  select * into v_bh from public.business_hours where weekday = extract(dow from p_date)::int;
  if not found or not v_bh.is_open or v_bh.opening_time is null or v_bh.closing_time is null then
    return;
  end if;

  return query
  select s::time
  from generate_series(
         p_date + v_bh.opening_time,
         p_date + v_bh.closing_time - make_interval(mins => v_duration),
         make_interval(mins => v_interval)) as s
  where s >= v_now + make_interval(hours => v_notice)
    -- intervalo fixo (ex.: almoço)
    and not (v_bh.break_start is not null
             and s < p_date + v_bh.break_end
             and s + make_interval(mins => v_duration) > p_date + v_bh.break_start)
    -- horários bloqueados
    and not exists (
      select 1 from public.blocked_slots b
      where b.blocked_date = p_date
        and s < p_date + b.end_time
        and s + make_interval(mins => v_duration) > p_date + b.start_time)
    -- agendamentos confirmados ou pendentes não expirados (+ intervalo entre atendimentos)
    and not exists (
      select 1 from public.appointments a
      where a.appointment_date = p_date
        and a.status in ('pending','confirmed')
        and (a.status = 'confirmed' or a.expires_at is null or a.expires_at > now())
        and s < p_date + a.end_time + make_interval(mins => v_buffer)
        and s + make_interval(mins => v_duration + v_buffer) > p_date + a.start_time);
end $$;

-- Horários livres de um dia (público; devolve só horários, nenhum dado de cliente).
create or replace function public.get_available_slots(p_service_id uuid, p_date date)
returns table (slot_time time)
language sql stable security definer set search_path = public as $$
  select slot_time from public._available_slots(p_service_id, p_date) order by 1;
$$;

-- Dias do mês que têm ao menos um horário livre (público).
create or replace function public.get_available_dates(p_service_id uuid, p_month date)
returns table (available_date date)
language plpgsql stable security definer set search_path = public as $$
declare v_first date := date_trunc('month', p_month)::date;
        v_last  date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
begin
  return query
  select (v_first + i) from generate_series(0, v_last - v_first) as i
  where exists (select 1 from public._available_slots(p_service_id, v_first + i));
end $$;

-- ---------------------------------------------------------------------
-- Solicitação pública de agendamento (atômica).
-- Erros devolvidos como mensagem curta: INVALID_NAME, INVALID_PHONE,
-- SERVICE_UNAVAILABLE, TOO_MANY_PENDING, SLOT_UNAVAILABLE.
-- ---------------------------------------------------------------------
create or replace function public.create_appointment_request(
  p_service_id uuid, p_date date, p_start time,
  p_name text, p_phone text, p_notes text default null)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_name   text := btrim(coalesce(p_name, ''));
  v_phone  text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_notes  text := nullif(left(btrim(coalesce(p_notes, '')), 500), '');
  v_svc    public.services%rowtype;
  v_end    time;
  v_expiry integer := public.get_setting_int('pending_expiry_minutes', 1440);
  v_id     uuid;
begin
  if char_length(v_name) < 2 or char_length(v_name) > 100 then
    raise exception 'INVALID_NAME';
  end if;
  if length(v_phone) in (10, 11) then v_phone := '55' || v_phone; end if;
  if v_phone !~ '^55[0-9]{10,11}$' then raise exception 'INVALID_PHONE'; end if;
  if p_date is null or p_start is null then raise exception 'SLOT_UNAVAILABLE'; end if;

  -- Serializa pedidos do mesmo dia: evita corrida entre duas clientes.
  perform pg_advisory_xact_lock(hashtext('appointments:' || p_date::text));

  -- Solicitações pendentes vencidas deixam de ocupar o horário.
  update public.appointments set status = 'cancelled'
   where status = 'pending' and expires_at is not null and expires_at < now();

  select * into v_svc from public.services
   where id = p_service_id and is_active and duration_minutes is not null;
  if not found then raise exception 'SERVICE_UNAVAILABLE'; end if;

  -- Limite anti-abuso: no máximo 3 pendentes por telefone.
  if (select count(*) from public.appointments
       where customer_phone = v_phone and status = 'pending') >= 3 then
    raise exception 'TOO_MANY_PENDING';
  end if;

  if not exists (select 1 from public._available_slots(p_service_id, p_date) s
                  where s.slot_time = p_start) then
    raise exception 'SLOT_UNAVAILABLE';
  end if;

  v_end := p_start + make_interval(mins => v_svc.duration_minutes);

  begin
    insert into public.appointments
      (customer_name, customer_phone, service_id, service_name,
       appointment_date, start_time, end_time, status, notes, expires_at)
    values
      (v_name, v_phone, v_svc.id, v_svc.name, p_date, p_start, v_end, 'pending', v_notes,
       now() + make_interval(mins => v_expiry))
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'SLOT_UNAVAILABLE';
  end;

  return json_build_object(
    'id', v_id, 'status', 'pending',
    'service_name', v_svc.name, 'date', p_date, 'start_time', p_start);
end $$;

-- ---------------------------------------------------------------------
-- Mudança de status pelo admin (valida transições).
-- ---------------------------------------------------------------------
create or replace function public.admin_set_appointment_status(
  p_id uuid, p_status public.appointment_status)
returns public.appointments
language plpgsql security definer set search_path = public as $$
declare v_row public.appointments;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;

  select * into v_row from public.appointments where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  if not (
       (v_row.status = 'pending'   and p_status in ('confirmed','rejected','cancelled'))
    or (v_row.status = 'confirmed' and p_status in ('cancelled','completed'))
  ) then
    raise exception 'INVALID_TRANSITION';
  end if;

  update public.appointments
     set status = p_status,
         expires_at = case when p_status = 'confirmed' then null else expires_at end
   where id = p_id
   returning * into v_row;
  return v_row;
end $$;

-- Opcional: limpeza periódica (se habilitar a extensão pg_cron no Supabase):
-- select cron.schedule('expire-pending', '*/15 * * * *',
--   $$update public.appointments set status='cancelled'
--      where status='pending' and expires_at < now()$$);

-- ---------------------------------------------------------------------
-- Permissões de execução (por padrão o Postgres libera para PUBLIC).
-- ---------------------------------------------------------------------
revoke all on function public._available_slots(uuid, date)                           from public, anon, authenticated;
revoke all on function public.get_setting_int(text, integer)                          from public, anon, authenticated;
revoke all on function public.get_available_slots(uuid, date)                         from public;
revoke all on function public.get_available_dates(uuid, date)                         from public;
revoke all on function public.create_appointment_request(uuid, date, time, text, text, text) from public;
revoke all on function public.admin_set_appointment_status(uuid, public.appointment_status)  from public;
revoke all on function public.is_admin()                                              from public;

grant execute on function public.get_available_slots(uuid, date)                         to anon, authenticated;
grant execute on function public.get_available_dates(uuid, date)                         to anon, authenticated;
grant execute on function public.create_appointment_request(uuid, date, time, text, text, text) to anon, authenticated;
grant execute on function public.admin_set_appointment_status(uuid, public.appointment_status)  to authenticated;
grant execute on function public.is_admin()                                              to anon, authenticated;
