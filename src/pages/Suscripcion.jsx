import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, CreditCard, ExternalLink, Receipt } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { fecha, money } from '../lib/format';
import { APP_NAME } from '../lib/constants';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorBox, Input, LoadingBlock, Modal, PageHeader } from '../components/ui';

export const ESTADOS = {
  exento: { label: 'Sin cargo', color: 'green' },
  activa: { label: 'Activa', color: 'green' },
  prueba: { label: 'Prueba gratis', color: 'blue' },
  gracia: { label: 'Vencida · días de gracia', color: 'amber' },
  vencida: { label: 'Solo lectura', color: 'red' },
};

const INCLUYE = [
  'Pacientes y fichas sin límite',
  'Recetas, cobros, señas y comprobantes',
  'Agenda de turnos',
  'Inventario y caja',
  'Funciona en compu, tablet y celular',
];

export default function Suscripcion() {
  const { refrescar } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [pagar, setPagar] = useState(false);
  const [cancelar, setCancelar] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const volvio = useRef(params.get('volver') === '1');

  const cargar = useCallback(() => api('/suscripcion').then(setData).catch((e) => setError(e.message)), []);

  useEffect(() => {
    if (volvio.current) {
      // al volver de Mercado Pago, sincronizamos para ver el estado al instante
      volvio.current = false;
      setParams({}, { replace: true });
      api('/suscripcion/sincronizar', { method: 'POST' })
        .then(() => toast.success('¡Listo! Revisamos tu suscripción'))
        .catch((e) => toast.error(e.message))
        .finally(() => { cargar(); refrescar(); });
    } else {
      cargar();
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const confirmarCancelar = async () => {
    setCancelando(true);
    try {
      await api('/suscripcion/cancelar', { method: 'POST' });
      toast.success('Suscripción cancelada');
      setCancelar(false); cargar(); refrescar();
    } catch (e) { toast.error(e.message); } finally { setCancelando(false); }
  };

  if (error && !data) return <div><PageHeader title="Suscripción" /><ErrorBox>{error}</ErrorBox></div>;
  if (!data) return <LoadingBlock />;
  const e = ESTADOS[data.estado];
  const suscripto = data.mp_estado === 'authorized';

  return (
    <div>
      <PageHeader title="Suscripción" subtitle={`Tu plan de ${APP_NAME} y tus pagos.`} />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card className="p-5">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-base font-semibold text-slate-900">Estado de tu cuenta</h2>
            <Badge color={e.color}>{e.label}</Badge>
          </div>
          <p className="mt-3 text-sm text-slate-600">{textoEstado(data)}</p>

          {suscripto && (
            <div className="mt-4 flex items-start gap-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <span>Débito automático activo con Mercado Pago{data.mp_email ? ` (${data.mp_email})` : ''}. Se cobran USD {data.precio_usd} por mes en pesos (hoy {money(data.precio)}), no tenés que hacer nada.</span>
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-2">
            {data.estado !== 'exento' && !suscripto && (
              data.configurado
                ? <Button icon={CreditCard} onClick={() => setPagar(true)}>Suscribirme con Mercado Pago</Button>
                : <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Los pagos online todavía no están habilitados.</p>
            )}
            {suscripto && <Button variant="secondary" onClick={() => setCancelar(true)}>Cancelar suscripción</Button>}
          </div>
        </Card>

        <div className="rounded-xl bg-slate-900 p-5 text-white shadow-card">
          <p className="text-sm text-slate-300">Plan {APP_NAME}</p>
          {data.precio_lista_usd && (
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-slate-400 line-through">USD {data.precio_lista_usd}</span>
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-300">{Math.round((1 - data.precio_usd / data.precio_lista_usd) * 100)}% OFF · precio promocional</span>
            </p>
          )}
          {data.precio ? (
            <>
              <p className="mt-1 text-3xl font-bold tracking-tight">USD {data.precio_usd}<span className="text-base font-medium text-slate-400"> /mes</span></p>
              <p className="mt-1 text-sm text-slate-300">Hoy son <b className="text-white">{money(data.precio)}</b> al dólar {data.dolar_tipo} ({money(data.dolar)})</p>
            </>
          ) : (
            <p className="mt-1 text-3xl font-bold tracking-tight">USD {data.precio_usd || 10}<span className="text-base font-medium text-slate-400"> /mes</span></p>
          )}
          <ul className="mt-4 space-y-2 text-sm">
            {INCLUYE.map((x) => <li key={x} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-400" />{x}</li>)}
          </ul>
          <p className="mt-4 text-xs text-slate-400">Se cobra en pesos y el monto se ajusta al dólar {data.dolar_tipo || 'oficial'} del día. Pagás con tarjeta de crédito, débito o dinero en cuenta de Mercado Pago. Cancelás cuando quieras.</p>
        </div>
      </div>

      <Card className="mt-6">
        <CardHeader title="Pagos" icon={Receipt} />
        {!data.pagos.length ? <EmptyState icon={Receipt} title="Todavía no hay pagos" /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-5 py-3">Fecha</th><th className="px-5 py-3">Medio</th><th className="px-5 py-3">Cubre hasta</th><th className="px-5 py-3 text-right">Monto</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.pagos.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3 text-slate-700">{fecha(p.fecha)}</td>
                    <td className="px-5 py-3 text-slate-700">{p.origen === 'manual' ? 'Pago directo' : 'Mercado Pago'}</td>
                    <td className="px-5 py-3 text-slate-700">{p.cubre_hasta ? fecha(p.cubre_hasta) : '—'}</td>
                    <td className="px-5 py-3 text-right font-semibold tabular-nums text-slate-900">{money(p.monto)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <PagarModal open={pagar} onClose={() => setPagar(false)} data={data} />
      <Modal open={cancelar} onClose={() => setCancelar(false)} title="¿Cancelar la suscripción?" size="sm"
        footer={<><Button variant="secondary" onClick={() => setCancelar(false)}>No</Button><Button variant="danger" loading={cancelando} onClick={confirmarCancelar}>Sí, cancelar</Button></>}>
        <p className="text-sm text-slate-600">No se te va a cobrar más. Podés seguir usando todo hasta {data.vence ? fecha(data.vence) : 'el fin del período pago'}; después la cuenta queda en solo lectura.</p>
      </Modal>
    </div>
  );
}

function textoEstado(d) {
  const dias = (n) => `${n} ${n === 1 ? 'día' : 'días'}`;
  switch (d.estado) {
    case 'exento': return 'Tu cuenta no tiene cargo. Podés usar todo sin pagar.';
    case 'activa': return `Está todo al día. Tu cuenta está paga hasta el ${fecha(d.vence)}.`;
    case 'prueba': return d.suscripto
      ? `Estás en la prueba gratis (te quedan ${dias(d.dias)}). El primer cobro es cuando termina.`
      : `Estás en la prueba gratis: te quedan ${dias(d.dias)}. Suscribite antes de que termine para no cortar el uso.`;
    case 'gracia': return `Tu ${d.motivo === 'prueba' ? 'prueba gratis terminó' : 'suscripción venció'}. Podés seguir usando todo ${dias(d.dias)} más; después la cuenta queda en solo lectura hasta que pagues.`;
    default: return 'La cuenta está en solo lectura: podés ver tus datos, pero no cargar ni modificar nada. Suscribite y se reactiva apenas se acredita el pago.';
  }
}

function PagarModal({ open, onClose, data }) {
  const { user } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  useEffect(() => { if (open) { setEmail(data.mp_email || user?.email || ''); setError(''); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const enviar = async (e) => {
    e.preventDefault();
    setCargando(true); setError('');
    try { const { url } = await api('/suscripcion/iniciar', { method: 'POST', body: { email } }); window.location.href = url; }
    catch (err) { setError(err.message); setCargando(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Suscribirme con Mercado Pago" size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="form-mp" loading={cargando} icon={ExternalLink}>Ir a Mercado Pago</Button></>}>
      <form id="form-mp" onSubmit={enviar} className="space-y-3">
        <p className="text-sm text-slate-600">
          Te llevamos a Mercado Pago para que cargues la tarjeta. Se cobran <b>USD {data.precio_usd} por mes</b> en pesos
          (hoy <b>{money(data.precio)}</b>) de forma automática{data.estado === 'prueba' ? ', recién cuando termina tu prueba gratis' : ''}.
          El monto se ajusta al dólar {data.dolar_tipo} del día.
        </p>
        <Input label="Email de tu cuenta de Mercado Pago" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)}
          hint="Tiene que ser el mismo con el que entrás a Mercado Pago." />
        <ErrorBox>{error}</ErrorBox>
      </form>
    </Modal>
  );
}
