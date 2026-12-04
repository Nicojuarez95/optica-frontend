import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Users, CalendarDays, Package, Wallet, LogOut, Menu, X, UserCog } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { APP_NAME } from '../lib/constants';
import { iniciales } from '../lib/format';

const NAV = [
  { to: '/', label: 'Inicio', icon: LayoutDashboard, end: true },
  { to: '/pacientes', label: 'Pacientes', icon: Users },
  { to: '/citas', label: 'Agenda', icon: CalendarDays },
  { to: '/inventario', label: 'Inventario', icon: Package },
  { to: '/caja', label: 'Caja', icon: Wallet },
];

export function Logo({ light = false }) {
  return (
    <div className="flex items-center gap-2.5">
      <img src="/favicon.svg" alt="" className="h-8 w-8" />
      <span className={`text-lg font-bold tracking-tight ${light ? 'text-white' : 'text-slate-900'}`}>{APP_NAME}</span>
    </div>
  );
}

function SideNav({ onNavigate }) {
  return (
    <nav className="flex flex-col gap-1">
      {NAV.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onNavigate}
          className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
            isActive ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-300 hover:bg-white/5 hover:text-white'}`}
        >
          <Icon className="h-[18px] w-[18px]" />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

export default function Layout() {
  const [open, setOpen] = useState(false);
  const { profile, user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => { setOpen(false); }, [location.pathname]);

  const handleLogout = async () => { await signOut(); navigate('/login'); };
  const nombre = profile?.name || user?.email || '';

  const sidebar = (
    <div className="flex h-full flex-col bg-slate-900 px-4 py-5">
      <div className="mb-8 px-2"><Logo light /></div>
      <SideNav onNavigate={() => setOpen(false)} />
      <div className="mt-auto space-y-1 border-t border-white/10 pt-4">
        <NavLink
          to="/perfil"
          className={({ isActive }) => `flex items-center gap-3 rounded-lg px-2 py-2 transition-colors ${isActive ? 'bg-white/10' : 'hover:bg-white/5'}`}
        >
          <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-brand-500/20 text-sm font-semibold text-brand-200">{iniciales(nombre)}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-white">{profile?.name || 'Mi perfil'}</span>
            <span className="block truncate text-xs text-slate-400">{user?.email}</span>
          </span>
          <UserCog className="h-4 w-4 text-slate-400" />
        </NavLink>
        <button onClick={handleLogout} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-400 hover:bg-red-500/10 hover:text-red-300">
          <LogOut className="h-[18px] w-[18px]" /> Cerrar sesión
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{sidebar}</aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/60 animate-fade-in" onClick={() => setOpen(false)} />
          <aside className="relative h-full w-72 max-w-[85%] animate-pop-in">
            {sidebar}
            <button onClick={() => setOpen(false)} className="absolute right-3 top-5 rounded-lg p-1.5 text-slate-400 hover:bg-white/10" aria-label="Cerrar menú"><X className="h-5 w-5" /></button>
          </aside>
        </div>
      )}

      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur lg:hidden">
        <button onClick={() => setOpen(true)} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100" aria-label="Abrir menú"><Menu className="h-5 w-5" /></button>
        <Logo />
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <Outlet />
      </main>
    </div>
  );
}
