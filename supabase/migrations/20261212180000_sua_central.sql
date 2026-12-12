-- ===== Sua Central (panel privado del dueño de LUMINA) =====
-- Suspensión de cuentas, último uso y registro de las acciones que manda el panel.
-- Idempotente: se puede correr más de una vez.

alter table public.profiles add column if not exists suspendida    boolean not null default false;  -- solo lectura hasta reactivar
alter table public.profiles add column if not exists ultimo_acceso timestamptz;                     -- último uso de la app

-- Solo las escribe el servidor (el óptico sigue pudiendo editar únicamente sus datos).
grant update (suspendida, ultimo_acceso) on public.profiles to lumina_server;

-- Una cuenta suspendida queda en solo lectura aunque esté paga o sea sin cargo.
-- Misma regla que estadoSuscripcion() en server/suscripcion.js.
create or replace function public.puede_escribir(uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select not p.suspendida
       and (p.exento
         or greatest(coalesce(p.pagado_hasta, '-infinity'), coalesce(p.prueba_hasta, '-infinity')) + interval '3 days' > now())
      from public.profiles p where p.id = uid), true);
$$;

create or replace function public.exigir_suscripcion()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.puede_escribir(auth.uid()) then
    if (select p.suspendida from public.profiles p where p.id = auth.uid()) then
      raise exception 'Tu cuenta está suspendida y quedó en solo lectura. Escribinos para reactivarla.'
        using errcode = 'PT402';
    end if;
    raise exception 'Tu cuenta está en solo lectura porque venció la suscripción. Pagala desde "Suscripción" para seguir cargando datos.'
      using errcode = 'PT402';
  end if;
  return null;
end $$;

-- ---------- registro de acciones ----------
create table if not exists public.central_registro (
  id        bigint generated always as identity primary key,
  cuenta_id uuid not null,                 -- id de la óptica (sin FK: el registro sobrevive a la cuenta)
  accion    text not null,
  detalle   jsonb,
  fecha     timestamptz not null default now()
);
create index if not exists central_registro_cuenta_idx on public.central_registro (cuenta_id, fecha desc);
alter table public.central_registro enable row level security;
revoke all on public.central_registro from anon, authenticated;
grant select, insert on public.central_registro to lumina_server;
drop policy if exists "servidor" on public.central_registro;
create policy "servidor" on public.central_registro for all to lumina_server using (true) with check (true);
