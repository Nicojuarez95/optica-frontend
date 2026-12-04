import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Pencil, Trash2, FilePlus2, CalendarPlus, Phone, Mail, MapPin, Briefcase, Cake, Stethoscope,
  StickyNote, Printer, Glasses, CalendarDays, HandCoins, MessageCircle,
} from 'lucide-react';
import { supabase, unwrap } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, ErrorBox, IconButton, Input, LoadingBlock, Modal, Select } from '../components/ui';
import PacienteForm from '../components/PacienteForm';
import PrescripcionForm from '../components/PrescripcionForm';
import CitaForm from '../components/CitaForm';
import { imprimirComprobante } from '../components/Comprobante';
import { ESTADO_CITA_COLOR, METODOS_PAGO } from '../lib/constants';
import { edad, fecha, fechaHora, iniciales, money } from '../lib/format';

export default function PacienteDetalle() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const toast = useToast();
  const [paciente, setPaciente] = useState(null);
  const [recetas, setRecetas] = useState([]);
  const [citas, setCitas] = useState([]);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('recetas');
  const [modal, setModal] = useState(null); // 'editar' | 'receta' | 'cita' | 'eliminar' | {cobro} | {borrarReceta}
  const [busy, setBusy] = useState(false);

  const cargar = useCallback(async () => {
    const [p, r, c] = await Promise.all([
      supabase.from('pacientes').select('*').eq('id', id).maybeSingle(),
      supabase.from('prescripciones').select('*').eq('paciente_id', id).order('fecha', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('citas').select('*').eq('paciente_id', id).order('fecha_hora', { ascending: false }),
    ]);
    if (p.error || !p.data) { setError(p.error?.message || 'Paciente no encontrado.'); return; }
    setPaciente(p.data); setRecetas(r.data || []); setCitas(c.data || []);
  }, [id]);

  useEffect(() => { cargar(); }, [cargar]);

  const eliminarPaciente = async () => {
    setBusy(true);
    try {
      unwrap(await supabase.from('pacientes').delete().eq('id', id));
      toast.success('Paciente eliminado');
      navigate('/pacientes', { replace: true });
    } catch (e) { toast.error(e.message); setBusy(false); }
  };

  const eliminarReceta = async (r) => {
    setBusy(true);
    try {
      unwrap(await supabase.from('prescripciones').delete().eq('id', r.id));
      setRecetas((x) => x.filter((y) => y.id !== r.id));
      toast.success('Receta eliminada');
      setModal(null);
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  if (error) return <div className="space-y-4"><BackLink /><ErrorBox>{error}</ErrorBox></div>;
  if (!paciente) return <LoadingBlock />;

  const saldoTotal = recetas.reduce((s, r) => s + Number(r.saldo_pendiente), 0);
  const ultima = recetas[0];
  const whatsapp = paciente.telefono ? `https://wa.me/${paciente.telefono.replace(/\D/g, '')}` : null;

  return (
    <div className="space-y-6">
      <BackLink />

      {/* Cabecera */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-4">
            <span className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-2xl bg-brand-600 text-lg font-bold text-white">{iniciales(paciente.nombre_completo)}</span>
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{paciente.nombre_completo}</h1>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500">
                {paciente.telefono && <span className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" />{paciente.telefono}</span>}
                {paciente.email && <span className="flex items-center gap-1.5"><Mail className="h-3.5 w-3.5" />{paciente.email}</span>}
                {paciente.fecha_nacimiento && <span className="flex items-center gap-1.5"><Cake className="h-3.5 w-3.5" />{edad(paciente.fecha_nacimiento)} años</span>}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Badge color="blue">Última visita: {fecha(paciente.ultima_visita)}</Badge>
                {saldoTotal > 0 && <Badge color="amber">Saldo pendiente: {money(saldoTotal)}</Badge>}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {whatsapp && <a href={whatsapp} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-emerald-700 shadow-sm hover:bg-emerald-50"><MessageCircle className="h-4 w-4" />WhatsApp</a>}
            <Button variant="secondary" icon={Pencil} onClick={() => setModal('editar')}>Editar</Button>
            <Button variant="secondary" icon={CalendarPlus} onClick={() => setModal('cita')}>Turno</Button>
            <Button icon={FilePlus2} onClick={() => setModal('receta')}>Nueva receta</Button>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Tabs */}
          <div className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-card">
            {[['recetas', `Recetas y ventas (${recetas.length})`, Glasses], ['turnos', `Turnos (${citas.length})`, CalendarDays]].map(([k, label, Icon]) => (
              <button key={k} onClick={() => setTab(k)} className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${tab === k ? 'bg-brand-50 text-brand-700' : 'text-slate-500 hover:text-slate-700'}`}>
                <Icon className="h-4 w-4" />{label}
              </button>
            ))}
          </div>

          {tab === 'recetas' && (recetas.length === 0 ? (
            <Card><EmptyState icon={Glasses} title="Sin recetas" description="Cargá la primera graduación y venta de este paciente." action={<Button icon={FilePlus2} onClick={() => setModal('receta')}>Nueva receta</Button>} /></Card>
          ) : recetas.map((r) => (
            <RecetaCard
              key={r.id}
              r={r}
              onPrint={() => imprimirComprobante(r, paciente, profile)}
              onCobro={() => setModal({ cobro: r })}
              onDelete={() => setModal({ borrarReceta: r })}
            />
          )))}

          {tab === 'turnos' && (
            <Card>
              {citas.length === 0 ? <EmptyState icon={CalendarDays} title="Sin turnos" action={<Button variant="secondary" icon={CalendarPlus} onClick={() => setModal('cita')}>Agendar turno</Button>} /> : (
                <ul className="divide-y divide-slate-100">
                  {citas.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-3">
                      <div>
                        <p className="text-sm font-medium text-slate-900">{fechaHora(c.fecha_hora)}</p>
                        <p className="text-xs text-slate-500">{c.tipo_cita}{c.notas ? ` · ${c.notas}` : ''}</p>
                      </div>
                      <Badge color={ESTADO_CITA_COLOR[c.estado]}>{c.estado}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>

        {/* Lateral: ficha */}
        <div className="space-y-6">
          {ultima && (
            <Card>
              <CardHeader title="Graduación vigente" icon={Glasses} subtitle={fecha(ultima.fecha)} />
              <div className="p-4"><TablaGraduacion r={ultima} /></div>
            </Card>
          )}
          <Card>
            <CardHeader title="Ficha" icon={StickyNote} />
            <dl className="space-y-4 p-5 text-sm">
              <Dato icon={MapPin} label="Dirección" value={paciente.direccion} />
              <Dato icon={Briefcase} label="Ocupación" value={paciente.ocupacion} />
              <Dato icon={Cake} label="Nacimiento" value={paciente.fecha_nacimiento && fecha(paciente.fecha_nacimiento)} />
              <Dato icon={Stethoscope} label="Antecedentes médicos" value={paciente.antecedentes_medicos} />
              <Dato icon={StickyNote} label="Notas" value={paciente.notas_adicionales} />
            </dl>
            <div className="border-t border-slate-100 px-5 py-3">
              <button onClick={() => setModal('eliminar')} className="flex items-center gap-2 text-xs font-medium text-red-600 hover:underline"><Trash2 className="h-3.5 w-3.5" />Eliminar paciente</button>
            </div>
          </Card>
        </div>
      </div>

      {modal === 'editar' && <PacienteForm open paciente={paciente} onClose={() => setModal(null)} onSaved={setPaciente} />}
      {modal === 'receta' && <PrescripcionForm open paciente={paciente} onClose={() => setModal(null)} onSaved={() => { cargar(); setTab('recetas'); }} />}
      {modal === 'cita' && <CitaForm open pacienteId={paciente.id} onClose={() => setModal(null)} onSaved={() => { cargar(); setTab('turnos'); }} />}
      {modal?.cobro && <CobroModal receta={modal.cobro} onClose={() => setModal(null)} onSaved={(nr) => setRecetas((x) => x.map((y) => (y.id === nr.id ? nr : y)))} />}
      <ConfirmDialog
        open={modal === 'eliminar'}
        title="Eliminar paciente"
        message={<>Se eliminará a <strong>{paciente.nombre_completo}</strong> junto con sus {recetas.length} recetas y {citas.length} turnos. Esta acción no se puede deshacer.</>}
        loading={busy}
        onClose={() => setModal(null)}
        onConfirm={eliminarPaciente}
      />
      <ConfirmDialog
        open={!!modal?.borrarReceta}
        title="Eliminar receta"
        message={<>¿Eliminar la receta del {fecha(modal?.borrarReceta?.fecha)} (comprobante {modal?.borrarReceta?.numero_comprobante || 'S/N'})?</>}
        loading={busy}
        onClose={() => setModal(null)}
        onConfirm={() => eliminarReceta(modal.borrarReceta)}
      />
    </div>
  );
}

function BackLink() {
  return <Link to="/pacientes" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" />Pacientes</Link>;
}

function Dato({ icon: Icon, label, value }) {
  return (
    <div className="flex gap-3">
      <Icon className="mt-0.5 h-4 w-4 flex-shrink-0 text-slate-400" />
      <div className="min-w-0">
        <dt className="text-xs text-slate-500">{label}</dt>
        <dd className="whitespace-pre-line break-words text-slate-800">{value || '—'}</dd>
      </div>
    </div>
  );
}

function TablaGraduacion({ r }) {
  const td = 'px-2 py-1.5 text-center font-mono';
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-xs text-slate-500">
          <tr><th className="px-2 py-1 text-left" /><th className="px-2 py-1">ESF</th><th className="px-2 py-1">CIL</th><th className="px-2 py-1">EJE</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          <tr><td className="px-2 py-1.5 font-semibold text-slate-700">OD</td><td className={td}>{r.od_esfera || '—'}</td><td className={td}>{r.od_cilindro || '—'}</td><td className={td}>{r.od_eje || '—'}</td></tr>
          <tr><td className="px-2 py-1.5 font-semibold text-slate-700">OI</td><td className={td}>{r.oi_esfera || '—'}</td><td className={td}>{r.oi_cilindro || '—'}</td><td className={td}>{r.oi_eje || '—'}</td></tr>
        </tbody>
      </table>
      {(r.adicion || r.dp) && (
        <p className="mt-2 flex gap-4 px-2 text-xs text-slate-500">
          {r.adicion && <span>ADD <strong className="font-mono text-slate-700">{r.adicion}</strong></span>}
          {r.dp && <span>DP <strong className="font-mono text-slate-700">{r.dp}</strong></span>}
        </p>
      )}
    </div>
  );
}

function RecetaCard({ r, onPrint, onCobro, onDelete }) {
  const saldo = Number(r.saldo_pendiente);
  return (
    <Card>
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">{fecha(r.fecha)} <span className="ml-2 font-mono text-xs font-normal text-slate-500">#{r.numero_comprobante || 'S/N'}</span></p>
          <p className="text-xs text-slate-500">{r.optometrista_responsable || '—'}{r.fecha_prometida ? ` · Entrega: ${r.fecha_prometida}` : ''}</p>
        </div>
        <div className="flex items-center gap-1">
          {saldo > 0 && <Button size="sm" variant="success" icon={HandCoins} onClick={onCobro}>Cobrar</Button>}
          <IconButton icon={Printer} label="Imprimir comprobante" tone="brand" onClick={onPrint} />
          <IconButton icon={Trash2} label="Eliminar receta" tone="red" onClick={onDelete} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Diagnóstico</p>
          <p className="mb-3 text-sm text-slate-800">{r.diagnostico}</p>
          <TablaGraduacion r={r} />
        </div>
        <div className="rounded-xl bg-slate-50 p-4 text-sm">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Venta</p>
          <p className="mb-3 text-slate-700">{r.descripcion_conceptos || '—'}</p>
          <dl className="space-y-1">
            <Fila k="Subtotal" v={money(r.subtotal)} />
            {Number(r.descuento_porcentaje) > 0 && <Fila k={`Descuento ${Number(r.descuento_porcentaje)}%`} v={`−${money(r.monto_descuento)}`} />}
            <Fila k="Total" v={money(r.total_neto)} strong />
            <Fila k={`Entregado (${r.metodo_pago || '—'})`} v={money(r.monto_entregado)} />
          </dl>
          <div className={`mt-3 flex items-center justify-between rounded-lg px-3 py-2 font-semibold ${saldo > 0 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
            <span>{saldo > 0 ? 'Saldo pendiente' : 'Pagado'}</span><span>{money(saldo)}</span>
          </div>
        </div>
      </div>
    </Card>
  );
}

function Fila({ k, v, strong }) {
  return <div className={`flex justify-between ${strong ? 'font-semibold text-slate-900' : 'text-slate-600'}`}><dt>{k}</dt><dd>{v}</dd></div>;
}

function CobroModal({ receta, onClose, onSaved }) {
  const toast = useToast();
  const [monto, setMonto] = useState(String(receta.saldo_pendiente));
  const [metodo, setMetodo] = useState(receta.metodo_pago || 'Efectivo');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const guardar = async (e) => {
    e.preventDefault();
    const m = parseFloat(monto);
    if (!m || m <= 0) return setError('Ingresá un monto mayor a 0.');
    if (m > Number(receta.saldo_pendiente) + 0.001) return setError(`No puede superar el saldo (${money(receta.saldo_pendiente)}).`);
    setLoading(true);
    try {
      const nr = unwrap(await supabase.from('prescripciones')
        .update({ monto_entregado: Number(receta.monto_entregado) + m, metodo_pago: metodo })
        .eq('id', receta.id).select().single());
      toast.success(`Cobro de ${money(m)} registrado`);
      onClose();
      onSaved(nr);
    } catch (err) { setError(err.message); } finally { setLoading(false); }
  };

  return (
    <Modal open onClose={onClose} size="sm" title="Registrar cobro" subtitle={`Comprobante #${receta.numero_comprobante || 'S/N'} · saldo ${money(receta.saldo_pendiente)}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="cobro-form" variant="success" loading={loading}>Registrar</Button></>}>
      <form id="cobro-form" onSubmit={guardar} className="space-y-4">
        <ErrorBox>{error}</ErrorBox>
        <Input label="Monto cobrado ($)" type="number" step="0.01" min="0" autoFocus value={monto} onChange={(e) => setMonto(e.target.value)} />
        <Select label="Método de pago" value={metodo} onChange={(e) => setMetodo(e.target.value)} options={METODOS_PAGO} />
      </form>
    </Modal>
  );
}
