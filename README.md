# LUMINA — Gestión para ópticas

App web para ópticas: pacientes, recetas con graduación y venta, comprobantes imprimibles,
cobro de saldos, agenda de turnos, inventario y caja diaria.

**Stack:** React 18 + Vite + Tailwind · Supabase (Postgres, Auth, Row Level Security) · Vercel.
Ya no necesita el backend Express/MongoDB: el frontend habla directo con Supabase y cada óptico
solo puede ver sus propios datos gracias a las políticas RLS.

## Desarrollo

```bash
npm install
cp .env.example .env   # completar URL y publishable key de Supabase
npm run dev
```

## Base de datos

Tablas en `public`: `profiles`, `pacientes`, `prescripciones`, `citas`, `inventario`.
Los montos `monto_descuento`, `total_neto` y `saldo_pendiente` se calculan en la base
(columnas generadas). Al cargar una receta se actualiza la última visita del paciente.

## Deploy

Vercel con preset Vite. Variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
`vercel.json` reescribe todas las rutas a `index.html` (SPA).
