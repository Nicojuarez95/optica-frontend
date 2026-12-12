import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MailCheck, UserPlus } from 'lucide-react';
import AuthShell from '../components/AuthShell';
import { Button, ErrorBox, Input } from '../components/ui';
import { useAuth } from '../context/AuthContext';

export default function Register() {
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [yaRegistrado, setYaRegistrado] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pendingEmail, setPendingEmail] = useState('');

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(''); setYaRegistrado(false);
    if (form.password.length < 6) return setError('La contraseña debe tener al menos 6 caracteres.');
    if (form.password !== form.confirm) return setError('Las contraseñas no coinciden.');
    setLoading(true);
    try {
      const { needsConfirmation } = await signUp(form.name, form.email, form.password);
      if (needsConfirmation) setPendingEmail(form.email);
      else navigate('/', { replace: true });
    } catch (err) {
      setError(err.message);
      setYaRegistrado(err.code === 'email_registrado');
    } finally {
      setLoading(false);
    }
  };

  if (pendingEmail) {
    return (
      <AuthShell title="Revisá tu email" footer={<Link to="/login" className="font-medium text-brand-600 hover:underline">Volver a ingresar</Link>}>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-800">
          <MailCheck className="mb-2 h-6 w-6" />
          Te enviamos un enlace de confirmación a <strong>{pendingEmail}</strong>. Abrilo para activar tu cuenta y después ingresá.
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Crear cuenta"
      subtitle="Registrá tu óptica en menos de un minuto."
      footer={<>¿Ya tenés cuenta? <Link to="/login" className="font-medium text-brand-600 hover:underline">Ingresá</Link></>}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <ErrorBox>{error}</ErrorBox>
        {yaRegistrado && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <Link to="/login" className="font-medium text-brand-600 hover:underline">Ingresar</Link>
            <Link to="/recuperar" state={{ email: form.email }} className="font-medium text-brand-600 hover:underline">Recuperar contraseña</Link>
          </div>
        )}
        <Input label="Nombre completo" value={form.name} onChange={set('name')} required placeholder="Ej: Laura Gómez" autoComplete="name" />
        <Input label="Email" type="email" value={form.email} onChange={set('email')} required placeholder="tu@email.com" autoComplete="email" />
        <Input label="Contraseña" type="password" value={form.password} onChange={set('password')} required hint="Mínimo 6 caracteres" autoComplete="new-password" />
        <Input label="Repetir contraseña" type="password" value={form.confirm} onChange={set('confirm')} required autoComplete="new-password" />
        <Button type="submit" size="lg" loading={loading} icon={UserPlus} className="w-full">Crear cuenta</Button>
      </form>
    </AuthShell>
  );
}
