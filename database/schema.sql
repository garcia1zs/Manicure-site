-- =====================================================================
-- NINA NAILS — schema.sql
-- Rode PRIMEIRO (Supabase > SQL Editor). Depois: functions.sql e policies.sql.
-- Fuso horário de referência do negócio: America/Sao_Paulo.
-- =====================================================================

create extension if not exists btree_gist;

do $$ begin
  create type public.appointment_status as enum
    ('pending','confirmed','rejected','cancelled','completed');
exception when duplicate_object then null; end $$;

create or replace function public.set_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  full_name  text,
  role       text not null default 'admin' check (role in ('admin')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- services
create table if not exists public.services (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (char_length(name) between 2 and 100),
  description      text check (description is null or char_length(description) <= 600),
  price            numeric(10,2) check (price is null or price >= 0),
  duration_minutes integer check (duration_minutes is null or duration_minutes between 5 and 720),
  image_url        text,
  image_path       text,
  display_order    integer not null default 0,
  is_active        boolean not null default true,
  created_at       timestamptz not null default now()
);

-- ------------------------------------------------------------ appointments
create table if not exists public.appointments (
  id               uuid primary key default gen_random_uuid(),
  customer_name    text not null check (char_length(customer_name) between 2 and 100),
  customer_phone   text not null check (customer_phone ~ '^55[0-9]{10,11}$'),
  service_id       uuid not null references public.services(id) on delete restrict,
  service_name     text not null,
  appointment_date date not null,
  start_time       time not null,
  end_time         time not null,
  status           public.appointment_status not null default 'pending',
  notes            text check (notes is null or char_length(notes) <= 500),
  expires_at       timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (end_time > start_time),
  -- Segunda barreira anti-conflito (a primeira é o lock + validação na RPC):
  -- dois agendamentos ativos nunca podem se sobrepor.
  constraint appointments_no_overlap exclude using gist (
    tsrange(appointment_date + start_time, appointment_date + end_time) with &&
  ) where (status in ('pending','confirmed'))
);
create index if not exists appointments_date_idx   on public.appointments (appointment_date, start_time);
create index if not exists appointments_status_idx on public.appointments (status);
create index if not exists appointments_phone_idx  on public.appointments (customer_phone) where status = 'pending';
drop trigger if exists trg_appointments_updated on public.appointments;
create trigger trg_appointments_updated before update on public.appointments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------- business_hours
create table if not exists public.business_hours (
  id           serial primary key,
  weekday      smallint not null unique check (weekday between 0 and 6), -- 0 = domingo
  is_open      boolean not null default false,
  opening_time time,
  closing_time time,
  break_start  time,
  break_end    time,
  check (not is_open or (opening_time is not null and closing_time is not null and closing_time > opening_time)),
  check ((break_start is null and break_end is null) or (break_start is not null and break_end > break_start))
);

-- ----------------------------------------------------------- blocked_dates
create table if not exists public.blocked_dates (
  id           uuid primary key default gen_random_uuid(),
  blocked_date date not null unique,
  reason       text check (reason is null or char_length(reason) <= 200)
);

-- ----------------------------------------------------------- blocked_slots
create table if not exists public.blocked_slots (
  id           uuid primary key default gen_random_uuid(),
  blocked_date date not null,
  start_time   time not null,
  end_time     time not null,
  reason       text check (reason is null or char_length(reason) <= 200),
  check (end_time > start_time)
);
create index if not exists blocked_slots_date_idx on public.blocked_slots (blocked_date);

-- ----------------------------------------------------------------- gallery
create table if not exists public.gallery (
  id            uuid primary key default gen_random_uuid(),
  title         text check (title is null or char_length(title) <= 120),
  image_url     text not null,
  storage_path  text not null,
  category      text not null default 'outros'
                check (category in ('alongamento','esmaltacao','nail-art','decoracoes','outros')),
  display_order integer not null default 0,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);
create index if not exists gallery_order_idx on public.gallery (display_order);

-- ----------------------------------------------------------- site_settings
create table if not exists public.site_settings (
  id            serial primary key,
  setting_key   text not null unique,
  setting_value jsonb,
  is_public     boolean not null default false,
  updated_at    timestamptz not null default now()
);
drop trigger if exists trg_settings_updated on public.site_settings;
create trigger trg_settings_updated before update on public.site_settings
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------ testimonials
-- Depoimentos reais: só aparecem se is_active E is_authorized.
create table if not exists public.testimonials (
  id            uuid primary key default gen_random_uuid(),
  author_name   text not null check (char_length(author_name) between 2 and 80),
  content       text not null check (char_length(content) between 5 and 600),
  is_authorized boolean not null default false,
  is_active     boolean not null default true,
  display_order integer not null default 0,
  created_at    timestamptz not null default now()
);

-- =====================================================================
-- DADOS INICIAIS (somente informações fornecidas; nada inventado)
-- =====================================================================
insert into public.business_hours (weekday, is_open)
select d, false from generate_series(0,6) d
on conflict (weekday) do nothing;

-- Serviços sem preço/duração: aparecem no site, mas o agendamento online só
-- é liberado depois que a Nina cadastrar a duração no painel.
insert into public.services (name, display_order)
select v.name, v.ord from (values
  ('Manicure',1),('Alongamento de unhas',2),('Adesivos e nail art',3),
  ('Corte e lixamento',4),('SPA dos pés',5)
) as v(name, ord)
where not exists (select 1 from public.services);

insert into public.site_settings (setting_key, setting_value, is_public) values
  ('business_name',        '"Nina Nails"', true),
  ('phone_display',        '"(11) 99002-8070"', true),
  ('whatsapp',             '"5511990028070"', true),
  ('address',              '"Av. Dom Pedro I, 875 - Centro, Rio Grande da Serra - SP, 09450-000"', true),
  ('google_rating',        '"5,0"', true),
  ('google_reviews_count', '24', true),
  ('google_reviews_url',   'null', true),
  ('instagram',            'null', true),
  ('hero_image_url',       'null', true),
  ('about_image_url',      'null', true),
  ('about_text',           '"Cada atendimento é pensado para proporcionar uma experiência especial, com atenção aos detalhes, cuidado e dedicação em cada procedimento."', true),
  -- Parâmetros técnicos da agenda: padrões NEUTROS, editáveis no painel.
  ('slot_interval_minutes','30',   false),
  ('buffer_minutes',       '0',    false),
  ('min_notice_hours',     '2',    false),
  ('pending_expiry_minutes','1440',false),
  ('max_advance_days',     '60',   false)
on conflict (setting_key) do nothing;
