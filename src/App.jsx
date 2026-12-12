import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import { Spinner } from './components/ui';
import Login from './pages/Login';
import Register from './pages/Register';
import Recuperar from './pages/Recuperar';
import Restablecer from './pages/Restablecer';
import Dashboard from './pages/Dashboard';
import Pacientes from './pages/Pacientes';
import PacienteDetalle from './pages/PacienteDetalle';
import Citas from './pages/Citas';
import Inventario from './pages/Inventario';
import Caja from './pages/Caja';
import Perfil from './pages/Perfil';
import Suscripcion from './pages/Suscripcion';
import Admin from './pages/Admin';

function FullScreenLoader() {
  return <div className="flex h-screen items-center justify-center"><Spinner className="h-8 w-8" /></div>;
}

function Protected() {
  const { session, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullScreenLoader />;
  if (!session) return <Navigate to="/login" state={{ from: location }} replace />;
  return <Outlet />;
}

function PublicOnly() {
  const { session, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (session) return <Navigate to="/" replace />;
  return <Outlet />;
}

export default function App() {
  return (
    <Routes>
      <Route element={<PublicOnly />}>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/recuperar" element={<Recuperar />} />
      </Route>
      {/* destino del enlace de recuperación: entra con sesión pero sin pasar por el panel */}
      <Route path="/restablecer" element={<Restablecer />} />
      <Route element={<Protected />}>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="pacientes" element={<Pacientes />} />
          <Route path="pacientes/:id" element={<PacienteDetalle />} />
          <Route path="citas" element={<Citas />} />
          <Route path="inventario" element={<Inventario />} />
          <Route path="caja" element={<Caja />} />
          <Route path="perfil" element={<Perfil />} />
          <Route path="suscripcion" element={<Suscripcion />} />
          <Route path="admin" element={<Admin />} />
        </Route>
      </Route>
      {/* compatibilidad con las rutas viejas /dashboard/... */}
      <Route path="/dashboard/home" element={<Navigate to="/" replace />} />
      <Route path="/dashboard/:seccion" element={<LegacyRedirect />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function LegacyRedirect() {
  const seccion = useLocation().pathname.split('/')[2];
  return <Navigate to={`/${seccion}`} replace />;
}
