// Suscripción mensual de LUMINA: prueba gratis + cobro automático con Mercado Pago (Suscripciones / preapproval, sin plan).
// La cuenta que paga es la óptica (una fila de `profiles`). Adaptado de Mostrador.
//
// Variables de entorno:
//   MP_ACCESS_TOKEN  credencial de producción de la aplicación de Mercado Pago (APP_USR-...)
//   PRECIO_USD       precio mensual en dólares (por defecto 10), cobrado en pesos al dólar del día (ver dolar.js)
//   DOLAR_TIPO       cotización: oficial (por defecto), blue, bolsa, tarjeta
//   PRECIO_LISTA_USD precio de lista en dólares para mostrar tachado (opcional)
//   APP_URL          URL pública de la app (para volver desde Mercado Pago)
//   CRON_SECRET      lo manda Vercel Cron para el chequeo diario
//   ADMIN_USUARIOS   emails (separados por coma) que ven el panel de administración

import { randomUUID } from 'node:crypto';
import { precioDelMes } from './dolar.js';

const DIA = 86_400_000;
export const DIAS_GRACIA = 3;
const MP_API = 'https://api.mercadopago.com';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const t = (d) => (d ? new Date(d).getTime() : 0);
const sumarMes = (ms) => { const d = new Date(ms); d.setMonth(d.getMonth() + 1); return d; };

/**
 * Estado de la cuenta a partir de la fila de la óptica. Función pura.
 * La misma regla está en SQL (public.puede_escribir) para bloquear las escrituras del navegador.
 */
export function estadoSuscripcion(a, { ahora = Date.now(), precio = null } = {}) {
  // `precio` viene de precioDelMes() (pesos al dólar del día); sin él, el estado igual se calcula
  const base = { ...(precio || { precio: null }), suscripto: a.mp_estado === 'authorized' };
  // suspendida desde Sua Central: solo lectura hasta que se reactive, pague o no
  if (a.suspendida) return { ...base, estado: 'vencida', motivo: 'suspendida', puede_escribir: false };
  if (a.exento) return { ...base, estado: 'exento', puede_escribir: true };
  const pagado = t(a.pagado_hasta), prueba = t(a.prueba_hasta);
  if (pagado > ahora) return { ...base, estado: 'activa', vence: new Date(pagado).toISOString(), dias: Math.ceil((pagado - ahora) / DIA), puede_escribir: true };
  if (prueba > ahora) return { ...base, estado: 'prueba', vence: new Date(prueba).toISOString(), dias: Math.ceil((prueba - ahora) / DIA), puede_escribir: true };
  const fin = Math.max(pagado, prueba);
  const finGracia = fin + DIAS_GRACIA * DIA;
  const motivo = pagado ? 'pago' : 'prueba';
  if (finGracia > ahora) return { ...base, estado: 'gracia', motivo, vence: new Date(finGracia).toISOString(), dias: Math.ceil((finGracia - ahora) / DIA), puede_escribir: true };
  return { ...base, estado: 'vencida', motivo, puede_escribir: false };
}

export const esAdmin = (u) =>
  (process.env.ADMIN_USUARIOS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean).includes(String(u?.email || '').toLowerCase());

/* ---------------- Mercado Pago ---------------- */
async function mp(fail, path, { method = 'GET', body } = {}) {
  const token = process.env.MP_ACCESS_TOKEN;
  if (!token) fail(503, 'Los pagos online todavía no están habilitados.');
  const r = await fetch(MP_API + path, {
    method,
    headers: {
      Authorization: `Bearer ${token}`, 'Content-Type': 'application/json',
      ...(method === 'POST' ? { 'X-Idempotency-Key': randomUUID() } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error('Mercado Pago', method, path, r.status, JSON.stringify(data).slice(0, 500));
    const msg = String(data.message || '');
    if (/payer|collector|same user|yourself/i.test(msg)) {
      fail(400, 'Ese email no corresponde a una cuenta de Mercado Pago de Argentina que pueda pagar. Usá el email con el que entrás a tu Mercado Pago.');
    }
    fail(502, msg ? `Mercado Pago: ${msg}` : 'No se pudo conectar con Mercado Pago, probá de nuevo');
  }
  return data;
}

/**
 * Trae la suscripción de Mercado Pago y acredita los cobros nuevos (idempotente: cada cobro es una fila en `pagos`).
 * Nunca confía en lo que llega por el webhook: siempre vuelve a consultar a Mercado Pago con nuestra credencial.
 */
export async function sincronizarPreapproval(db, fail, id) {
  const pre = await mp(fail, `/preapproval/${encodeURIComponent(id)}`);
  const oid = String(pre.external_reference || '');
  if (!UUID.test(oid)) return null;
  const [a] = await db.query('select id, mp_preapproval_id from public.profiles where id = $1', [oid]);
  if (!a) return null;

  // Solo pisamos la suscripción guardada si es la misma o si esta quedó autorizada (evita que una vieja pendiente la reemplace)
  if (a.mp_preapproval_id === pre.id || pre.status === 'authorized' || !a.mp_preapproval_id) {
    await db.query('update public.profiles set mp_preapproval_id = $1, mp_estado = $2, mp_email = coalesce($3, mp_email) where id = $4',
      [pre.id, pre.status, pre.payer_email || null, oid]);
  }

  const s = pre.summarized || {};
  const cobros = Number(s.charged_quantity) || 0;
  for (let n = 1; n <= cobros; n++) {
    await db.tx(async (tx) => {
      const nuevo = await tx.query(
        `insert into public.pagos (id, optico_id, monto, fecha) values ($1, $2, $3, coalesce($4::timestamptz, now()))
         on conflict (id) do nothing returning id`,
        [`${pre.id}#${n}`, oid, Number(s.last_charged_amount) || Number(pre.auto_recurring?.transaction_amount) || 0, n === cobros ? s.last_charged_date || null : null]);
      if (!nuevo.length) return;
      const [al] = await tx.query('select pagado_hasta, prueba_hasta from public.profiles where id = $1 for update', [oid]);
      // cada cobro suma un mes desde lo que ya estaba pago (o desde el fin de la prueba / hoy)
      const desde = Math.max(t(al.pagado_hasta), t(al.prueba_hasta), Date.now());
      const hasta = sumarMes(desde);
      await tx.query('update public.profiles set pagado_hasta = $1 where id = $2', [hasta.toISOString(), oid]);
      await tx.query('update public.pagos set cubre_hasta = $1 where id = $2', [hasta.toISOString(), `${pre.id}#${n}`]);
    });
  }
  return { oid, pre };
}

/** Da de baja el débito automático en Mercado Pago. Lo ya pagado se respeta hasta pagado_hasta. */
export async function cancelarEnMercadoPago(db, fail, a) {
  const pre = await mp(fail, `/preapproval/${encodeURIComponent(a.mp_preapproval_id)}`, { method: 'PUT', body: { status: 'cancelled' } });
  await db.query('update public.profiles set mp_estado = $1 where id = $2', [pre.status || 'cancelled', a.id]);
}

/* ---------------- rutas ---------------- */
export function rutasSuscripcion({ ruta, fail }) {
  const filaOptica = async (db, id) =>
    (await db.query(
      `select id, name, email, coalesce(nullif(trim(nombre_optica), ''), nullif(trim(name), ''), email) as nombre,
              prueba_hasta, pagado_hasta, exento, suspendida, mp_preapproval_id, mp_estado, mp_email
         from public.profiles where id = $1`, [id]))[0];

  ruta('GET', '/suscripcion', async ({ db, u }) => {
    let a = await filaOptica(db, u.id);
    const precio = await precioDelMes(db);
    let est = estadoSuscripcion(a, { precio });
    // si tiene suscripción en MP y no figura activa, revisamos por si ya se cobró
    if (a.mp_preapproval_id && process.env.MP_ACCESS_TOKEN && !['activa', 'exento'].includes(est.estado)) {
      try { await sincronizarPreapproval(db, fail, a.mp_preapproval_id); a = await filaOptica(db, u.id); est = estadoSuscripcion(a, { precio }); }
      catch (e) { console.error('sync', e.message); }
    }
    const pagos = await db.query('select id, monto, origen, fecha, cubre_hasta from public.pagos where optico_id = $1 order by fecha desc limit 24', [u.id]);
    return { ...est, mp_estado: a.mp_estado, mp_email: a.mp_email, configurado: !!process.env.MP_ACCESS_TOKEN, dias_gracia: DIAS_GRACIA, pagos };
  });

  ruta('POST', '/suscripcion/iniciar', async ({ db, u, body, req }) => {
    const email = String(body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Poné el email de tu cuenta de Mercado Pago');
    const a = await filaOptica(db, u.id);
    if (a.exento) fail(400, 'Tu cuenta no necesita suscripción');
    const precio = await precioDelMes(db);
    if (!precio) fail(503, 'No pudimos obtener la cotización del dólar. Probá de nuevo en unos minutos.');
    if (a.mp_estado === 'authorized') fail(400, 'Ya tenés una suscripción activa');
    const appUrl = (process.env.APP_URL || `https://${req.headers['x-forwarded-host'] || req.headers.host}`).replace(/\/$/, '');
    // si todavía le quedan días (prueba o pago), el primer cobro es cuando se terminan
    const inicio = Math.max(t(a.prueba_hasta), t(a.pagado_hasta));
    const pre = await mp(fail, '/preapproval', {
      method: 'POST',
      body: {
        reason: `Óptica · ${a.nombre}`.slice(0, 120),
        external_reference: String(a.id),
        payer_email: email,
        back_url: `${appUrl}/suscripcion?volver=1`,
        status: 'pending',
        auto_recurring: {
          frequency: 1, frequency_type: 'months',
          transaction_amount: precio.precio, currency_id: 'ARS',
          ...(inicio > Date.now() + 3_600_000 ? { start_date: new Date(inicio).toISOString() } : {}),
        },
      },
    });
    await db.query('update public.profiles set mp_preapproval_id = $1, mp_estado = $2, mp_email = $3 where id = $4', [pre.id, pre.status, email, a.id]);
    return { url: pre.init_point };
  });

  ruta('POST', '/suscripcion/sincronizar', async ({ db, u }) => {
    const a = await filaOptica(db, u.id);
    if (a.mp_preapproval_id) await sincronizarPreapproval(db, fail, a.mp_preapproval_id);
    return estadoSuscripcion(await filaOptica(db, u.id), { precio: await precioDelMes(db) });
  });

  ruta('POST', '/suscripcion/cancelar', async ({ db, u }) => {
    const a = await filaOptica(db, u.id);
    if (!a.mp_preapproval_id || a.mp_estado !== 'authorized') fail(400, 'No tenés una suscripción activa');
    await cancelarEnMercadoPago(db, fail, a);
    return { ok: true }; // lo ya pagado se respeta hasta pagado_hasta
  });

  // Aviso de Mercado Pago (Webhooks de la aplicación, evento "Planes y suscripciones")
  ruta('POST', '/mp/webhook', async ({ db, q, body }) => {
    const tipo = String(body.type || body.topic || q.type || q.topic || '');
    const id = body.data?.id || q['data.id'] || q.id;
    if (!id) return { ok: true };
    // Siempre respondemos 200 (avisos simulados o de recursos inexistentes); si algo falla, lo corrige el cron diario.
    try {
      if (tipo.includes('authorized_payment')) {
        const pago = await mp(fail, `/authorized_payments/${encodeURIComponent(id)}`);
        if (pago.preapproval_id) await sincronizarPreapproval(db, fail, pago.preapproval_id);
      } else if (tipo.includes('preapproval')) {
        await sincronizarPreapproval(db, fail, id);
      }
    } catch (e) {
      console.error('webhook', tipo, id, e.message);
      return { ok: false, recibido: true };
    }
    return { ok: true };
  }, { publica: true });

  // Chequeo diario (Vercel Cron): revisa todas las suscripciones vivas por si se perdió algún aviso
  ruta('GET', '/cron/suscripciones', async ({ db, req }) => {
    if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) fail(401, 'No autorizado');
    const filas = await db.query(`select mp_preapproval_id from public.profiles where mp_preapproval_id is not null and mp_estado in ('authorized', 'pending', 'paused')`);
    // el monto de cada débito automático se ajusta al dólar del día (Mercado Pago cobra el monto vigente)
    const precio = await precioDelMes(db);
    let ok = 0, actualizadas = 0;
    for (const f of filas) {
      try {
        const r = await sincronizarPreapproval(db, fail, f.mp_preapproval_id);
        ok++;
        if (precio && r?.pre?.status === 'authorized' && Number(r.pre.auto_recurring?.transaction_amount) !== precio.precio) {
          await mp(fail, `/preapproval/${encodeURIComponent(r.pre.id)}`, {
            method: 'PUT', body: { auto_recurring: { transaction_amount: precio.precio, currency_id: 'ARS' } },
          });
          actualizadas++;
        }
      } catch (e) { console.error('cron', e.message); }
    }
    return { revisadas: ok, actualizadas, precio: precio?.precio ?? null, dolar: precio?.dolar ?? null };
  }, { publica: true });

  /* ---- panel de administración (solo ADMIN_USUARIOS) ---- */
  const soloAdmin = (u) => { if (!esAdmin(u)) fail(403, 'No autorizado'); };

  ruta('GET', '/admin/opticas', async ({ db, u }) => {
    soloAdmin(u);
    const filas = await db.query(
      `select p.id, coalesce(nullif(trim(p.nombre_optica), ''), '—') as nombre, p.name as dueno, p.email as dueno_email,
              p.created_at, p.prueba_hasta, p.pagado_hasta, p.exento, p.suspendida, p.mp_estado, p.mp_email,
              (select count(*)::int from public.prescripciones x where x.optico_id = p.id and x.created_at > now() - interval '30 days') as recetas_30d,
              (select count(*)::int from public.citas x where x.optico_id = p.id and x.created_at > now() - interval '30 days') as turnos_30d,
              (select count(*)::int from public.pacientes x where x.optico_id = p.id and x.created_at > now() - interval '30 days') as pacientes_30d,
              (select coalesce(sum(monto), 0) from public.pagos g where g.optico_id = p.id) as cobrado
         from public.profiles p
        order by p.created_at desc`);
    const precio = await precioDelMes(db);
    return filas.map((a) => ({ ...a, ...estadoSuscripcion(a, { precio }) }));
  });

  ruta('PATCH', '/admin/opticas/:id', async ({ db, u, p, body }) => {
    soloAdmin(u);
    if (!UUID.test(p.id)) fail(404, 'Óptica no encontrada');
    const a = await filaOptica(db, p.id);
    if (!a) fail(404, 'Óptica no encontrada');
    if (typeof body.exento === 'boolean') await db.query('update public.profiles set exento = $1 where id = $2', [body.exento, a.id]);
    const dias = Math.trunc(Number(body.sumar_dias) || 0);
    if (dias) {
      if (dias < 0 || dias > 3660) fail(400, 'Cantidad de días inválida');
      // pago manual (efectivo / transferencia): suma días desde lo que ya estaba pago o desde hoy
      const desde = Math.max(t(a.pagado_hasta), t(a.prueba_hasta), Date.now());
      const hasta = new Date(desde + dias * DIA).toISOString();
      await db.tx(async (tx) => {
        await tx.query('update public.profiles set pagado_hasta = $1 where id = $2', [hasta, a.id]);
        await tx.query(`insert into public.pagos (id, optico_id, monto, origen, cubre_hasta) values ($1, $2, $3, 'manual', $4)`,
          [`manual-${a.id}-${Date.now()}`, a.id, Math.max(0, Number(body.monto) || 0), hasta]);
      });
    }
    return { ok: true };
  });
}
