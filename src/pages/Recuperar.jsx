import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MailCheck, Send } from 'lucide-react';
import AuthShell from '../components/AuthShell';
import { Button, ErrorBox, Input } from '../components/ui';
import { useAuth } from '../context/AuthContext';

// Pide el email y manda el enlace para elegir una contraseña nueva (lleva a /restablecer).
export default function Recuperar() {
  const { resetPassword } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState(location.state?.email || '');
  const [enviado, setEnviado] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      await resetPassword(email);
      setEnviado(email.trim().toLowerCase());
    } catch (err) {
      setError(/rate limit|security purposes/i.test(err.message)
        ? 'Pediste varios enlaces seguidos. Esperá unos minutos y probá de nuevo.'
        : err.message);
    } finally {
      setLoading(false);
    }
  };

  const volver = <Link to="/login" className="font-medium text-brand-600 hover:underline">Volver a ingresar</Link>;

  if (enviado) {
    return (
      <AuthShell title="Revisá tu email" footer={volver}>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-800">
          <MailCheck className="mb-2 h-6 w-6" />
          Si <strong>{enviado}</strong> tiene una cuenta, te llega un enlace para elegir una contraseña nueva.
          Revisá también la carpeta de spam o promociones.
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Recuperar contraseña" subtitle="Te mandamos un enlace para elegir una nueva." footer={volver}>
      <form onSubmit={onSubmit} className="space-y-4">
        <ErrorBox>{error}</ErrorBox>
        <Input label="Email de tu cuenta" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="tu@email.com" />
        <Button type="submit" size="lg" loading={loading} icon={Send} className="w-full">Enviar enlace</Button>
      </form>
    </AuthShell>
  );
}
