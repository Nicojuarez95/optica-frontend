-- Última cotización del dólar conocida (respaldo si dolarapi.com no responde). Solo la usa el servidor.
create table if not exists public.cotizacion_dolar (
  tipo        text primary key,          -- oficial | blue | bolsa | tarjeta ...
  venta       numeric(12,2) not null check (venta > 0),
  fecha       timestamptz not null,      -- fecha de la cotización según la fuente
  actualizado timestamptz not null default now()
);
alter table public.cotizacion_dolar enable row level security;
revoke all on public.cotizacion_dolar from anon, authenticated;
grant select, insert, update on public.cotizacion_dolar to lumina_server;
drop policy if exists "servidor" on public.cotizacion_dolar;
create policy "servidor" on public.cotizacion_dolar for all to lumina_server using (true) with check (true);
