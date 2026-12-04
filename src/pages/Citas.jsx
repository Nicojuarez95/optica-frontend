import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarPlus, ChevronLeft, ChevronRight, CalendarDays, Pencil, Trash2, Clock } from 'lucide-react';
import { supabase, unwrap } from '../lib/supabase';
import { useToast } from '../components/Toast';
import { Badge, Button, Card, ConfirmDialog, EmptyState, IconButton, LoadingBlock, PageHeader } from '../components/ui';
import CitaForm from '../components/CitaForm';
import { ESTADOS_CITA, ESTADO_CITA_COLOR } from '../lib/constants';
import { hora, hoyISO, rangoDias, toISODate } from '../lib/format';

const addDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return toISODate(new Date(y, m - 1, d + n)); };
const lunes = (iso) => { const [y, m, d] = iso.split('-').map(Number); const dt = new Date(y, m - 1, d); const wd = (dt.getDay() + 6) % 7; return toISODate(new Date(y, m - 1, d - wd)); };

export default function Citas() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [vista, setVista] = useState('semana');
  const [base, setBase] = useState(hoyISO());
  const [estado, setEstado] = useState('');
  const [citas, setCitas] = useState(null);
  const [editar, setEditar] = useState(null);
  const [borrar, setBorrar] = useState(null);
  const [busy, setBusy] = useState(false);
  const nuevo = params.get('nuevo') === '1';

  const [desde, hasta] = vista === 'dia' ? [base, base] : [lunes(base), addDays(lunes(base), 6)];

  const cargar = useCallback(async () => {
    setCitas(null);
    const [ini, fin] = rangoDias(desde, hasta);
    let q = supabase.from('citas').select('*, pacientes(nombre_completo, telefono)').gte('fecha_hora', ini).lte('fecha_hora', fin).order('fecha_hora');
    if (estado) q = q.eq('estado', estado);
    const { data } = await q;
    setCitas(data || []);
  }, [desde, hasta, estado]);

  useEffect(() => { cargar(); }, [cargar]);

  const porDia = useMemo(() => {
    const map = new Map();
    for (let d = desde; d <= hasta; d = addDays(d, 1)) map.set(d, []);
    for (const c of citas || []) {
      const k = toISODate(new Date(c.fecha_hora));
      if (map.has(k)) map.get(k).push(c);
    }
    return [...map.entries()];
  }, [citas, desde, hasta]);

  const cambiarEstado = async (c, nuevoEstado) => {
    try {
      unwrap(await supabase.from('citas').update({ estado: nuevoEstado }).eq('id', c.id));
      setCitas((x) => x.map((y) => (y.id === c.id ? { ...y, estado: nuevoEstado } : y)));
      toast.success(`Turno marcado como “${nuevoEstado}”`);
    } catch (e) { toast.error(e.message); }
  };

  const eliminar = async () => {
    setBusy(true);
    try {
      unwrap(await supabase.from('citas').delete().eq('id', borrar.id));
      setCitas((x) => x.filter((y) => y.id !== borrar.id));
      toast.success('Turno eliminado');
      setBorrar(null);
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  const titulo = vista === 'dia'
    ? new Date(`${base}T12:00`).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
    : `${new Date(`${desde}T12:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })} – ${new Date(`${hasta}T12:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' })}`;

  const cerrarNuevo = () => { params.delete('nuevo'); setParams(params, { replace: true }); };

  return (
    <div>
      <PageHeader title="Agenda" subtitle="Turnos de tus pacientes" actions={<Button icon={CalendarPlus} onClick={() => setParams({ nuevo: '1' })}>Nuevo turno</Button>} />

      <Card className="mb-6 flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <IconButton icon={ChevronLeft} label="Anterior" onClick={() => setBase(addDays(base, vista === 'dia' ? -1 : -7))} />
          <Button size="sm" variant="secondary" onClick={() => setBase(hoyISO())}>Hoy</Button>
          <IconButton icon={ChevronRight} label="Siguiente" onClick={() => setBase(addDays(base, vista === 'dia' ? 1 : 7))} />
          <span className="ml-2 text-sm font-semibold first-letter:uppercase text-slate-900">{titulo}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={base} onChange={(e) => e.target.value && setBase(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
          <select value={estado} onChange={(e) => setEstado(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
            <option value="">Todos los estados</option>
            {ESTADOS_CITA.map((e) => <option key={e}>{e}</option>)}
          </select>
          <div className="flex rounded-lg border border-slate-300 p-0.5">
            {[['dia', 'Día'], ['semana', 'Semana']].map(([k, l]) => (
              <button key={k} onClick={() => setVista(k)} className={`rounded-md px-3 py-1 text-xs font-medium ${vista === k ? 'bg-brand-600 text-white' : 'text-slate-600'}`}>{l}</button>
            ))}
          </div>
        </div>
      </Card>

      {!citas ? <LoadingBlock /> : citas.length === 0 && vista === 'dia' ? (
        <Card><EmptyState icon={CalendarDays} title="Sin turnos" description="No hay turnos en esta fecha." action={<Button variant="secondary" icon={CalendarPlus} onClick={() => setParams({ nuevo: '1' })}>Agendar</Button>} /></Card>
      ) : (
        <div className="space-y-4">
          {porDia.map(([dia, lista]) => (vista === 'semana' && lista.length === 0 ? (
            <div key={dia} className="flex items-center gap-3 px-1 text-sm text-slate-400">
              <span className="w-32 first-letter:uppercase">{new Date(`${dia}T12:00`).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
              <span className="h-px flex-1 bg-slate-200" /> <span className="text-xs">sin turnos</span>
            </div>
          ) : (
            <Card key={dia}>
              {vista === 'semana' && (
                <div className={`border-b border-slate-100 px-5 py-2.5 text-sm font-semibold first-letter:uppercase ${dia === hoyISO() ? 'text-brand-700' : 'text-slate-700'}`}>
                  {new Date(`${dia}T12:00`).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })} {dia === hoyISO() && <Badge color="blue" className="ml-2">Hoy</Badge>}
                </div>
              )}
              <ul className="divide-y divide-slate-100">
                {lista.map((c) => (
                  <li key={c.id} className="flex flex-col gap-3 px-5 py-3 sm:flex-row sm:items-center">
                    <div className="flex w-20 flex-shrink-0 items-center gap-1.5 text-sm font-semibold text-slate-900"><Clock className="h-4 w-4 text-slate-400" />{hora(c.fecha_hora)}</div>
                    <div className="min-w-0 flex-1">
                      <Link to={`/pacientes/${c.paciente_id}`} className="font-medium text-slate-900 hover:text-brand-700">{c.pacientes?.nombre_completo}</Link>
                      <p className="text-xs text-slate-500">{c.tipo_cita} · {c.duracion_minutos} min{c.pacientes?.telefono ? ` · ${c.pacientes.telefono}` : ''}{c.notas ? ` · ${c.notas}` : ''}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge color={ESTADO_CITA_COLOR[c.estado]} className="hidden sm:inline-flex">{c.estado}</Badge>
                      <select value={c.estado} onChange={(e) => cambiarEstado(c, e.target.value)} className="rounded-lg border border-slate-300 py-1 pl-2 pr-7 text-xs" aria-label="Cambiar estado">
                        {ESTADOS_CITA.map((e) => <option key={e}>{e}</option>)}
                      </select>
                      <IconButton icon={Pencil} label="Editar" onClick={() => setEditar(c)} />
                      <IconButton icon={Trash2} label="Eliminar" tone="red" onClick={() => setBorrar(c)} />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )))}
        </div>
      )}

      {nuevo && <CitaForm open fechaSugerida={base !== hoyISO() ? new Date(`${base}T10:00`) : undefined} onClose={cerrarNuevo} onSaved={cargar} />}
      {editar && <CitaForm open cita={editar} onClose={() => setEditar(null)} onSaved={cargar} />}
      <ConfirmDialog open={!!borrar} title="Eliminar turno" message={`¿Eliminar el turno de ${borrar?.pacientes?.nombre_completo || 'este paciente'}?`} loading={busy} onClose={() => setBorrar(null)} onConfirm={eliminar} />
    </div>
  );
}
