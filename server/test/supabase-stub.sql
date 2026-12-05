-- Lo mínimo de Supabase para correr las migraciones en PGlite (solo pruebas).
create schema if not exists auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
-- igual que en Supabase: el id del usuario sale del JWT de la request
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create role anon nologin;
create role authenticated nologin;
grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to public;
alter default privileges in schema public grant all on tables to anon, authenticated;
grant references on auth.users to public;
