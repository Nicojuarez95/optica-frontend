const moneyFmt = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2 });

export const money = (n) => moneyFmt.format(Number(n) || 0);

/** 'YYYY-MM-DD' -> 'DD/MM/YYYY' sin corrimientos por zona horaria. */
export function fecha(value) {
  if (!value) return '—';
  const s = String(value);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-AR');
}

export function fechaHora(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
}

export function hora(value) {
  if (!value) return '';
  return new Date(value).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function toISODate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Fecha local (YYYY-MM-DD) de hoy, con desplazamiento opcional en días. */
export function hoyISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return toISODate(d);
}

export function primerDiaMesISO() {
  const d = new Date();
  return toISODate(new Date(d.getFullYear(), d.getMonth(), 1));
}

/** Inicio y fin de un día local, en ISO UTC (para filtrar timestamptz). */
export function rangoDias(desdeISO, hastaISO = desdeISO) {
  const [y1, m1, d1] = desdeISO.split('-').map(Number);
  const [y2, m2, d2] = hastaISO.split('-').map(Number);
  return [new Date(y1, m1 - 1, d1, 0, 0, 0, 0).toISOString(), new Date(y2, m2 - 1, d2, 23, 59, 59, 999).toISOString()];
}

/** Valor para <input type="datetime-local"> */
export function toDatetimeLocal(value) {
  const d = value ? new Date(value) : new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function edad(fechaNac) {
  if (!fechaNac) return null;
  const [y, m, d] = String(fechaNac).slice(0, 10).split('-').map(Number);
  const hoy = new Date();
  let e = hoy.getFullYear() - y;
  if (hoy.getMonth() + 1 < m || (hoy.getMonth() + 1 === m && hoy.getDate() < d)) e--;
  return e;
}

export function iniciales(nombre = '') {
  return nombre.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || '?';
}

/** Convierte strings vacíos en null antes de guardar. */
export function limpiar(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) out[k] = typeof v === 'string' && v.trim() === '' ? null : v;
  return out;
}
