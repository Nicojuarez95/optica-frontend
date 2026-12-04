import { useState } from 'react';
import { Button, ErrorBox, Input, Modal, Select, Textarea } from './ui';
import { supabase, unwrap } from '../lib/supabase';
import { limpiar, money } from '../lib/format';
import { TIPOS_PRODUCTO } from '../lib/constants';
import { useToast } from './Toast';

const CAMPOS = ['nombre_producto', 'tipo_producto', 'marca', 'modelo', 'color', 'material', 'proveedor', 'costo_adquisicion', 'precio_venta', 'stock_actual', 'stock_minimo_alerta', 'descripcion', 'notas'];

export default function ItemForm({ open, onClose, item, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(() => {
    const base = { tipo_producto: 'Armazón', stock_actual: 0, stock_minimo_alerta: 1 };
    for (const k of CAMPOS) base[k] = item?.[k] ?? base[k] ?? '';
    return base;
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const margen = (() => {
    const c = parseFloat(form.costo_adquisicion); const v = parseFloat(form.precio_venta);
    if (!c || !v) return null;
    return { abs: v - c, pct: ((v - c) / c) * 100 };
  })();

  const onSubmit = async (e) => {
    e.preventDefault();
    if (!form.nombre_producto.trim()) return setError('El nombre es obligatorio.');
    if (form.precio_venta === '' || Number(form.precio_venta) < 0) return setError('Ingresá un precio de venta válido.');
    setError(''); setLoading(true);
    try {
      const values = limpiar({
        ...form,
        costo_adquisicion: form.costo_adquisicion === '' ? null : Number(form.costo_adquisicion),
        precio_venta: Number(form.precio_venta),
        stock_actual: parseInt(form.stock_actual, 10) || 0,
        stock_minimo_alerta: parseInt(form.stock_minimo_alerta, 10) || 0,
      });
      const q = item?.id ? supabase.from('inventario').update(values).eq('id', item.id) : supabase.from('inventario').insert(values);
      const saved = unwrap(await q.select().single());
      toast.success(item?.id ? 'Producto actualizado' : 'Producto agregado');
      onClose();
      onSaved?.(saved);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={item?.id ? 'Editar producto' : 'Nuevo producto'}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="item-form" loading={loading}>{item?.id ? 'Guardar cambios' : 'Agregar producto'}</Button>
        </>
      )}
    >
      <form id="item-form" onSubmit={onSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {error && <div className="sm:col-span-3"><ErrorBox>{error}</ErrorBox></div>}
        <Input className="sm:col-span-2" label="Nombre del producto" required autoFocus value={form.nombre_producto} onChange={set('nombre_producto')} />
        <Select label="Tipo" required value={form.tipo_producto} onChange={set('tipo_producto')} options={TIPOS_PRODUCTO} />
        <Input label="Marca" value={form.marca} onChange={set('marca')} />
        <Input label="Modelo" value={form.modelo} onChange={set('modelo')} />
        <Input label="Color" value={form.color} onChange={set('color')} />
        <Input label="Material" value={form.material} onChange={set('material')} />
        <Input className="sm:col-span-2" label="Proveedor" value={form.proveedor} onChange={set('proveedor')} />
        <Input label="Costo ($)" type="number" min="0" step="0.01" value={form.costo_adquisicion} onChange={set('costo_adquisicion')} />
        <Input label="Precio de venta ($)" type="number" min="0" step="0.01" required value={form.precio_venta} onChange={set('precio_venta')}
          hint={margen ? `Margen: ${money(margen.abs)} (${margen.pct.toFixed(0)}%)` : undefined} />
        <div className="grid grid-cols-2 gap-4">
          <Input label="Stock" type="number" min="0" required value={form.stock_actual} onChange={set('stock_actual')} />
          <Input label="Alerta mín." type="number" min="0" value={form.stock_minimo_alerta} onChange={set('stock_minimo_alerta')} />
        </div>
        <Textarea className="sm:col-span-3" label="Descripción / notas" rows={2} value={form.descripcion} onChange={set('descripcion')} />
      </form>
    </Modal>
  );
}
