-- ===== Suscripción mensual (prueba gratis + Mercado Pago) =====
-- La cuenta que paga es la óptica (= fila de profiles). Idempotente: se puede correr más de una vez.

-- Rol con el que se conecta el servidor (funciones /api de Vercel). La contraseña se setea aparte, nunca en el repo.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'lumina_server') then
    create role lumina_server nologin;
  end if;
end $$;

-- ---------- columnas en la óptica ----------
alter table public.profiles add column if not exists prueba_hasta      timestamptz;
alter table public.profiles add column if not exists pagado_hasta      timestamptz;   -- hasta cuándo está paga
alter table public.profiles add column if not exists exento            boolean not null default false;  -- no paga nunca
alter table public.profiles add column if not exists mp_preapproval_id text;          -- suscripción en Mercado Pago
alter table public.profiles add column if not exists mp_estado         text;          -- pending | authorized | paused | cancelled
alter table public.profiles add column if not exists mp_email          text;
update public.profiles set prueba_hasta = created_at + interval '7 days' where prueba_hasta is null;
alter table public.profiles alter column prueba_hasta set default (now() + interval '7 days');

-- La tabla provisoria "suscripciones" (si existe) se reemplaza por estas columnas; se conserva quién era exento.
do $$ begin
  if to_regclass('public.suscripciones') is not null then
    execute $q$ update public.profiles p set exento = true
                  from public.suscripciones s where s.optico_id = p.id and s.estado = 'exento' $q$;
  end if;
end $$;
drop table if exists public.suscripciones;
drop function if exists public.crear_suscripcion_prueba() cascade;

-- El óptico puede editar sus datos, pero nunca las columnas de suscripción (solo las escribe el servidor).
revoke insert, update on public.profiles from anon, authenticated;
grant update (name, matricula, telefono, nombre_optica, direccion_optica) on public.profiles to authenticated;

-- ---------- pagos ----------
create table if not exists public.pagos (
  id          text primary key,                 -- <preapproval_id>#<n.º de cobro> o manual-<...>
  optico_id   uuid not null references public.profiles(id) on delete cascade,
  monto       numeric(12,2) not null default 0,
  origen      text not null default 'mercadopago' check (origen in ('mercadopago', 'manual')),
  fecha       timestamptz not null default now(),
  cubre_hasta timestamptz
);
create index if not exists pagos_optico_idx on public.pagos (optico_id, fecha desc);
alter table public.pagos enable row level security;
revoke insert, update, delete on public.pagos from anon, authenticated;
drop policy if exists "pagos propios - ver" on public.pagos;
create policy "pagos propios - ver" on public.pagos for select to authenticated using (optico_id = (select auth.uid()));

-- ---------- solo lectura cuando vence (prueba/pago + 3 días de gracia) ----------
-- Misma regla que estadoSuscripcion() en server/suscripcion.js.
create or replace function public.puede_escribir(uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select p.exento
        or greatest(coalesce(p.pagado_hasta, '-infinity'), coalesce(p.prueba_hasta, '-infinity')) + interval '3 days' > now()
      from public.profiles p where p.id = uid), true);
$$;
revoke execute on function public.puede_escribir(uuid) from public, anon;
grant execute on function public.puede_escribir(uuid) to authenticated, lumina_server;

-- PostgREST convierte SQLSTATE PT402 en HTTP 402. El servidor (sin usuario de Supabase) no se bloquea.
create or replace function public.exigir_suscripcion()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.puede_escribir(auth.uid()) then
    raise exception 'Tu cuenta está en solo lectura porque venció la suscripción. Pagala desde "Suscripción" para seguir cargando datos.'
      using errcode = 'PT402';
  end if;
  return null;
end $$;
revoke execute on function public.exigir_suscripcion() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['pacientes', 'prescripciones', 'citas', 'inventario'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_solo_lectura', t);
    execute format('create trigger %I before insert or update or delete on public.%I
                    for each statement execute function public.exigir_suscripcion()', t || '_solo_lectura', t);
  end loop;
end $$;
drop trigger if exists profiles_solo_lectura on public.profiles;
create trigger profiles_solo_lectura before update on public.profiles
  for each statement execute function public.exigir_suscripcion();

-- ---------- permisos del servidor ----------
grant usage on schema public to lumina_server;
grant select on public.profiles, public.pacientes, public.prescripciones, public.citas to lumina_server;
grant update (prueba_hasta, pagado_hasta, exento, mp_preapproval_id, mp_estado, mp_email) on public.profiles to lumina_server;
grant select, insert, update on public.pagos to lumina_server;

drop policy if exists "servidor" on public.profiles;
create policy "servidor" on public.profiles for all to lumina_server using (true) with check (true);
drop policy if exists "servidor" on public.pagos;
create policy "servidor" on public.pagos for all to lumina_server using (true) with check (true);
drop policy if exists "servidor - ver" on public.prescripciones;
create policy "servidor - ver" on public.prescripciones for select to lumina_server using (true);
drop policy if exists "servidor - ver" on public.citas;
create policy "servidor - ver" on public.citas for select to lumina_server using (true);
drop policy if exists "servidor - ver" on public.pacientes;
create policy "servidor - ver" on public.pacientes for select to lumina_server using (true);
