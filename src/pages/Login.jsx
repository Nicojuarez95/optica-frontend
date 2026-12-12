import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import AuthShell from '../components/AuthShell';
import { Button, ErrorBox, Input } from '../components/ui';
import { useAuth } from '../context/AuthContext';

export default function Login() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      await signIn(email, password);
      navigate(location.state?.from?.pathname || '/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Bienvenido de nuevo"
      subtitle="Ingresá con tu cuenta para continuar."
      footer={<>¿No tenés cuenta? <Link to="/register" className="font-medium text-brand-600 hover:underline">Registrate</Link></>}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <ErrorBox>{error}</ErrorBox>
        <Input label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="tu@email.com" />
        <Input label="Contraseña" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required placeholder="••••••••" />
        <div className="-mt-2 text-right">
          <Link to="/recuperar" state={{ email }} className="text-sm font-medium text-brand-600 hover:underline">¿Olvidaste tu contraseña?</Link>
        </div>
        <Button type="submit" size="lg" loading={loading} icon={LogIn} className="w-full">Ingresar</Button>
      </form>
    </AuthShell>
  );
}
