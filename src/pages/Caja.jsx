import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Wallet, TrendingUp, HandCoins, Receipt } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Card, CardHeader, EmptyState, LoadingBlock, PageHeader, StatCard } from '../components/ui';
import { fecha, hoyISO, money, primerDiaMesISO } from '../lib/format';

const PRESETS = [
  ['Hoy', () => [hoyISO(), hoyISO()]],
  ['Ayer', () => [hoyISO(-1), hoyISO(-1)]],
  ['7 días', () => [hoyISO(-6), hoyISO()]],
  ['Este mes', () => [primerDiaMesISO(), hoyISO()]],
];

export default function Caja() {
  const [desde, setDesde] = useState(hoyISO());
  const [hasta, setHasta] = useState(hoyISO());
  const [rows, setRows] = useState(null);

  useEffect(() => {
    setRows(null);
    supabase.from('prescripciones')
      .select('id, fecha, numero_comprobante, descripcion_conceptos, total_neto, monto_entregado, saldo_pendiente, metodo_pago, paciente_id, pacientes(nombre_completo)')
      .gte('fecha', desde).lte('fecha', hasta)
      .order('fecha', { ascending: false }).order('created_at', { ascending: false })
      .then(({ data }) => setRows(data || []));
  }, [desde, hasta]);

  const resumen = useMemo(() => {
    const r = rows || [];
    const porMetodo = {};
    for (const x of r) porMetodo[x.metodo_pago || 'Otro'] = (porMetodo[x.metodo_pago || 'Otro'] || 0) + Number(x.monto_entregado);
    return {
      vendido: r.reduce((s, x) => s + Number(x.total_neto), 0),
      cobrado: r.reduce((s, x) => s + Number(x.monto_entregado), 0),
      pendiente: r.reduce((s, x) => s + Number(x.saldo_pendiente), 0),
      porMetodo: Object.entries(porMetodo).sort((a, b) => b[1] - a[1]),
    };
  }, [rows]);

  const rango = desde === hasta ? fecha(desde) : `${fecha(desde)} al ${fecha(hasta)}`;

  return (
    <div>
      <PageHeader title="Caja" subtitle={`Ventas registradas en recetas · ${rango}`} />

      <Card className="mb-6 flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap gap-1">
          {PRESETS.map(([label, fn]) => {
            const [d, h] = fn();
            const active = d === desde && h === hasta;
            return <button key={label} onClick={() => { setDesde(d); setHasta(h); }} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${active ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{label}</button>;
          })}
        </div>
        <div className="flex items-center gap-2 sm:ml-auto">
          <input type="date" value={desde} max={hasta} onChange={(e) => e.target.value && setDesde(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
          <span className="text-slate-400">→</span>
          <input type="date" value={hasta} min={desde} onChange={(e) => e.target.value && setHasta(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
        </div>
      </Card>

      {!rows ? <LoadingBlock /> : (
        <>
          <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard label="Total vendido" value={money(resumen.vendido)} hint={`${rows.length} comprobantes`} icon={TrendingUp} tone="brand" />
            <StatCard label="Cobrado" value={money(resumen.cobrado)} icon={Wallet} tone="green" />
            <StatCard label="Saldo pendiente" value={money(resumen.pendiente)} icon={HandCoins} tone="amber" />
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader title="Comprobantes" icon={Receipt} />
              {rows.length === 0 ? <EmptyState icon={Receipt} title="Sin ventas en este período" /> : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                      <tr><th className="px-5 py-2.5">Fecha</th><th className="px-5 py-2.5">Paciente</th><th className="px-5 py-2.5">N°</th><th className="px-5 py-2.5 text-right">Total</th><th className="px-5 py-2.5 text-right">Cobrado</th><th className="px-5 py-2.5 text-right">Saldo</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="px-5 py-2.5 text-slate-600">{fecha(r.fecha)}</td>
                          <td className="px-5 py-2.5">
                            <Link to={`/pacientes/${r.paciente_id}`} className="font-medium text-slate-900 hover:text-brand-700">{r.pacientes?.nombre_completo}</Link>
                            <p className="max-w-[220px] truncate text-xs text-slate-500">{r.descripcion_conceptos}</p>
                          </td>
                          <td className="px-5 py-2.5 font-mono text-xs text-slate-600">{r.numero_comprobante || 'S/N'}</td>
                          <td className="px-5 py-2.5 text-right font-medium">{money(r.total_neto)}</td>
                          <td className="px-5 py-2.5 text-right text-emerald-700">{money(r.monto_entregado)}<p className="text-xs text-slate-400">{r.metodo_pago}</p></td>
                          <td className={`px-5 py-2.5 text-right font-medium ${Number(r.saldo_pendiente) > 0 ? 'text-amber-600' : 'text-slate-400'}`}>{money(r.saldo_pendiente)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card>
              <CardHeader title="Cobrado por método de pago" icon={Wallet} />
              {resumen.porMetodo.length === 0 ? <EmptyState title="Sin cobros" /> : (
                <ul className="space-y-3 p-5">
                  {resumen.porMetodo.map(([m, v]) => (
                    <li key={m}>
                      <div className="mb-1 flex justify-between text-sm"><span className="text-slate-600">{m}</span><span className="font-semibold text-slate-900">{money(v)}</span></div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-brand-500" style={{ width: `${resumen.cobrado ? (v / resumen.cobrado) * 100 : 0}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
