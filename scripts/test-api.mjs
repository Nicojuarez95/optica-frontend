// Pruebas de la suscripción con PGlite en memoria (mismas migraciones que Supabase) y Mercado Pago simulado.
// Uso: npm test
import http from 'node:http';
import assert from 'node:assert/strict';

delete process.env.DATABASE_URL;
process.env.MP_ACCESS_TOKEN = 'TEST-falso';
process.env.ADMIN_USUARIOS = 'nico@admin.test, otro-admin@x.com';
process.env.CRON_SECRET = 'cron-test';
process.env.PRECIO_USD = '10';
delete process.env.PRECIO_LISTA_USD;
process.env.DOLAR_TIPO = 'oficial';
process.env.APP_URL = 'https://lumina.test';
process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_ANON_KEY = 'anon';

// ---- Supabase Auth simulado: token = "tok-<uuid>" ----
const usuarios = {}; // token -> { id, email }
// ---- Mercado Pago simulado ----
const mpSubs = {};
const mpLlamadas = [];
// ---- dolarapi.com simulado ----
let dolarVenta = 1645, dolarApiCaida = false;
const llamadasDolar = [];
const fetchReal = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } });
  const u = String(url);
  if (u.startsWith('https://supabase.test/auth/v1/user')) {
    const tok = (opts.headers?.Authorization || '').replace('Bearer ', '');
    return usuarios[tok] ? json(usuarios[tok]) : json({ msg: 'invalid JWT' }, 401);
  }
  if (u.startsWith('https://dolarapi.com/v1/dolares/')) {
    llamadasDolar.push(u);
    if (dolarApiCaida) return json({ error: 'caído' }, 500);
    return json({ moneda: 'USD', casa: 'oficial', compra: dolarVenta - 50, venta: dolarVenta, fechaActualizacion: '2026-12-04T18:00:00.000Z' });
  }
  if (!u.startsWith('https://api.mercadopago.com')) return fetchReal(url, opts);
  mpLlamadas.push({ method: opts.method || 'GET', path: new URL(u).pathname, headers: opts.headers });
  const path = new URL(u).pathname;
  if (opts.method === 'POST' && path === '/preapproval') {
    const b = JSON.parse(opts.body);
    if (b.payer_email.startsWith('sin-mp')) return json({ message: 'Invalid payer_email: cannot operate between different countries' }, 400);
    const id = 'pre' + (Object.keys(mpSubs).length + 1);
    mpSubs[id] = { id, status: 'pending', ...b, init_point: 'https://mp.test/checkout/' + id, summarized: { charged_quantity: 0 } };
    return json(mpSubs[id], 201);
  }
  const m = path.match(/^\/preapproval\/(\w+)$/);
  if (m && mpSubs[m[1]]) { if (opts.method === 'PUT') Object.assign(mpSubs[m[1]], JSON.parse(opts.body)); return json(mpSubs[m[1]]); }
  const ap = path.match(/^\/authorized_payments\/(\w+)$/);
  if (ap) return json({ id: ap[1], preapproval_id: 'pre1' });
  return json({ message: 'not found' }, 404);
};

const { handle } = await import('../server/api.js');
const { getDb } = await import('../server/db.js');
const { _olvidarCotizacion, aPesos } = await import('../server/dolar.js');
const db = await getDb();
const server = http.createServer(handle).listen(0);
const base = `http://localhost:${server.address().port}/api`;

let ok = 0;
const paso = () => ok++;
async function call(token, method, path, body, esperado = 200, headers = {}) {
  const r = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json();
  assert.equal(r.status, esperado, `${method} ${path} → ${r.status} ${JSON.stringify(data)}`);
  paso();
  return data;
}

/** Crea un usuario de Supabase (el trigger crea su óptica en profiles) y devuelve { id, token }. */
async function crearOptica(email, nombre, optica) {
  const [{ id }] = await db.query(
    `insert into auth.users (email, raw_user_meta_data) values ($1, jsonb_build_object('name', $2::text)) returning id`, [email, nombre]);
  if (optica) await db.query('update public.profiles set nombre_optica = $1 where id = $2', [optica, id]);
  usuarios['tok-' + id] = { id, email };
  return { id, token: 'tok-' + id };
}

/** Ejecuta SQL como lo hace el navegador: rol authenticated con el usuario en el JWT (RLS + triggers activos). */
async function comoUsuario(uid, sql, params = []) {
  return db.raw.transaction(async (t) => {
    await t.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
    await t.query('set local role authenticated');
    return (await t.query(sql, params)).rows;
  });
}
async function codigoError(fn) {
  try { await fn(); } catch (e) { return e.code; }
  return null;
}

const A = await crearOptica('fer@optica.test', 'Fernanda', 'Óptica Centro');
const B = await crearOptica('ana@optica.test', 'Ana', 'Óptica Norte');
const ADMIN = await crearOptica('nico@admin.test', 'Nico', 'LUMINA');

// ---------- prueba gratis ----------
let yo = await call(A.token, 'GET', '/yo');
assert.equal(yo.suscripcion.estado, 'prueba'); assert.equal(yo.suscripcion.dias, 7);
// precio: 10 USD al dólar oficial de hoy, redondeado a la centena
assert.equal(aPesos(10, 1645), 16500); assert.equal(aPesos(10, 1612), 16100); paso();
let sus0 = await call(A.token, 'GET', '/suscripcion');
assert.equal(sus0.precio, 16500); assert.equal(sus0.precio_usd, 10); assert.equal(sus0.dolar, 1645); assert.equal(sus0.dolar_tipo, 'oficial');
assert.equal(sus0.precio_lista, null);
await call(B.token, 'GET', '/suscripcion');
assert.equal(llamadasDolar.length, 1, 'la cotización se cachea');
assert.equal(yo.es_admin, false);
assert.equal((await call(ADMIN.token, 'GET', '/yo')).es_admin, true);
await call(null, 'GET', '/yo', null, 401);
await call('tok-falso', 'GET', '/yo', null, 401);
await call(A.token, 'GET', '/admin/opticas', null, 403);

// el óptico no puede marcarse como pago ni escribir pagos (solo el servidor)
assert.equal(await codigoError(() => comoUsuario(A.id, `update public.profiles set exento = true where id = $1`, [A.id])), '42501'); paso();
assert.equal(await codigoError(() => comoUsuario(A.id, `update public.profiles set pagado_hasta = now() + interval '1 year' where id = $1`, [A.id])), '42501'); paso();
assert.equal(await codigoError(() => comoUsuario(A.id, `insert into public.pagos (id, optico_id, monto) values ('x', $1, 1)`, [A.id])), '42501'); paso();
await comoUsuario(A.id, `update public.profiles set telefono = '123' where id = $1`, [A.id]); paso(); // sus datos sí
const [pac] = await comoUsuario(A.id, `insert into public.pacientes (nombre_completo) values ('Juan Pérez') returning id`); paso();

// ---------- prueba → gracia → vencida ----------
await db.query(`update public.profiles set prueba_hasta = now() - interval '2 days' where id = $1`, [A.id]);
yo = await call(A.token, 'GET', '/yo');
assert.equal(yo.suscripcion.estado, 'gracia'); assert.equal(yo.suscripcion.dias, 1); assert.equal(yo.suscripcion.motivo, 'prueba');
await comoUsuario(A.id, `insert into public.pacientes (nombre_completo) values ('En gracia')`); paso(); // en gracia sigue usando todo

await db.query(`update public.profiles set prueba_hasta = now() - interval '4 days' where id = $1`, [A.id]);
yo = await call(A.token, 'GET', '/yo');
assert.equal(yo.suscripcion.estado, 'vencida'); assert.equal(yo.suscripcion.puede_escribir, false);
// escribir da 402 (PT402 → PostgREST responde HTTP 402) en todas las tablas; leer funciona
assert.equal(await codigoError(() => comoUsuario(A.id, `insert into public.pacientes (nombre_completo) values ('Bloqueado')`)), 'PT402'); paso();
assert.equal(await codigoError(() => comoUsuario(A.id, `update public.pacientes set telefono = '1' where id = $1`, [pac.id])), 'PT402'); paso();
assert.equal(await codigoError(() => comoUsuario(A.id, `delete from public.pacientes where id = $1`, [pac.id])), 'PT402'); paso();
assert.equal(await codigoError(() => comoUsuario(A.id, `insert into public.inventario (nombre_producto, tipo_producto, precio_venta) values ('Armazón', 'Armazón', 1)`)), 'PT402'); paso();
assert.equal(await codigoError(() => comoUsuario(A.id, `insert into public.citas (paciente_id, fecha_hora) values ($1, now())`, [pac.id])), 'PT402'); paso();
assert.equal(await codigoError(() => comoUsuario(A.id, `insert into public.prescripciones (paciente_id, diagnostico) values ($1, 'Miopía')`, [pac.id])), 'PT402'); paso();
assert.equal(await codigoError(() => comoUsuario(A.id, `update public.profiles set telefono = '9' where id = $1`, [A.id])), 'PT402'); paso();
assert.equal((await comoUsuario(A.id, 'select * from public.pacientes')).length, 2); paso();
// la regla SQL coincide con la de JS
assert.equal((await db.query('select public.puede_escribir($1) as p', [A.id]))[0].p, false); paso();
// otra óptica no se ve afectada y no ve los datos de A
await comoUsuario(B.id, `insert into public.pacientes (nombre_completo) values ('Paciente de B')`); paso();
assert.equal((await comoUsuario(B.id, 'select * from public.pacientes')).length, 1); paso();
assert.equal((await call(B.token, 'GET', '/yo')).suscripcion.estado, 'prueba');

// ---------- suscribirse con Mercado Pago ----------
await call(A.token, 'POST', '/suscripcion/iniciar', { email: 'mal' }, 400);
const errMp = await call(A.token, 'POST', '/suscripcion/iniciar', { email: 'sin-mp@x.com' }, 400);
assert.match(errMp.error, /no corresponde a una cuenta de Mercado Pago/);
const ini = await call(A.token, 'POST', '/suscripcion/iniciar', { email: 'Fer@MP.com' });
assert.equal(ini.url, 'https://mp.test/checkout/pre1');
assert.equal(mpSubs.pre1.auto_recurring.transaction_amount, 16500);
assert.equal(mpSubs.pre1.auto_recurring.currency_id, 'ARS');
assert.equal(mpSubs.pre1.auto_recurring.frequency_type, 'months');
assert.equal(mpSubs.pre1.auto_recurring.start_date, undefined, 'vencida: cobra ya');
assert.equal(mpSubs.pre1.external_reference, A.id);
assert.equal(mpSubs.pre1.payer_email, 'fer@mp.com');
assert.equal(mpSubs.pre1.reason, 'Óptica · Óptica Centro');
assert.equal(mpSubs.pre1.back_url, 'https://lumina.test/suscripcion?volver=1');
assert.equal(mpSubs.pre1.status, 'pending');
assert.match(mpLlamadas.find((l) => l.method === 'POST').headers['X-Idempotency-Key'], /^[0-9a-f-]{36}$/);
// B todavía está en prueba: el primer cobro es cuando termina
await call(B.token, 'POST', '/suscripcion/iniciar', { email: 'ana@mp.com' });
const [pb] = await db.query('select prueba_hasta from public.profiles where id = $1', [B.id]);
assert.equal(new Date(mpSubs.pre2.auto_recurring.start_date).getTime(), new Date(pb.prueba_hasta).getTime());

// Mercado Pago autoriza y cobra; avisa por webhook (repetido: no debe sumar doble)
Object.assign(mpSubs.pre1, { status: 'authorized', summarized: { charged_quantity: 1, last_charged_amount: 16500, last_charged_date: new Date().toISOString() } });
await call(null, 'POST', '/mp/webhook', { type: 'subscription_preapproval', data: { id: 'pre1' } });
await call(null, 'POST', '/mp/webhook', { type: 'subscription_preapproval', data: { id: 'pre1' } });
await call(null, 'POST', '/mp/webhook?type=subscription_authorized_payment&data.id=777', {});
await call(null, 'POST', '/mp/webhook', { type: 'subscription_preapproval', data: { id: 'no-existe' } }); // siempre 200
await call(null, 'POST', '/mp/webhook', {});
let sus = await call(A.token, 'GET', '/suscripcion');
assert.equal(sus.estado, 'activa'); assert.equal(sus.pagos.length, 1); assert.ok(sus.dias >= 28 && sus.dias <= 31, 'un mes pago');
assert.equal(sus.mp_estado, 'authorized'); assert.equal(sus.configurado, true);
await comoUsuario(A.id, `insert into public.pacientes (nombre_completo) values ('Ya pagó')`); paso(); // se desbloquea

// segundo cobro
mpSubs.pre1.summarized.charged_quantity = 2;
await call(A.token, 'POST', '/suscripcion/sincronizar');
sus = await call(A.token, 'GET', '/suscripcion');
assert.equal(sus.pagos.length, 2); assert.ok(sus.dias >= 58, 'dos meses pagos');
await call(A.token, 'POST', '/suscripcion/iniciar', { email: 'fer@mp.com' }, 400); // ya suscripto

// cancelar: respeta lo pagado
await call(A.token, 'POST', '/suscripcion/cancelar');
sus = await call(A.token, 'GET', '/suscripcion');
assert.equal(sus.mp_estado, 'cancelled'); assert.equal(sus.estado, 'activa');
assert.equal(mpSubs.pre1.status, 'cancelled');
await call(A.token, 'POST', '/suscripcion/cancelar', null, 400);

// cron: el débito automático activo se ajusta al dólar del día
Object.assign(mpSubs.pre2, { status: 'authorized' });
dolarVenta = 1700; _olvidarCotizacion();
await call(null, 'GET', '/cron/suscripciones', null, 401);
await call(null, 'GET', '/cron/suscripciones', null, 401, { Authorization: 'Bearer otra' });
const cr = await call(null, 'GET', '/cron/suscripciones', null, 200, { Authorization: 'Bearer cron-test' });
assert.equal(cr.revisadas, 1); // solo pre2; pre1 quedó cancelada
assert.equal(cr.actualizadas, 1); assert.equal(cr.precio, 17000);
assert.equal(mpSubs.pre2.auto_recurring.transaction_amount, 17000);
assert.equal(mpSubs.pre1.auto_recurring.transaction_amount, 16500, 'la cancelada no se toca');
assert.equal((await call(null, 'GET', '/cron/suscripciones', null, 200, { Authorization: 'Bearer cron-test' })).actualizadas, 0, 'sin cambios no vuelve a actualizar');
// si dolarapi.com no responde, se usa la última cotización guardada
dolarApiCaida = true; _olvidarCotizacion();
assert.equal((await call(A.token, 'GET', '/suscripcion')).precio, 17000);
dolarApiCaida = false; _olvidarCotizacion();

// ---------- panel de administración ----------
const lista = await call(ADMIN.token, 'GET', '/admin/opticas');
assert.equal(lista.length, 3);
const fila = (l, id) => l.find((x) => x.id === id);
assert.equal(fila(lista, A.id).cobrado, 33000);
assert.equal(fila(lista, A.id).pacientes_30d, 3);
assert.equal(fila(lista, B.id).estado, 'prueba');
assert.equal(fila(lista, B.id).dueno_email, 'ana@optica.test');
await call(ADMIN.token, 'PATCH', `/admin/opticas/${B.id}`, { exento: true });
assert.equal((await call(B.token, 'GET', '/yo')).suscripcion.estado, 'exento');
await call(ADMIN.token, 'PATCH', `/admin/opticas/${B.id}`, { exento: false, sumar_dias: 30, monto: 14999 });
const b2 = fila(await call(ADMIN.token, 'GET', '/admin/opticas'), B.id);
assert.ok(b2.dias >= 36, 'prueba + 30 días'); assert.equal(b2.cobrado, 14999); assert.equal(b2.estado, 'activa');
assert.equal((await call(B.token, 'GET', '/suscripcion')).pagos[0].origen, 'manual');
await call(A.token, 'PATCH', `/admin/opticas/${B.id}`, { exento: true }, 403);
await call(ADMIN.token, 'PATCH', '/admin/opticas/no-existe', { exento: true }, 404);

// sin token de Mercado Pago: la pantalla avisa que no está habilitado
delete process.env.MP_ACCESS_TOKEN;
assert.equal((await call(B.token, 'GET', '/suscripcion')).configurado, false);
await call(A.token, 'POST', '/suscripcion/iniciar', { email: 'x@y.com' }, 503);

// ---------- Sua Central ----------
{
  const CLAVE = (await import('node:crypto')).randomBytes(32).toString('base64url');
  process.env.CENTRAL_API_KEY = CLAVE;
  await call(null, 'GET', '/central/resumen', null, 401);
  await call('clave-equivocada-pero-bien-larga-0000', 'GET', '/central/resumen', null, 401);
  await call(A.token, 'GET', '/central/resumen', null, 401); // la sesión de una óptica no sirve
  await call(null, 'POST', '/central/accion', { accion: 'suspender', cuenta_id: B.id }, 401);

  const C = await crearOptica('caro@optica.test', 'Caro', 'Óptica Sur');
  await call(C.token, 'GET', '/yo'); // anota el último uso
  const res = await call(CLAVE, 'GET', '/central/resumen');
  const esFecha = (v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v);
  assert.deepEqual(Object.keys(res).sort(), ['app', 'base_de_datos', 'cuentas', 'dependencias', 'generado', 'pagos', 'version_app', 'version_estandar']);
  assert.equal(res.app, 'lumina'); assert.equal(res.version_app, '2.0.0'); assert.equal(res.version_estandar, 1);
  assert.ok(!Number.isNaN(Date.parse(res.generado)));
  const [{ n: opticas }] = await db.query('select count(*)::int as n from public.profiles');
  assert.equal(res.cuentas.length, opticas);
  for (const c of res.cuentas) {
    // solo datos de la cuenta de la óptica
    assert.deepEqual(Object.keys(c).sort(), ['alta', 'email', 'estado', 'fin_prueba', 'id', 'negocio', 'proximo_cobro', 'ultimo_pago', 'ultimo_uso', 'usuarios']);
    assert.ok(['prueba', 'activa', 'vencida', 'cancelada', 'sin_cargo'].includes(c.estado));
    assert.ok([c.alta, c.fin_prueba, c.proximo_cobro, c.ultimo_pago, c.ultimo_uso].every(esFecha));
    assert.equal(c.usuarios, 1);
  }
  const cC = res.cuentas.find((c) => c.id === C.id);
  assert.deepEqual([cC.negocio, cC.email, cC.estado, cC.proximo_cobro, cC.ultimo_pago], ['Óptica Sur', 'caro@optica.test', 'prueba', null, null]);
  assert.ok(cC.ultimo_uso && cC.alta && cC.fin_prueba, 'último uso, alta y fin de prueba');
  assert.ok(res.pagos.length > 0 && res.pagos.every((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.fecha) && p.estado === 'aprobado' && p.monto_usd === 0 && ['mercado_pago', 'manual'].includes(p.medio)));
  assert.ok(res.pagos.every((p) => Object.keys(p).sort().join() === 'cuenta_id,estado,fecha,id,medio,monto_ars,monto_usd'));
  assert.ok(res.base_de_datos.ok === true && res.base_de_datos.latencia_ms >= 0 && res.base_de_datos.migraciones_pendientes === 0);
  assert.ok(res.dependencias.node && res.dependencias.vite && res.dependencias.react);
  const cuantos = res.pagos.length;
  await db.query(`insert into public.pagos (id, optico_id, monto, fecha) values ('viejo', $1, 100, now() - interval '14 months')`, [C.id]);
  assert.equal((await call(CLAVE, 'GET', '/central/resumen')).pagos.length, cuantos, 'solo los últimos 13 meses');
  const conPago = res.cuentas.find((c) => c.ultimo_pago);
  assert.ok(conPago, 'alguna cuenta tiene último pago');

  const accion = (b, esperado) => call(CLAVE, 'POST', '/central/accion', b, esperado);
  const estadoDe = async (id) => (await call(CLAVE, 'GET', '/central/resumen')).cuentas.find((c) => c.id === id).estado;
  await accion({ accion: 'borrar_todo', cuenta_id: C.id }, 400);
  await accion({ accion: 'suspender', cuenta_id: 'no-es-un-id' }, 400);
  await accion({ accion: 'suspender', cuenta_id: '00000000-0000-4000-8000-000000000000' }, 404);
  await accion({ accion: 'extender_prueba', cuenta_id: C.id }, 400);

  // suspender: solo lectura para el servidor y para el navegador (trigger de Postgres)
  await comoUsuario(C.id, `insert into public.pacientes (nombre_completo) values ('Antes de suspender')`);
  assert.equal((await accion({ accion: 'suspender', cuenta_id: C.id })).estado, 'vencida');
  const sus = (await call(C.token, 'GET', '/yo')).suscripcion;
  assert.deepEqual([sus.estado, sus.motivo, sus.puede_escribir], ['vencida', 'suspendida', false]);
  assert.equal(await codigoError(() => comoUsuario(C.id, `insert into public.pacientes (nombre_completo) values ('No debería')`)), 'PT402'); paso();
  assert.equal((await comoUsuario(C.id, 'select count(*)::int as n from public.pacientes'))[0].n, 1, 'suspendida: sigue pudiendo ver'); paso();
  // sin cargo no le gana a la suspensión
  await accion({ accion: 'marcar_sin_cargo', cuenta_id: C.id });
  assert.equal(await estadoDe(C.id), 'vencida');
  assert.equal(await codigoError(() => comoUsuario(C.id, `insert into public.pacientes (nombre_completo) values ('Tampoco')`)), 'PT402'); paso();
  assert.equal((await accion({ accion: 'reactivar', cuenta_id: C.id })).estado, 'sin_cargo');
  await comoUsuario(C.id, `insert into public.pacientes (nombre_completo) values ('Reactivada')`); paso();
  assert.equal((await call(C.token, 'GET', '/yo')).suscripcion.estado, 'exento');
  assert.equal((await accion({ accion: 'quitar_sin_cargo', cuenta_id: C.id })).estado, 'prueba');

  // extender prueba
  const antes = (await call(CLAVE, 'GET', '/central/resumen')).cuentas.find((c) => c.id === C.id).fin_prueba;
  await accion({ accion: 'extender_prueba', cuenta_id: C.id, dias: 10 });
  const despues = (await call(CLAVE, 'GET', '/central/resumen')).cuentas.find((c) => c.id === C.id).fin_prueba;
  assert.equal(Math.round((Date.parse(despues) - Date.parse(antes)) / 86_400_000), 10);
  assert.equal((await call(C.token, 'GET', '/yo')).suscripcion.dias, 17);
  await db.query(`update public.profiles set prueba_hasta = now() - interval '1 day' where id = $1`, [C.id]);
  assert.equal(await estadoDe(C.id), 'vencida', 'en días de gracia se informa vencida');
  assert.equal((await accion({ accion: 'extender_prueba', cuenta_id: C.id, dias: 3 })).estado, 'prueba');
  assert.equal((await call(C.token, 'GET', '/yo')).suscripcion.dias, 3, 'una prueba terminada se extiende desde hoy');

  // marcar sin cargo da de baja el débito automático
  process.env.MP_ACCESS_TOKEN = 'TEST-falso'; dolarApiCaida = false;
  const D = await crearOptica('dani@optica.test', 'Dani', 'Óptica Oeste');
  const { url } = await call(D.token, 'POST', '/suscripcion/iniciar', { email: 'dani@mp.test' });
  const preId = url.split('/').pop();
  mpSubs[preId].status = 'authorized';
  await call(D.token, 'POST', '/suscripcion/sincronizar');
  assert.equal((await accion({ accion: 'marcar_sin_cargo', cuenta_id: D.id })).estado, 'sin_cargo');
  assert.equal(mpSubs[preId].status, 'cancelled', 'se canceló el débito en Mercado Pago'); paso();

  // registro con fecha, que las ópticas no pueden leer ni tocar
  const reg = await db.query('select cuenta_id, accion, detalle, fecha from public.central_registro order by id');
  assert.deepEqual(reg.map((r) => r.accion), ['suspender', 'marcar_sin_cargo', 'reactivar', 'quitar_sin_cargo', 'extender_prueba', 'extender_prueba', 'marcar_sin_cargo']);
  assert.ok(reg.every((r) => r.fecha)); assert.equal(reg[4].detalle.dias, 10); assert.equal(reg[6].detalle.debito_cancelado, true);
  assert.ok(await codigoError(() => comoUsuario(C.id, 'select * from public.central_registro')), 'una óptica no puede leer el registro'); paso();
  assert.ok(await codigoError(() => comoUsuario(C.id, 'update public.profiles set suspendida = false, exento = true where id = $1', [C.id])), 'una óptica no puede tocar su suspensión'); paso();

  delete process.env.CENTRAL_API_KEY;
  await call(CLAVE, 'GET', '/central/resumen', null, 401);
  process.env.CENTRAL_API_KEY = 'corta';
  await call('corta', 'GET', '/central/resumen', null, 401);
}

server.close();
console.log(`✓ ${ok} pruebas pasaron`);
process.exit(0);
