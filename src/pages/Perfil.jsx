import { useState } from 'react';
import { Save, KeyRound, Store, UserRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { supabase, unwrap } from '../lib/supabase';
import { Button, Card, CardHeader, ErrorBox, Input, PageHeader } from '../components/ui';
import { limpiar } from '../lib/format';

export default function Perfil() {
  const { profile, user, updateProfile } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({
    name: profile?.name || '',
    matricula: profile?.matricula || '',
    telefono: profile?.telefono || '',
    nombre_optica: profile?.nombre_optica || '',
    direccion_optica: profile?.direccion_optica || '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pass, setPass] = useState({ p1: '', p2: '' });
  const [passErr, setPassErr] = useState('');
  const [passLoading, setPassLoading] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const guardar = async (e) => {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      await updateProfile({ ...limpiar(form), name: form.name.trim() });
      toast.success('Perfil actualizado');
    } catch (err) { setError(err.message); } finally { setLoading(false); }
  };

  const cambiarPass = async (e) => {
    e.preventDefault();
    setPassErr('');
    if (pass.p1.length < 6) return setPassErr('Mínimo 6 caracteres.');
    if (pass.p1 !== pass.p2) return setPassErr('Las contraseñas no coinciden.');
    setPassLoading(true);
    try {
      unwrap(await supabase.auth.updateUser({ password: pass.p1 }));
      setPass({ p1: '', p2: '' });
      toast.success('Contraseña actualizada');
    } catch (err) { setPassErr(err.message); } finally { setPassLoading(false); }
  };

  return (
    <div className="max-w-3xl">
      <PageHeader title="Mi perfil" subtitle={user?.email} />
      <form onSubmit={guardar} className="space-y-6">
        <ErrorBox>{error}</ErrorBox>
        <Card>
          <CardHeader title="Datos del profesional" icon={UserRound} />
          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
            <Input className="sm:col-span-2" label="Nombre completo" required value={form.name} onChange={set('name')} />
            <Input label="Matrícula" value={form.matricula} onChange={set('matricula')} hint="Aparece en los comprobantes" />
            <Input label="Teléfono" value={form.telefono} onChange={set('telefono')} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Datos de la óptica" icon={Store} subtitle="Encabezado de los comprobantes impresos" />
          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
            <Input label="Nombre de la óptica" value={form.nombre_optica} onChange={set('nombre_optica')} placeholder="Ej: Óptica Lumina" />
            <Input label="Dirección" value={form.direccion_optica} onChange={set('direccion_optica')} />
          </div>
        </Card>
        <div className="flex justify-end"><Button type="submit" icon={Save} loading={loading}>Guardar cambios</Button></div>
      </form>

      <form onSubmit={cambiarPass} className="mt-8">
        <Card>
          <CardHeader title="Cambiar contraseña" icon={KeyRound} />
          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
            {passErr && <div className="sm:col-span-2"><ErrorBox>{passErr}</ErrorBox></div>}
            <Input label="Nueva contraseña" type="password" autoComplete="new-password" value={pass.p1} onChange={(e) => setPass((p) => ({ ...p, p1: e.target.value }))} />
            <Input label="Repetir contraseña" type="password" autoComplete="new-password" value={pass.p2} onChange={(e) => setPass((p) => ({ ...p, p2: e.target.value }))} />
          </div>
          <div className="flex justify-end border-t border-slate-100 px-5 py-3"><Button type="submit" variant="secondary" loading={passLoading}>Actualizar contraseña</Button></div>
        </Card>
      </form>
    </div>
  );
}
