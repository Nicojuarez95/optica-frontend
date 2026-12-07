// Precio de la suscripción en dólares, cobrado en pesos al dólar del día (dolarapi.com, sin clave).
//
// Variables de entorno:
//   PRECIO_USD        precio mensual en dólares (por defecto 10)
//   PRECIO_LISTA_USD  precio de lista en dólares que se muestra tachado como promoción (opcional; vacío = sin tachado)
//   DOLAR_TIPO        cotización a usar: oficial (por defecto), blue, bolsa (MEP), tarjeta...
//
// La cotización se guarda en public.cotizacion_dolar: si dolarapi.com no responde, se usa la última conocida.

const DOLAR_API = 'https://dolarapi.com/v1/dolares';
const VIGENCIA = 60 * 60 * 1000; // 1 hora en memoria
let cache = null; // { venta, tipo, fecha, ts }

export const tipoDolar = () => (process.env.DOLAR_TIPO || 'oficial').trim().toLowerCase();
export const precioUsd = () => Number(process.env.PRECIO_USD) || 10;
const precioListaUsd = () => Number(process.env.PRECIO_LISTA_USD) || 0;

/** Para las pruebas: olvida la cotización en memoria. */
export function _olvidarCotizacion() { cache = null; }

/** Pesos redondeados a la centena: 10 USD × $1.645 = $16.450 → $16.500. */
export const aPesos = (usd, venta) => Math.round((usd * venta) / 100) * 100;

export async function cotizacion(db) {
  const tipo = tipoDolar();
  if (cache && cache.tipo === tipo && Date.now() - cache.ts < VIGENCIA) return cache;
  try {
    const r = await fetch(`${DOLAR_API}/${encodeURIComponent(tipo)}`, { signal: AbortSignal.timeout(5000) });
    const j = await r.json().catch(() => ({}));
    const venta = Number(j.venta);
    if (!r.ok || !(venta > 0)) throw new Error(`respuesta inválida (${r.status})`);
    cache = { venta, tipo, fecha: j.fechaActualizacion || new Date().toISOString(), ts: Date.now() };
    await db.query(
      `insert into public.cotizacion_dolar (tipo, venta, fecha, actualizado) values ($1, $2, $3, now())
       on conflict (tipo) do update set venta = excluded.venta, fecha = excluded.fecha, actualizado = now()`,
      [tipo, venta, cache.fecha]).catch((e) => console.error('guardar cotización', e.message));
    return cache;
  } catch (e) {
    console.error('dolarapi', tipo, e.message);
    const [f] = await db.query('select venta, fecha from public.cotizacion_dolar where tipo = $1', [tipo]);
    if (!f) return null;
    // última conocida; se reintenta en 10 minutos
    cache = { venta: Number(f.venta), tipo, fecha: new Date(f.fecha).toISOString(), ts: Date.now() - VIGENCIA + 10 * 60 * 1000 };
    return cache;
  }
}

/** Precio del mes en pesos al dólar de hoy, o null si nunca se pudo obtener la cotización. */
export async function precioDelMes(db) {
  const c = await cotizacion(db);
  if (!c) return null;
  const lista = precioListaUsd() > precioUsd() ? aPesos(precioListaUsd(), c.venta) : null;
  return {
    precio: aPesos(precioUsd(), c.venta),
    precio_usd: precioUsd(),
    precio_lista: lista,
    precio_lista_usd: lista ? precioListaUsd() : null,
    dolar: c.venta,
    dolar_tipo: c.tipo,
    dolar_fecha: c.fecha,
  };
}
