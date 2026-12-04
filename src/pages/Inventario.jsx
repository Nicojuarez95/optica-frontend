import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PackagePlus, Search, Package, Pencil, Trash2, Minus, Plus, AlertTriangle } from 'lucide-react';
import { supabase, unwrap } from '../lib/supabase';
import { useToast } from '../components/Toast';
import { Badge, Button, Card, ConfirmDialog, EmptyState, IconButton, LoadingBlock, PageHeader, SearchInput, StatCard } from '../components/ui';
import ItemForm from '../components/ItemForm';
import { TIPOS_PRODUCTO } from '../lib/constants';
import { money } from '../lib/format';

const normalizar = (s = '') => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export default function Inventario() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState(null);
  const [q, setQ] = useState('');
  const [tipo, setTipo] = useState('');
  const [soloCritico, setSoloCritico] = useState(params.get('critico') === '1');
  const [editar, setEditar] = useState(null);
  const [borrar, setBorrar] = useState(null);
  const [busy, setBusy] = useState(false);
  const nuevo = params.get('nuevo') === '1';

  const cargar = () => supabase.from('inventario').select('*').order('nombre_producto').then(({ data }) => setItems(data || []));
  useEffect(() => { cargar(); }, []);

  const filtrados = useMemo(() => {
    if (!items) return [];
    const n = normalizar(q.trim());
    return items.filter((i) => (!tipo || i.tipo_producto === tipo)
      && (!soloCritico || i.stock_actual <= i.stock_minimo_alerta)
      && (!n || normalizar([i.nombre_producto, i.marca, i.modelo, i.proveedor].filter(Boolean).join(' ')).includes(n)));
  }, [items, q, tipo, soloCritico]);

  const stats = useMemo(() => {
    const list = items || [];
    return {
      unidades: list.reduce((s, i) => s + i.stock_actual, 0),
      valorVenta: list.reduce((s, i) => s + i.stock_actual * Number(i.precio_venta), 0),
      criticos: list.filter((i) => i.stock_actual <= i.stock_minimo_alerta).length,
    };
  }, [items]);

  const ajustarStock = async (item, delta) => {
    const nuevoStock = Math.max(0, item.stock_actual + delta);
    setItems((x) => x.map((y) => (y.id === item.id ? { ...y, stock_actual: nuevoStock } : y)));
    try {
      unwrap(await supabase.from('inventario').update({ stock_actual: nuevoStock }).eq('id', item.id));
    } catch (e) {
      toast.error(e.message);
      setItems((x) => x.map((y) => (y.id === item.id ? item : y)));
    }
  };

  const eliminar = async () => {
    setBusy(true);
    try {
      unwrap(await supabase.from('inventario').delete().eq('id', borrar.id));
      setItems((x) => x.filter((y) => y.id !== borrar.id));
      toast.success('Producto eliminado');
      setBorrar(null);
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  const upsertLocal = (saved) => setItems((x) => {
    const exists = x.some((y) => y.id === saved.id);
    const list = exists ? x.map((y) => (y.id === saved.id ? saved : y)) : [...x, saved];
    return list.sort((a, b) => a.nombre_producto.localeCompare(b.nombre_producto));
  });

  const cerrarNuevo = () => { params.delete('nuevo'); setParams(params, { replace: true }); };

  return (
    <div>
      <PageHeader title="Inventario" subtitle="Armazones, lentes, accesorios y más" actions={<Button icon={PackagePlus} onClick={() => setParams({ nuevo: '1' })}>Nuevo producto</Button>} />

      {items && (
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard label="Productos / unidades" value={`${items.length} / ${stats.unidades}`} icon={Package} />
          <StatCard label="Valor de stock (venta)" value={money(stats.valorVenta)} icon={Package} tone="green" />
          <StatCard label="Stock crítico" value={stats.criticos} icon={AlertTriangle} tone={stats.criticos ? 'red' : 'green'} onClick={() => setSoloCritico(true)} />
        </div>
      )}

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center">
          <SearchInput className="flex-1" icon={Search} value={q} onChange={setQ} placeholder="Buscar por nombre, marca, modelo o proveedor…" />
          <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm">
            <option value="">Todos los tipos</option>
            {TIPOS_PRODUCTO.map((t) => <option key={t}>{t}</option>)}
          </select>
          <label className="flex items-center gap-2 whitespace-nowrap text-sm text-slate-700">
            <input type="checkbox" checked={soloCritico} onChange={(e) => setSoloCritico(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-brand-600" />
            Solo stock crítico
          </label>
        </div>

        {!items ? <LoadingBlock /> : filtrados.length === 0 ? (
          items.length === 0
            ? <EmptyState icon={Package} title="Inventario vacío" description="Agregá tus armazones, lentes y accesorios." action={<Button icon={PackagePlus} onClick={() => setParams({ nuevo: '1' })}>Nuevo producto</Button>} />
            : <EmptyState icon={Search} title="Sin resultados" description="Probá con otros filtros." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-5 py-3">Producto</th><th className="px-5 py-3">Tipo</th><th className="px-5 py-3 text-right">Costo</th><th className="px-5 py-3 text-right">Precio</th><th className="px-5 py-3 text-center">Stock</th><th className="w-24" /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtrados.map((i) => {
                  const critico = i.stock_actual <= i.stock_minimo_alerta;
                  return (
                    <tr key={i.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">{i.nombre_producto}</p>
                        <p className="text-xs text-slate-500">{[i.marca, i.modelo, i.color].filter(Boolean).join(' · ') || '—'}</p>
                      </td>
                      <td className="px-5 py-3"><Badge>{i.tipo_producto}</Badge></td>
                      <td className="px-5 py-3 text-right text-slate-500">{i.costo_adquisicion != null ? money(i.costo_adquisicion) : '—'}</td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">{money(i.precio_venta)}</td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-center gap-1">
                          <IconButton icon={Minus} label="Restar uno" onClick={() => ajustarStock(i, -1)} disabled={i.stock_actual === 0} className="disabled:opacity-30" />
                          <span className={`min-w-[3rem] rounded-md px-2 py-0.5 text-center font-semibold ${critico ? (i.stock_actual === 0 ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700') : 'text-slate-900'}`} title={`Mínimo: ${i.stock_minimo_alerta}`}>{i.stock_actual}</span>
                          <IconButton icon={Plus} label="Sumar uno" onClick={() => ajustarStock(i, 1)} />
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex justify-end">
                          <IconButton icon={Pencil} label="Editar" onClick={() => setEditar(i)} />
                          <IconButton icon={Trash2} label="Eliminar" tone="red" onClick={() => setBorrar(i)} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {nuevo && <ItemForm open onClose={cerrarNuevo} onSaved={upsertLocal} />}
      {editar && <ItemForm open item={editar} onClose={() => setEditar(null)} onSaved={upsertLocal} />}
      <ConfirmDialog open={!!borrar} title="Eliminar producto" message={`¿Eliminar “${borrar?.nombre_producto}” del inventario?`} loading={busy} onClose={() => setBorrar(null)} onConfirm={eliminar} />
    </div>
  );
}
