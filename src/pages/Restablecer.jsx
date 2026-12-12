import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import AuthShell from '../components/AuthShell';
import { Button, ErrorBox, Input, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { supabase, unwrap } from '../lib/supabase';

// Destino del enlace del email: Supabase abre la sesión desde la URL y acá se elige la contraseña nueva.
export default function Restablecer() {
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (p1.length < 6) return setError('La contraseña debe tener al menos 6 caracteres.');
    if (p1 !== p2) return setError('Las contraseñas no coinciden.');
    setGuardando(true);
    try {
      unwrap(await supabase.auth.updateUser({ password: p1 }));
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message);
      setGuardando(false);
    }
  };

  if (loading) return <div className="flex h-screen items-center justify-center"><Spinner className="h-8 w-8" /></div>;

  if (!session) {
    return (
      <AuthShell title="El enlace no es válido" footer={<Link to="/login" className="font-medium text-brand-600 hover:underline">Volver a ingresar</Link>}>
        <p className="text-sm text-slate-600">
          El enlace venció o ya se usó. <Link to="/recuperar" className="font-medium text-brand-600 hover:underline">Pedí uno nuevo</Link>.
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Elegí tu contraseña nueva" subtitle={session.user?.email}>
      <form onSubmit={onSubmit} className="space-y-4">
        <ErrorBox>{error}</ErrorBox>
        <Input label="Contraseña nueva" type="password" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} required hint="Mínimo 6 caracteres" />
        <Input label="Repetir contraseña" type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} required />
        <Button type="submit" size="lg" loading={guardando} icon={KeyRound} className="w-full">Guardar y entrar</Button>
      </form>
    </AuthShell>
  );
}
