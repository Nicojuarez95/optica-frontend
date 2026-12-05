-- ===== Perfiles de ópticos =====
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  email text,
  matricula text,
  telefono text,
  nombre_optica text,
  direccion_optica text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', ''), new.email)
  on conflict (id) do nothing;
  return new;
end; $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end; $$;

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ===== Pacientes =====
create table public.pacientes (
  id uuid primary key default gen_random_uuid(),
  optico_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nombre_completo text not null check (length(trim(nombre_completo)) > 0),
  telefono text,
  email text,
  fecha_nacimiento date,
  direccion text,
  ocupacion text,
  antecedentes_medicos text,
  ultima_visita date,
  notas_adicionales text,
  mongo_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pacientes_optico_idx on public.pacientes(optico_id, nombre_completo);
create trigger pacientes_updated_at before update on public.pacientes
  for each row execute function public.set_updated_at();

-- ===== Prescripciones (historial + datos de venta) =====
create table public.prescripciones (
  id uuid primary key default gen_random_uuid(),
  optico_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  fecha date not null default current_date,
  optometrista_responsable text,
  diagnostico text not null,
  od_esfera text default '', od_cilindro text default '', od_eje text default '',
  oi_esfera text default '', oi_cilindro text default '', oi_eje text default '',
  adicion text default '',
  dp text default '',
  descripcion_conceptos text default '',
  subtotal numeric(12,2) not null default 0 check (subtotal >= 0),
  descuento_porcentaje numeric(5,2) not null default 0 check (descuento_porcentaje between 0 and 100),
  monto_descuento numeric(12,2) generated always as (round(subtotal * descuento_porcentaje / 100, 2)) stored,
  total_neto numeric(12,2) generated always as (subtotal - round(subtotal * descuento_porcentaje / 100, 2)) stored,
  monto_entregado numeric(12,2) not null default 0 check (monto_entregado >= 0),
  saldo_pendiente numeric(12,2) generated always as (subtotal - round(subtotal * descuento_porcentaje / 100, 2) - monto_entregado) stored,
  metodo_pago text default 'Efectivo',
  numero_comprobante text,
  fecha_prometida text default '',
  mongo_id text unique,
  created_at timestamptz not null default now()
);
create index prescripciones_paciente_idx on public.prescripciones(paciente_id, fecha desc);
create index prescripciones_optico_idx on public.prescripciones(optico_id, fecha desc);
create unique index prescripciones_comprobante_unq
  on public.prescripciones(paciente_id, lower(trim(numero_comprobante)))
  where numero_comprobante is not null and trim(numero_comprobante) <> '';

-- Actualiza la última visita del paciente al cargar una prescripción
create or replace function public.actualizar_ultima_visita()
returns trigger language plpgsql set search_path = '' as $$
begin
  update public.pacientes
     set ultima_visita = new.fecha
   where id = new.paciente_id
     and (ultima_visita is null or ultima_visita < new.fecha);
  return new;
end; $$;
create trigger prescripciones_ultima_visita after insert on public.prescripciones
  for each row execute function public.actualizar_ultima_visita();

-- ===== Citas =====
create table public.citas (
  id uuid primary key default gen_random_uuid(),
  optico_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  fecha_hora timestamptz not null,
  duracion_minutos int not null default 30 check (duracion_minutos >= 5),
  tipo_cita text not null default 'Examen Visual'
    check (tipo_cita in ('Examen Visual','Adaptación Lentes de Contacto','Revisión','Urgencia','Otro')),
  optometrista_asignado text,
  estado text not null default 'Programada'
    check (estado in ('Programada','Confirmada','Cancelada por Paciente','Cancelada por Óptica','Completada','No Asistió')),
  notas text,
  mongo_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index citas_optico_fecha_idx on public.citas(optico_id, fecha_hora);
create index citas_paciente_idx on public.citas(paciente_id);
create trigger citas_updated_at before update on public.citas
  for each row execute function public.set_updated_at();

-- ===== Inventario =====
create table public.inventario (
  id uuid primary key default gen_random_uuid(),
  optico_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nombre_producto text not null check (length(trim(nombre_producto)) > 0),
  tipo_producto text not null
    check (tipo_producto in ('Armazón','Lente de Contacto','Lente Oftálmico','Solución Limpiadora','Accesorio','Gafas de Sol','Otro')),
  marca text, modelo text, descripcion text, color text, material text, proveedor text,
  costo_adquisicion numeric(12,2) check (costo_adquisicion >= 0),
  precio_venta numeric(12,2) not null check (precio_venta >= 0),
  stock_actual int not null default 0 check (stock_actual >= 0),
  stock_minimo_alerta int not null default 1 check (stock_minimo_alerta >= 0),
  ultima_actualizacion_stock timestamptz not null default now(),
  notas text,
  mongo_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index inventario_optico_idx on public.inventario(optico_id, nombre_producto);

create or replace function public.inventario_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  if tg_op = 'INSERT' or new.stock_actual is distinct from old.stock_actual then
    new.ultima_actualizacion_stock = now();
  end if;
  return new;
end; $$;
create trigger inventario_touch before insert or update on public.inventario
  for each row execute function public.inventario_touch();

-- ===== RLS: cada óptico ve solo sus datos =====
alter table public.profiles enable row level security;
alter table public.pacientes enable row level security;
alter table public.prescripciones enable row level security;
alter table public.citas enable row level security;
alter table public.inventario enable row level security;

create policy "perfil propio - ver" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "perfil propio - editar" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "pacientes propios" on public.pacientes for all to authenticated
  using (optico_id = (select auth.uid())) with check (optico_id = (select auth.uid()));

create policy "prescripciones propias" on public.prescripciones for all to authenticated
  using (optico_id = (select auth.uid()))
  with check (optico_id = (select auth.uid())
              and exists (select 1 from public.pacientes p where p.id = paciente_id and p.optico_id = (select auth.uid())));

create policy "citas propias" on public.citas for all to authenticated
  using (optico_id = (select auth.uid()))
  with check (optico_id = (select auth.uid())
              and exists (select 1 from public.pacientes p where p.id = paciente_id and p.optico_id = (select auth.uid())));

create policy "inventario propio" on public.inventario for all to authenticated
  using (optico_id = (select auth.uid())) with check (optico_id = (select auth.uid()));

revoke execute on function public.handle_new_user() from public, anon, authenticated;
