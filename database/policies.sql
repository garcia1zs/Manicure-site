-- =====================================================================
-- NINA NAILS — policies.sql  (rode DEPOIS de schema.sql e functions.sql)
-- RLS em todas as tabelas + Storage.
-- =====================================================================

alter table public.profiles       enable row level security;
alter table public.services       enable row level security;
alter table public.appointments   enable row level security;
alter table public.business_hours enable row level security;
alter table public.blocked_dates  enable row level security;
alter table public.blocked_slots  enable row level security;
alter table public.gallery        enable row level security;
alter table public.site_settings  enable row level security;
alter table public.testimonials   enable row level security;

-- Privilégios mínimos (RLS é a 2ª camada).
revoke all on public.appointments, public.blocked_dates, public.blocked_slots, public.profiles from anon;
revoke insert, update, delete on public.profiles     from authenticated;  -- ninguém se promove a admin
revoke insert, update, delete on public.appointments from authenticated;  -- só via RPC
revoke all on public.appointments from anon;

-- profiles: cada usuário lê apenas o próprio registro (sem escrita pelo cliente).
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());

-- appointments: só admin lê. Criação via create_appointment_request; status via RPC admin.
drop policy if exists appointments_admin_select on public.appointments;
create policy appointments_admin_select on public.appointments
  for select to authenticated using (public.is_admin());

-- services: visitantes veem só os ativos; admin gerencia tudo.
drop policy if exists services_read on public.services;
create policy services_read on public.services
  for select to anon, authenticated using (is_active or public.is_admin());
drop policy if exists services_admin on public.services;
create policy services_admin on public.services
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- gallery
drop policy if exists gallery_read on public.gallery;
create policy gallery_read on public.gallery
  for select to anon, authenticated using (is_active or public.is_admin());
drop policy if exists gallery_admin on public.gallery;
create policy gallery_admin on public.gallery
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- testimonials: público só vê ativos E autorizados.
drop policy if exists testimonials_read on public.testimonials;
create policy testimonials_read on public.testimonials
  for select to anon, authenticated
  using ((is_active and is_authorized) or public.is_admin());
drop policy if exists testimonials_admin on public.testimonials;
create policy testimonials_admin on public.testimonials
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- business_hours: leitura pública (exibir horários no site); escrita admin.
drop policy if exists hours_read on public.business_hours;
create policy hours_read on public.business_hours
  for select to anon, authenticated using (true);
drop policy if exists hours_admin on public.business_hours;
create policy hours_admin on public.business_hours
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- site_settings: público só enxerga is_public; parâmetros internos ficam privados.
drop policy if exists settings_read on public.site_settings;
create policy settings_read on public.site_settings
  for select to anon, authenticated using (is_public or public.is_admin());
drop policy if exists settings_admin on public.site_settings;
create policy settings_admin on public.site_settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- blocked_dates / blocked_slots: somente admin (o cálculo de disponibilidade usa as RPCs).
drop policy if exists blocked_dates_admin on public.blocked_dates;
create policy blocked_dates_admin on public.blocked_dates
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists blocked_slots_admin on public.blocked_slots;
create policy blocked_slots_admin on public.blocked_slots
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------- STORAGE
-- Buckets públicos para leitura; 5 MB; somente JPEG/PNG/WebP.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('gallery',    'gallery',    true, 5242880, array['image/jpeg','image/png','image/webp']),
  ('site-media', 'site-media', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "nn_storage_admin_select" on storage.objects;
drop policy if exists "nn_storage_admin_insert" on storage.objects;
drop policy if exists "nn_storage_admin_update" on storage.objects;
drop policy if exists "nn_storage_admin_delete" on storage.objects;

create policy "nn_storage_admin_select" on storage.objects for select to authenticated
  using (bucket_id in ('gallery','site-media') and public.is_admin());
create policy "nn_storage_admin_insert" on storage.objects for insert to authenticated
  with check (bucket_id in ('gallery','site-media') and public.is_admin());
create policy "nn_storage_admin_update" on storage.objects for update to authenticated
  using (bucket_id in ('gallery','site-media') and public.is_admin())
  with check (bucket_id in ('gallery','site-media') and public.is_admin());
create policy "nn_storage_admin_delete" on storage.objects for delete to authenticated
  using (bucket_id in ('gallery','site-media') and public.is_admin());
