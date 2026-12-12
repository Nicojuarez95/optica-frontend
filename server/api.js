// API de LUMINA (funciones /api de Vercel). Todo lo demás lo hace el navegador directo contra Supabase con RLS;
// acá solo vive lo que necesita secretos: la suscripción con Mercado Pago y el panel de administración.
// Regla de oro: la óptica sale siempre del token de sesión de Supabase, nunca de algo que mande el cliente.
import { getDb } from './db.js';
import { esAdmin, estadoSuscripcion, rutasSuscripcion } from './suscripcion.js';
import { rutasCentral } from './central.js';

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, msg) => { throw new HttpError(status, msg); };

/** Valida el token de sesión contra Supabase Auth y devuelve { id, email }. */
async function usuarioDeSupabase(token) {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  const u = await r.json();
  return u?.id ? { id: u.id, email: u.email } : null;
}

async function usuarioDesdeToken(db, req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) fail(401, 'Iniciá sesión');
  const au = await usuarioDeSupabase(token);
  if (!au) fail(401, 'La sesión venció, volvé a ingresar');
  const [p] = await db.query(
    'select id, name, email, prueba_hasta, pagado_hasta, exento, suspendida, mp_estado from public.profiles where id = $1', [au.id]);
  if (!p) fail(401, 'Usuario inexistente');
  const { prueba_hasta, pagado_hasta, exento, suspendida, mp_estado, ...resto } = p;
  const u = { ...resto, email: au.email || p.email };
  return { ...u, suscripcion: estadoSuscripcion({ prueba_hasta, pagado_hasta, exento, suspendida, mp_estado }), es_admin: esAdmin(u) };
}

/* ---------------- rutas ---------------- */
const rutas = [];
const ruta = (metodo, patron, fn, { publica = false } = {}) => {
  const claves = [];
  const re = new RegExp('^' + patron.replace(/:(\w+)/g, (_, k) => { claves.push(k); return '([^/]+)'; }) + '/?$');
  rutas.push({ metodo, re, claves, fn, publica });
};

// Datos de la sesión: estado de la suscripción y si es administrador
ruta('GET', '/yo', async ({ db, u }) => {
  // último uso de la cuenta (lo lee Sua Central): se anota a lo sumo una vez por hora
  await db.query(`update public.profiles set ultimo_acceso = now() where id = $1 and (ultimo_acceso is null or ultimo_acceso < now() - interval '1 hour')`, [u.id])
    .catch((e) => console.error('último acceso', e.message));
  return { id: u.id, email: u.email, suscripcion: u.suscripcion, es_admin: u.es_admin };
});

rutasSuscripcion({ ruta, fail });

// Sua Central (panel del dueño de LUMINA)
rutasCentral({ ruta, fail });

/* ---------------- handler ---------------- */
async function leerBody(req) {
  if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

export async function handle(req, res) {
  const enviar = (status, data) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(data));
  };
  try {
    const url = new URL(req.url, 'http://x');
    const ruta_ = (url.searchParams.get('__path') !== null ? '/' + url.searchParams.get('__path') : url.pathname.replace(/^\/api/, '')) || '/';
    url.searchParams.delete('__path');
    const q = Object.fromEntries(url.searchParams);
    const metodo = req.method.toUpperCase();
    let encontrada = null; const p = {};
    for (const r of rutas) {
      if (r.metodo !== metodo) continue;
      const m = ruta_.match(r.re);
      if (m) { encontrada = r; r.claves.forEach((k, i) => (p[k] = decodeURIComponent(m[i + 1]))); break; }
    }
    if (!encontrada) return enviar(404, { error: 'Ruta no encontrada' });
    const body = ['POST', 'PUT', 'PATCH'].includes(metodo) ? await leerBody(req) : {};
    const db = await getDb();
    const u = encontrada.publica ? null : await usuarioDesdeToken(db, req);
    // Cuenta vencida: solo lectura. Acá solo hay rutas de suscripción (siempre permitidas) y de admin;
    // el bloqueo de los datos de la óptica lo hace Postgres (trigger exigir_suscripcion → HTTP 402).
    if (u && metodo !== 'GET' && !u.suscripcion.puede_escribir && !u.es_admin && !/^\/(suscripcion|yo)(\/|$)/.test(ruta_)) {
      if (u.suscripcion.motivo === 'suspendida') fail(402, 'Tu cuenta está suspendida y quedó en solo lectura. Escribinos para reactivarla.');
      fail(402, 'Tu cuenta está en solo lectura porque venció la suscripción. Pagala desde "Suscripción" para seguir cargando datos.');
    }
    const data = await encontrada.fn({ db, u, q, p, body, req });
    return enviar(200, data);
  } catch (e) {
    if (e instanceof HttpError) return enviar(e.status, { error: e.message });
    if (e instanceof SyntaxError) return enviar(400, { error: 'Datos inválidos' });
    console.error(e);
    return enviar(500, { error: 'Error interno, probá de nuevo' });
  }
}
