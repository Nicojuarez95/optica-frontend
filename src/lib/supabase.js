import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !key) {
  console.error('Faltan VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY en el entorno.');
}

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true },
});

/** Devuelve data o lanza un Error con mensaje legible en español. */
export function unwrap({ data, error }) {
  if (error) throw new Error(traducirError(error));
  return data;
}

export function traducirError(error) {
  const msg = error?.message || String(error);
  if (error?.code === 'PT402') return msg; // cuenta en solo lectura (suscripción vencida)
  if (error?.code === '23505' && msg.includes('comprobante')) return 'Ese número de comprobante ya fue usado para este paciente.';
  if (error?.code === '23505') return 'Ya existe un registro con esos datos.';
  if (error?.code === '23514') return 'Algún valor no es válido (revisá montos y campos obligatorios).';
  if (msg.includes('Invalid login credentials')) return 'Email o contraseña incorrectos.';
  if (msg.includes('User already registered')) return 'Ya existe una cuenta con ese email.';
  if (msg.includes('Email not confirmed')) return 'Tenés que confirmar tu email antes de ingresar. Revisá tu bandeja de entrada.';
  if (msg.includes('Password should be')) return 'La contraseña debe tener al menos 6 caracteres.';
  return msg;
}
