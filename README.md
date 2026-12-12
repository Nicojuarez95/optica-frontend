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

## Suscripción (Mercado Pago)

Cada óptica tiene 7 días de prueba gratis, después 3 días de gracia y luego queda en **solo lectura** hasta pagar
(USD 10/mes cobrados en pesos al dólar oficial del día, con débito automático de Mercado Pago). Las cuentas con `exento = true` no pagan nunca.

- `server/dolar.js`: precio en USD → pesos con la cotización de dolarapi.com (cacheada 1 h; respaldo en `cotizacion_dolar`). El cron diario ajusta el monto de cada débito automático activo.
- `server/suscripcion.js`: estados (`estadoSuscripcion`), Mercado Pago (preapproval), webhook, cron y panel de administración.
- `api/index.js`: única función de Vercel; las rutas viven en `server/api.js` (`/api/yo`, `/api/suscripcion/*`, `/api/mp/webhook`, `/api/cron/suscripciones`, `/api/admin/*`).
- `supabase/migrations/`: el bloqueo de solo lectura lo hace Postgres (`exigir_suscripcion` → SQLSTATE `PT402`, que Supabase devuelve como HTTP 402).
  Las columnas de suscripción y la tabla `pagos` solo las escribe el rol `lumina_server`.
- Pruebas: `npm test` (PGlite en memoria + Mercado Pago simulado).

## Sua Central

El panel privado del dueño se conecta por dos rutas, las dos con `Authorization: Bearer <CENTRAL_API_KEY>` (`server/central.js`):

- `GET /api/central/resumen`: ópticas (nombre, email, estado, fechas), pagos de la suscripción de los últimos 13 meses, salud de la base y versiones. Nada de pacientes, recetas ni turnos.
- `POST /api/central/accion`: `marcar_sin_cargo`, `quitar_sin_cargo`, `extender_prueba` (con `dias`), `suspender` y `reactivar` sobre un `cuenta_id`. Cada una queda en la tabla `central_registro`.

Una cuenta **suspendida** queda en solo lectura (también para el navegador: lo bloquea `public.puede_escribir`) hasta que se reactiva. **Marcar sin cargo** da de baja el débito automático de Mercado Pago si lo tenía. Los días de gracia se informan como `vencida`. La migración es `supabase/migrations/20261212180000_sua_central.sql`.

`CENTRAL_API_KEY` es una clave larga al azar (mínimo 24 caracteres). Para generarla: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`
