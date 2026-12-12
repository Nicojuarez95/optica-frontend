// Conexión con Sua Central (panel privado del dueño de LUMINA).
//   GET  /api/central/resumen  → cuentas, pagos de la suscripción, salud de la base y versiones.
//   POST /api/central/accion   → marcar_sin_cargo, quitar_sin_cargo, extender_prueba, suspender, reactivar.
// Las dos exigen `Authorization: Bearer <CENTRAL_API_KEY>` y solo devuelven datos de la cuenta de la óptica
// (nombre, email, estado, pagos): nada de sus pacientes, recetas ni turnos.
import fs from 'node:fs';
import { createHash, timingSafeEqual } from 'node:crypto';
import { estadoSuscripcion, cancelarEnMercadoPago } from './suscripcion.js';

export const VERSION_ESTANDAR = 1;
const MESES_PAGOS = 13;
const LARGO_MINIMO_CLAVE = 24;
const TZ = 'America/Argentina/Buenos_Aires';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ACCIONES = ['marcar_sin_cargo', 'quitar_sin_cargo', 'extender_prueba', 'suspender', 'reactivar'];

let paquete = null;
function leerPaquete() {
  if (!paquete) {
    try { paquete = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')); }
    catch { paquete = {}; }
  }
  return paquete;
}
const limpia = (v) => String(v || '').replace(/^[\^~>=<\s]+/, '');

/** Compara la clave en tiempo constante (sobre el hash, para que tampoco se filtre el largo). */
function claveValida(req) {
  const clave = process.env.CENTRAL_API_KEY || '';
  const h = String(req.headers.authorization || '');
  const dada = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  const hash = (s) => createHash('sha256').update(s).digest();
  return clave.length >= LARGO_MINIMO_CLAVE && !!dada && timingSafeEqual(hash(clave), hash(dada));
}

/** Estado de LUMINA → estado del contrato de Sua Central. */
export function estadoCentral(a, ahora = Date.now()) {
  if (a.suspendida) return 'vencida';
  const e = estadoSuscripcion(a, { ahora }).estado;
  if (e === 'exento') return 'sin_cargo';
  if (e === 'gracia') return 'vencida'; // se le terminó el período y está en los días de gracia
  if (e === 'activa' && a.mp_estado === 'cancelled') return 'cancelada'; // dio de baja el débito pero le quedan días pagos
  return e; // prueba | activa | vencida
}

const dia = (col) => `to_char(${col} at time zone '${TZ}', 'YYYY-MM-DD')`;

async function saludBase(db) {
  const t0 = Date.now();
  await db.query('select 1');
  const latencia_ms = Date.now() - t0;
  let tamano_mb = 0;
  try {
    const [f] = await db.query('select pg_database_size(current_database()) as b');
    tamano_mb = Math.round((Number(f.b) / 1048576) * 10) / 10;
  } catch { /* el rol del servidor o la base de pruebas pueden no informarlo */ }
  // Las migraciones se aplican en Supabase: contamos lo que esta versión necesita y todavía no está.
  const [m] = await db.query(
    `select (case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'suspendida') then 0 else 1 end)
          + (case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'ultimo_acceso') then 0 else 1 end)
          + (case when exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'central_registro') then 0 else 1 end) as n`);
  return { ok: true, latencia_ms, tamano_mb, migraciones_pendientes: Number(m.n) || 0 };
}

export function rutasCentral({ ruta, fail }) {
  const exigirClave = (req) => { if (!claveValida(req)) fail(401, 'No autorizado'); };

  ruta('GET', '/central/resumen', async ({ db, req }) => {
    exigirClave(req);
    const base_de_datos = await saludBase(db);
    const opticas = await db.query(
      `select p.id, coalesce(nullif(trim(p.nombre_optica), ''), nullif(trim(p.name), ''), p.email, '') as nombre, p.email,
              p.prueba_hasta, p.pagado_hasta, p.exento, p.suspendida, p.mp_estado,
              ${dia('p.created_at')} as alta, ${dia('p.prueba_hasta')} as fin_prueba, ${dia('p.pagado_hasta')} as pagado_dia,
              (select ${dia('max(g.fecha)')} from public.pagos g where g.optico_id = p.id) as ultimo_pago,
              ${dia(`greatest(p.ultimo_acceso,
                              (select max(x.created_at) from public.prescripciones x where x.optico_id = p.id),
                              (select max(x.created_at) from public.citas x where x.optico_id = p.id),
                              (select max(x.created_at) from public.pacientes x where x.optico_id = p.id))`)} as ultimo_uso
         from public.profiles p
        order by p.created_at, p.id`);
    const pagos = await db.query(
      `select id, optico_id, ${dia('fecha')} as dia, monto, origen
         from public.pagos where fecha > now() - interval '${MESES_PAGOS} months' order by fecha desc`);
    const ahora = Date.now();
    const p = leerPaquete();
    return {
      app: 'lumina',
      version_app: p.version || '',
      version_estandar: VERSION_ESTANDAR,
      generado: new Date(ahora).toISOString(),
      cuentas: opticas.map((a) => {
        const estado = estadoCentral(a, ahora);
        return {
          id: String(a.id), negocio: a.nombre, email: a.email || '', estado,
          alta: a.alta, fin_prueba: a.fin_prueba,
          // el próximo cobro es cuando se termina lo que ya pagó
          proximo_cobro: estado === 'activa' ? a.pagado_dia : null,
          ultimo_pago: a.ultimo_pago, ultimo_uso: a.ultimo_uso,
          usuarios: 1, // en LUMINA cada óptica es un solo usuario
        };
      }),
      pagos: pagos.map((x) => ({
        id: x.id, cuenta_id: String(x.optico_id), fecha: x.dia,
        monto_ars: Number(x.monto) || 0,
        monto_usd: 0, // LUMINA guarda el cobro en pesos; Sua Central lo convierte con su dólar
        estado: 'aprobado', // solo se guardan los cobros acreditados
        medio: x.origen === 'mercadopago' ? 'mercado_pago' : 'manual',
      })),
      base_de_datos,
      dependencias: {
        node: process.versions.node,
        vite: limpia(p.devDependencies?.vite),
        react: limpia(p.dependencies?.react),
      },
    };
  }, { publica: true });

  ruta('POST', '/central/accion', async ({ db, req, body }) => {
    exigirClave(req);
    const accion = String(body.accion || '');
    if (!ACCIONES.includes(accion)) fail(400, 'Acción desconocida');
    const id = String(body.cuenta_id || '');
    if (!UUID.test(id)) fail(400, 'cuenta_id inválido');
    const [a] = await db.query('select id, exento, suspendida, mp_preapproval_id, mp_estado from public.profiles where id = $1', [id]);
    if (!a) fail(404, 'Cuenta no encontrada');

    let detalle = null;
    if (accion === 'marcar_sin_cargo') {
      // sin cargo = no se le cobra: si tenía el débito automático, se da de baja en Mercado Pago
      if (a.mp_estado === 'authorized' && a.mp_preapproval_id && process.env.MP_ACCESS_TOKEN) {
        await cancelarEnMercadoPago(db, fail, a);
        detalle = { debito_cancelado: true };
      }
      await db.query('update public.profiles set exento = true where id = $1', [id]);
    } else if (accion === 'quitar_sin_cargo') {
      await db.query('update public.profiles set exento = false where id = $1', [id]);
    } else if (accion === 'extender_prueba') {
      const dias = Math.trunc(Number(body.dias));
      if (!(dias >= 1 && dias <= 365)) fail(400, 'dias tiene que ser un número entre 1 y 365');
      await db.query(`update public.profiles set prueba_hasta = greatest(coalesce(prueba_hasta, now()), now()) + make_interval(days => $2::int) where id = $1`, [id, dias]);
      detalle = { dias };
    } else if (accion === 'suspender') {
      await db.query('update public.profiles set suspendida = true where id = $1', [id]);
    } else if (accion === 'reactivar') {
      await db.query('update public.profiles set suspendida = false where id = $1', [id]);
    }
    await db.query('insert into public.central_registro (cuenta_id, accion, detalle) values ($1, $2, $3)', [id, accion, detalle ? JSON.stringify(detalle) : null]);
    const [n] = await db.query('select prueba_hasta, pagado_hasta, exento, suspendida, mp_estado from public.profiles where id = $1', [id]);
    return { ok: true, cuenta_id: id, accion, estado: estadoCentral(n) };
  }, { publica: true });
}
