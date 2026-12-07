import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Store, CreditCard, Clock, AlertTriangle } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { fecha, money } from '../lib/format';
import { APP_NAME } from '../lib/constants';
import { Badge, Button, Card, ErrorBox, Input, LoadingBlock, Modal, PageHeader, StatCard } from '../components/ui';
import { ESTADOS } from './Suscripcion';

// Panel del dueño de la app (emails en ADMIN_USUARIOS): todas las ópticas, quién paga y quién no.
export default function Admin() {
  const { esAdmin, suscripcion } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [pago, setPago] = useState(null);

  const cargar = useCallback(() => api('/admin/opticas').then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { if (esAdmin) cargar(); }, [esAdmin, cargar]);

  if (suscripcion && !esAdmin) return <Navigate to="/" replace />;

  const exento = async (a) => {
    try {
      await api(`/admin/opticas/${a.id}`, { method: 'PATCH', body: { exento: !a.exento } });
      toast.success(a.exento ? 'Ahora paga suscripción' : 'Marcada sin cargo'); cargar();
    } catch (e) { toast.error(e.message); }
  };

  if (error && !data) return <div><PageHeader title="Administración" /><ErrorBox>{error}</ErrorBox></div>;
  if (!data) return <LoadingBlock />;
  const n = (est) => data.filter((a) => a.estado === est).length;
  const pagando = data.filter((a) => a.mp_estado === 'authorized').length;

  return (
    <div>
      <PageHeader title="Administración" subtitle={`Todas las ópticas que usan ${APP_NAME}.`} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Ópticas" value={data.length} icon={Store} hint={`${n('exento')} sin cargo`} />
        <StatCard label="Con débito automático" value={pagando} icon={CreditCard} tone="green" hint={`≈ ${money(pagando * (data[0]?.precio || 0))} por mes (USD ${pagando * (data[0]?.precio_usd || 0)})`} />
        <StatCard label="En prueba" value={n('prueba')} icon={Clock} tone="violet" />
        <StatCard label="Vencidas" value={n('gracia') + n('vencida')} icon={AlertTriangle} tone="red" hint={`${n('vencida')} en solo lectura`} />
      </div>

      <Card className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-3">Óptica</th><th className="px-5 py-3">Dueño</th><th className="px-5 py-3">Estado</th>
              <th className="px-5 py-3">Mercado Pago</th><th className="px-5 py-3 text-right">Actividad 30 d</th>
              <th className="px-5 py-3 text-right">Cobrado</th><th className="px-5 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.map((a) => (
              <tr key={a.id} className="align-top">
                <td className="px-5 py-3"><p className="font-medium text-slate-900">{a.nombre}</p><p className="text-xs text-slate-500">Alta {fecha(a.created_at)}</p></td>
                <td className="px-5 py-3"><p className="text-slate-800">{a.dueno || '—'}</p><p className="text-xs text-slate-500">{a.dueno_email}</p></td>
                <td className="px-5 py-3">
                  <Badge color={ESTADOS[a.estado].color} className="whitespace-nowrap">{ESTADOS[a.estado].label}</Badge>
                  {a.vence && <p className="mt-1 text-xs text-slate-500">hasta {fecha(a.vence)}</p>}
                </td>
                <td className="px-5 py-3">
                  {a.mp_estado
                    ? <><p className="text-slate-800">{a.mp_estado === 'authorized' ? 'Débito activo' : a.mp_estado}</p><p className="text-xs text-slate-500">{a.mp_email}</p></>
                    : <span className="text-slate-400">—</span>}
                </td>
                <td className="px-5 py-3 text-right text-slate-700">
                  <p className="tabular-nums">{a.recetas_30d} recetas</p>
                  <p className="text-xs text-slate-500">{a.pacientes_30d} pacientes · {a.turnos_30d} turnos</p>
                </td>
                <td className="px-5 py-3 text-right font-semibold tabular-nums text-slate-900">{money(a.cobrado)}</td>
                <td className="whitespace-nowrap px-5 py-3 text-right">
                  <Button size="sm" variant="ghost" onClick={() => setPago(a)}>Pago manual</Button>
                  <Button size="sm" variant="ghost" onClick={() => exento(a)}>{a.exento ? 'Quitar sin cargo' : 'Sin cargo'}</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <PagoManual a={pago} onClose={() => setPago(null)} onOk={() => { setPago(null); cargar(); }} />
    </div>
  );
}

function PagoManual({ a, onClose, onOk }) {
  const toast = useToast();
  const [dias, setDias] = useState('30');
  const [monto, setMonto] = useState('');
  const [cargando, setCargando] = useState(false);
  useEffect(() => { if (a) { setDias('30'); setMonto(''); } }, [a]);
  const enviar = async (e) => {
    e.preventDefault();
    setCargando(true);
    try {
      await api(`/admin/opticas/${a.id}`, { method: 'PATCH', body: { sumar_dias: Number(dias), monto: Number(monto) || 0 } });
      toast.success('Pago registrado'); onOk();
    } catch (err) { toast.error(err.message); } finally { setCargando(false); }
  };
  return (
    <Modal open={!!a} onClose={onClose} title={`Pago manual · ${a?.nombre || ''}`} size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="form-pm" loading={cargando}>Guardar</Button></>}>
      <form id="form-pm" onSubmit={enviar} className="space-y-3">
        <p className="text-sm text-slate-600">Para cuando te pagan en efectivo o por transferencia: suma días de uso desde lo que ya tenía pago y registra el pago.</p>
        <Input label="Días a sumar" type="number" min="1" required value={dias} onChange={(e) => setDias(e.target.value)} />
        <Input label="Monto cobrado" type="number" min="0" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="Ej: 16500" />
      </form>
    </Modal>
  );
}
