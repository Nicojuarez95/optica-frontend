import { useState } from 'react';
import { Button, ErrorBox, Input, Modal, Textarea } from './ui';
import { supabase, unwrap } from '../lib/supabase';
import { limpiar } from '../lib/format';
import { useToast } from './Toast';

const VACIO = {
  nombre_completo: '', telefono: '', email: '', fecha_nacimiento: '', direccion: '',
  ocupacion: '', antecedentes_medicos: '', notas_adicionales: '',
};

export default function PacienteForm({ open, onClose, paciente, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(() => ({ ...VACIO, ...pick(paciente) }));
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const onSubmit = async (e) => {
    e.preventDefault();
    if (!form.nombre_completo.trim()) return setError('El nombre es obligatorio.');
    setError(''); setLoading(true);
    try {
      const values = limpiar({ ...form, nombre_completo: form.nombre_completo.trim(), email: form.email.trim().toLowerCase() });
      const q = paciente?.id
        ? supabase.from('pacientes').update(values).eq('id', paciente.id)
        : supabase.from('pacientes').insert(values);
      const saved = unwrap(await q.select().single());
      toast.success(paciente?.id ? 'Paciente actualizado' : 'Paciente registrado');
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
      title={paciente?.id ? 'Editar paciente' : 'Nuevo paciente'}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="paciente-form" loading={loading}>{paciente?.id ? 'Guardar cambios' : 'Registrar paciente'}</Button>
        </>
      )}
    >
      <form id="paciente-form" onSubmit={onSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {error && <div className="sm:col-span-2"><ErrorBox>{error}</ErrorBox></div>}
        <Input className="sm:col-span-2" label="Nombre completo" required autoFocus value={form.nombre_completo} onChange={set('nombre_completo')} />
        <Input label="Teléfono" type="tel" value={form.telefono} onChange={set('telefono')} />
        <Input label="Email" type="email" value={form.email} onChange={set('email')} />
        <Input label="Fecha de nacimiento" type="date" value={form.fecha_nacimiento} onChange={set('fecha_nacimiento')} />
        <Input label="Ocupación" value={form.ocupacion} onChange={set('ocupacion')} />
        <Input className="sm:col-span-2" label="Dirección" value={form.direccion} onChange={set('direccion')} />
        <Textarea className="sm:col-span-2" label="Antecedentes médicos" rows={2} value={form.antecedentes_medicos} onChange={set('antecedentes_medicos')} placeholder="Diabetes, hipertensión, cirugías oculares, alergias..." />
        <Textarea className="sm:col-span-2" label="Notas adicionales" rows={2} value={form.notas_adicionales} onChange={set('notas_adicionales')} />
      </form>
    </Modal>
  );
}

function pick(p) {
  if (!p) return {};
  const out = {};
  for (const k of Object.keys(VACIO)) out[k] = p[k] ?? '';
  return out;
}
