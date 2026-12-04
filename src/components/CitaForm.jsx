import { useEffect, useState } from 'react';
import { Button, ErrorBox, Input, Modal, Select, Textarea } from './ui';
import { supabase, unwrap } from '../lib/supabase';
import { toDatetimeLocal } from '../lib/format';
import { ESTADOS_CITA, TIPOS_CITA } from '../lib/constants';
import { useAuth } from '../context/AuthContext';
import { useToast } from './Toast';

export default function CitaForm({ open, onClose, cita, pacienteId, fechaSugerida, onSaved }) {
  const { profile } = useAuth();
  const toast = useToast();
  const [pacientes, setPacientes] = useState([]);
  const [form, setForm] = useState(() => ({
    paciente_id: cita?.paciente_id || pacienteId || '',
    fecha_hora: toDatetimeLocal(cita?.fecha_hora || fechaSugerida || defaultFecha()),
    duracion_minutos: cita?.duracion_minutos ?? 30,
    tipo_cita: cita?.tipo_cita || 'Examen Visual',
    estado: cita?.estado || 'Programada',
    optometrista_asignado: cita?.optometrista_asignado ?? profile?.name ?? '',
    notas: cita?.notas || '',
  }));
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    supabase.from('pacientes').select('id, nombre_completo').order('nombre_completo').then(({ data }) => setPacientes(data || []));
  }, []);

  const onSubmit = async (e) => {
    e.preventDefault();
    if (!form.paciente_id) return setError('Elegí un paciente.');
    setError(''); setLoading(true);
    try {
      const values = {
        ...form,
        fecha_hora: new Date(form.fecha_hora).toISOString(),
        duracion_minutos: parseInt(form.duracion_minutos, 10) || 30,
        notas: form.notas.trim() || null,
      };
      const q = cita?.id ? supabase.from('citas').update(values).eq('id', cita.id) : supabase.from('citas').insert(values);
      const saved = unwrap(await q.select('*, pacientes(nombre_completo, telefono)').single());
      toast.success(cita?.id ? 'Turno actualizado' : 'Turno agendado');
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
      title={cita?.id ? 'Editar turno' : 'Nuevo turno'}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="cita-form" loading={loading}>{cita?.id ? 'Guardar cambios' : 'Agendar'}</Button>
        </>
      )}
    >
      <form id="cita-form" onSubmit={onSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {error && <div className="sm:col-span-2"><ErrorBox>{error}</ErrorBox></div>}
        <Select className="sm:col-span-2" label="Paciente" required value={form.paciente_id} onChange={set('paciente_id')} disabled={!!pacienteId && !cita}>
          <option value="">Seleccioná un paciente…</option>
          {pacientes.map((p) => <option key={p.id} value={p.id}>{p.nombre_completo}</option>)}
        </Select>
        <Input label="Fecha y hora" type="datetime-local" required value={form.fecha_hora} onChange={set('fecha_hora')} />
        <Select label="Duración" value={form.duracion_minutos} onChange={set('duracion_minutos')} options={[15, 20, 30, 45, 60, 90].map((m) => ({ value: m, label: `${m} min` }))} />
        <Select label="Tipo de turno" value={form.tipo_cita} onChange={set('tipo_cita')} options={TIPOS_CITA} />
        <Select label="Estado" value={form.estado} onChange={set('estado')} options={ESTADOS_CITA} />
        <Input className="sm:col-span-2" label="Óptico responsable" value={form.optometrista_asignado} onChange={set('optometrista_asignado')} />
        <Textarea className="sm:col-span-2" label="Notas" rows={2} value={form.notas} onChange={set('notas')} />
      </form>
    </Modal>
  );
}

function defaultFecha() {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
}
