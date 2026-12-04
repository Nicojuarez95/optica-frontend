import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Users, CalendarDays, AlertTriangle, TrendingUp, HandCoins, CalendarPlus, UserPlus, PackagePlus, ArrowRight, Clock, RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { Badge, Button, Card, CardHeader, EmptyState, LoadingBlock, StatCard } from '../components/ui';
import { ESTADO_CITA_COLOR } from '../lib/constants';
import { fecha, hora, hoyISO, money, primerDiaMesISO, rangoDias } from '../lib/format';

export default function Dashboard() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const cargar = useCallback(async () => {
    setLoading(true);
    const [ini, fin] = rangoDias(hoyISO());
    const [pac, citas, inv, mes, pendientes] = await Promise.all([
      supabase.from('pacientes').select('id', { count: 'exact', head: true }),
      supabase.from('citas').select('*, pacientes(nombre_completo)').gte('fecha_hora', ini).lte('fecha_hora', fin).order('fecha_hora'),
      supabase.from('inventario').select('id, nombre_producto, marca, stock_actual, stock_minimo_alerta'),
      supabase.from('prescripciones').select('total_neto, monto_entregado').gte('fecha', primerDiaMesISO()),
      supabase.from('prescripciones').select('id, fecha, saldo_pendiente, numero_comprobante, paciente_id, pacientes(nombre_completo)').gt('saldo_pendiente', 0).order('fecha', { ascending: false }),
    ]);
    const criticos = (inv.data || []).filter((i) => i.stock_actual <= i.stock_minimo_alerta).sort((a, b) => a.stock_actual - b.stock_actual);
    setData({
      totalPacientes: pac.count || 0,
      citas: citas.data || [],
      criticos,
      ventasMes: (mes.data || []).reduce((s, r) => s + Number(r.total_neto), 0),
      cantVentasMes: (mes.data || []).length,
      pendientes: pendientes.data || [],
      totalPendiente: (pendientes.data || []).reduce((s, r) => s + Number(r.saldo_pendiente), 0),
    });
    setLoading(false);
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  const saludo = (() => { const h = new Date().getHours(); return h < 12 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches'; })();
  const hoyTexto = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-slate-500 first-letter:uppercase">{hoyTexto}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{saludo}{profile?.name ? `, ${profile.name.split(' ')[0]}` : ''} 👋</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={RefreshCw} onClick={cargar} loading={loading} aria-label="Actualizar" />
          <Button variant="secondary" icon={UserPlus} onClick={() => navigate('/pacientes?nuevo=1')}>Paciente</Button>
          <Button variant="secondary" icon={PackagePlus} onClick={() => navigate('/inventario?nuevo=1')}>Producto</Button>
          <Button icon={CalendarPlus} onClick={() => navigate('/citas?nuevo=1')}>Nuevo turno</Button>
        </div>
      </div>

      {!data ? <LoadingBlock /> : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Pacientes" value={data.totalPacientes} icon={Users} onClick={() => navigate('/pacientes')} />
            <StatCard label="Turnos hoy" value={data.citas.length} icon={CalendarDays} tone="violet" onClick={() => navigate('/citas')} />
            <StatCard label="Ventas del mes" value={money(data.ventasMes)} hint={`${data.cantVentasMes} recetas`} icon={TrendingUp} tone="green" onClick={() => navigate('/caja')} />
            <StatCard label="Saldos por cobrar" value={money(data.totalPendiente)} hint={`${data.pendientes.length} comprobantes`} icon={HandCoins} tone="amber" />
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader title="Agenda de hoy" icon={CalendarDays} action={<Link to="/citas" className="flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline">Ver agenda <ArrowRight className="h-3 w-3" /></Link>} />
              {data.citas.length === 0 ? (
                <EmptyState icon={CalendarDays} title="Sin turnos para hoy" description="Aprovechá para ponerte al día con el inventario." />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {data.citas.map((c) => (
                    <li key={c.id} className="flex items-center gap-4 px-5 py-3">
                      <div className="flex w-14 flex-shrink-0 items-center gap-1 text-sm font-semibold text-slate-900"><Clock className="h-3.5 w-3.5 text-slate-400" />{hora(c.fecha_hora)}</div>
                      <div className="min-w-0 flex-1">
                        <Link to={`/pacientes/${c.paciente_id}`} className="block truncate text-sm font-medium text-slate-900 hover:text-brand-700">{c.pacientes?.nombre_completo}</Link>
                        <p className="truncate text-xs text-slate-500">{c.tipo_cita} · {c.duracion_minutos} min</p>
                      </div>
                      <Badge color={ESTADO_CITA_COLOR[c.estado]}>{c.estado}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card>
              <CardHeader title="Stock crítico" icon={AlertTriangle} action={<Link to="/inventario?critico=1" className="text-xs font-medium text-brand-600 hover:underline">Ver todo</Link>} />
              {data.criticos.length === 0 ? (
                <EmptyState icon={PackagePlus} title="Stock en orden" description="Ningún producto está por debajo del mínimo." />
              ) : (
                <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                  {data.criticos.slice(0, 8).map((i) => (
                    <li key={i.id} className="flex items-center justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">{i.nombre_producto}</p>
                        {i.marca && <p className="truncate text-xs text-slate-500">{i.marca}</p>}
                      </div>
                      <Badge color={i.stock_actual === 0 ? 'red' : 'amber'}>{i.stock_actual} / mín {i.stock_minimo_alerta}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="lg:col-span-3">
              <CardHeader title="Saldos pendientes de cobro" icon={HandCoins} subtitle="Trabajos con seña, para cobrar al entregar" />
              {data.pendientes.length === 0 ? (
                <EmptyState icon={HandCoins} title="Todo cobrado" description="No hay comprobantes con saldo pendiente." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                      <tr><th className="px-5 py-2.5">Paciente</th><th className="px-5 py-2.5">Comprobante</th><th className="px-5 py-2.5">Fecha</th><th className="px-5 py-2.5 text-right">Saldo</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.pendientes.slice(0, 8).map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="px-5 py-2.5"><Link to={`/pacientes/${p.paciente_id}`} className="font-medium text-slate-900 hover:text-brand-700">{p.pacientes?.nombre_completo}</Link></td>
                          <td className="px-5 py-2.5 font-mono text-xs text-slate-600">{p.numero_comprobante || 'S/N'}</td>
                          <td className="px-5 py-2.5 text-slate-600">{fecha(p.fecha)}</td>
                          <td className="px-5 py-2.5 text-right font-semibold text-amber-600">{money(p.saldo_pendiente)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
