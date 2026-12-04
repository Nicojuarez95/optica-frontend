import { useMemo, useState } from 'react';
import { Button, ErrorBox, Input, Modal, Select, Textarea, inputBase } from './ui';
import { supabase, unwrap } from '../lib/supabase';
import { hoyISO, money } from '../lib/format';
import { METODOS_PAGO } from '../lib/constants';
import { useAuth } from '../context/AuthContext';
import { useToast } from './Toast';

export default function PrescripcionForm({ open, onClose, paciente, onSaved }) {
  const { profile } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({
    fecha: hoyISO(),
    optometrista_responsable: profile?.name || '',
    diagnostico: '',
    od_esfera: '', od_cilindro: '', od_eje: '',
    oi_esfera: '', oi_cilindro: '', oi_eje: '',
    adicion: '', dp: '',
    numero_comprobante: '',
    descripcion_conceptos: '',
    subtotal: '',
    descuento_porcentaje: '0',
    monto_entregado: '0',
    metodo_pago: 'Efectivo',
    fecha_prometida: '',
  });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: null, form: null })); };

  const calc = useMemo(() => {
    const sub = parseFloat(form.subtotal) || 0;
    const desc = Math.round(sub * (parseFloat(form.descuento_porcentaje) || 0)) / 100;
    const total = sub - desc;
    const saldo = total - (parseFloat(form.monto_entregado) || 0);
    return { desc, total, saldo };
  }, [form.subtotal, form.descuento_porcentaje, form.monto_entregado]);

  const validar = () => {
    const e = {};
    if (!form.diagnostico.trim()) e.diagnostico = 'El diagnóstico es obligatorio.';
    if (!form.numero_comprobante.trim()) e.numero_comprobante = 'El número de comprobante es obligatorio.';
    else if (!/^[\dA-Za-z-]+$/.test(form.numero_comprobante.trim())) e.numero_comprobante = 'Solo letras, números y guiones.';
    if (!form.descripcion_conceptos.trim()) e.descripcion_conceptos = 'Describí los productos o servicios.';
    const sub = parseFloat(form.subtotal);
    if (Number.isNaN(sub) || sub < 0) e.subtotal = 'Ingresá un subtotal válido.';
    const d = parseFloat(form.descuento_porcentaje);
    if (Number.isNaN(d) || d < 0 || d > 100) e.descuento_porcentaje = 'Entre 0 y 100.';
    const ent = parseFloat(form.monto_entregado) || 0;
    if (ent < 0) e.monto_entregado = 'No puede ser negativo.';
    else if (ent > calc.total + 0.001) e.monto_entregado = `No puede superar el total (${money(calc.total)}).`;
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const onSubmit = async (ev) => {
    ev.preventDefault();
    if (!validar()) return;
    setLoading(true);
    try {
      const values = {
        ...form,
        paciente_id: paciente.id,
        numero_comprobante: form.numero_comprobante.trim().toUpperCase(),
        subtotal: parseFloat(form.subtotal) || 0,
        descuento_porcentaje: parseFloat(form.descuento_porcentaje) || 0,
        monto_entregado: parseFloat(form.monto_entregado) || 0,
      };
      const saved = unwrap(await supabase.from('prescripciones').insert(values).select().single());
      toast.success('Receta guardada');
      onClose();
      onSaved?.(saved);
    } catch (err) {
      if (err.message.includes('comprobante')) setErrors({ numero_comprobante: err.message });
      else setErrors({ form: err.message });
    } finally {
      setLoading(false);
    }
  };

  const gradInput = (k, ph) => (
    <input value={form[k]} onChange={set(k)} placeholder={ph} className={`${inputBase} text-center font-mono`} aria-label={k} />
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title="Nueva receta y venta"
      subtitle={paciente?.nombre_completo}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="presc-form" loading={loading}>Guardar receta</Button>
        </>
      )}
    >
      <form id="presc-form" onSubmit={onSubmit} className="space-y-6">
        <ErrorBox>{errors.form}</ErrorBox>

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input label="Fecha" type="date" required value={form.fecha} onChange={set('fecha')} />
          <Input className="sm:col-span-2" label="Óptico responsable" value={form.optometrista_responsable} onChange={set('optometrista_responsable')} />
          <Textarea className="sm:col-span-3" label="Diagnóstico" required rows={2} value={form.diagnostico} onChange={set('diagnostico')} error={errors.diagnostico} placeholder="Ej: Miopía con astigmatismo, presbicia..." />
        </section>

        <section>
          <h4 className="mb-3 text-sm font-semibold text-slate-900">Graduación</h4>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[480px] text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-16 px-3 py-2 text-left">Ojo</th>
                  <th className="px-2 py-2">Esfera</th>
                  <th className="px-2 py-2">Cilindro</th>
                  <th className="px-2 py-2">Eje</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="px-3 py-2 font-semibold text-slate-700">OD</td>
                  <td className="px-2 py-2">{gradInput('od_esfera', '+0.00')}</td>
                  <td className="px-2 py-2">{gradInput('od_cilindro', '-0.00')}</td>
                  <td className="px-2 py-2">{gradInput('od_eje', '0°')}</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-semibold text-slate-700">OI</td>
                  <td className="px-2 py-2">{gradInput('oi_esfera', '+0.00')}</td>
                  <td className="px-2 py-2">{gradInput('oi_cilindro', '-0.00')}</td>
                  <td className="px-2 py-2">{gradInput('oi_eje', '0°')}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Input label="Adición (ADD)" value={form.adicion} onChange={set('adicion')} placeholder="+0.00" />
            <Input label="DP (mm)" value={form.dp} onChange={set('dp')} placeholder="62 / 31-31" />
          </div>
        </section>

        <section>
          <h4 className="mb-3 text-sm font-semibold text-slate-900">Venta</h4>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input label="N° comprobante" required value={form.numero_comprobante} onChange={set('numero_comprobante')} error={errors.numero_comprobante} />
            <Input className="sm:col-span-2" label="Productos / conceptos" required value={form.descripcion_conceptos} onChange={set('descripcion_conceptos')} error={errors.descripcion_conceptos} placeholder="Ej: Cristales antirreflejo + armazón" />
            <Input label="Subtotal ($)" type="number" step="0.01" min="0" required value={form.subtotal} onChange={set('subtotal')} error={errors.subtotal} />
            <Input label="Descuento (%)" type="number" step="0.01" min="0" max="100" value={form.descuento_porcentaje} onChange={set('descuento_porcentaje')} error={errors.descuento_porcentaje} />
            <Input label="Fecha prometida de entrega" value={form.fecha_prometida} onChange={set('fecha_prometida')} placeholder="Ej: 15/12 o 7 días" />
            <Input label="Seña / monto entregado ($)" type="number" step="0.01" min="0" value={form.monto_entregado} onChange={set('monto_entregado')} error={errors.monto_entregado} />
            <Select label="Método de pago" value={form.metodo_pago} onChange={set('metodo_pago')} options={METODOS_PAGO} />
          </div>

          <dl className="mt-4 grid grid-cols-3 divide-x divide-slate-200 rounded-xl border border-slate-200 bg-slate-50 text-center">
            <div className="p-3"><dt className="text-xs text-slate-500">Descuento</dt><dd className="mt-0.5 font-semibold text-slate-700">−{money(calc.desc)}</dd></div>
            <div className="p-3"><dt className="text-xs text-slate-500">Total neto</dt><dd className="mt-0.5 text-lg font-bold text-brand-700">{money(calc.total)}</dd></div>
            <div className="p-3"><dt className="text-xs text-slate-500">Saldo pendiente</dt><dd className={`mt-0.5 text-lg font-bold ${calc.saldo > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>{money(calc.saldo)}</dd></div>
          </dl>
        </section>
      </form>
    </Modal>
  );
}
