import { Eye, CalendarCheck, ShieldCheck, Receipt } from 'lucide-react';
import { APP_NAME } from '../lib/constants';
import { Logo } from './Layout';

export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-slate-900 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-600/30 blur-3xl" />
        <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-sky-500/20 blur-3xl" />
        <div className="relative"><Logo light /></div>
        <div className="relative max-w-md">
          <h2 className="text-3xl font-bold leading-tight text-white">Toda tu óptica, en un solo lugar.</h2>
          <p className="mt-3 text-slate-300">Pacientes, recetas, agenda, inventario y caja diaria, accesibles desde cualquier dispositivo.</p>
          <ul className="mt-8 space-y-4 text-sm text-slate-200">
            {[
              [Eye, 'Historial de graduaciones por paciente'],
              [Receipt, 'Comprobantes imprimibles con saldo pendiente'],
              [CalendarCheck, 'Agenda de turnos con estados'],
              [ShieldCheck, 'Datos privados por óptico'],
            ].map(([Icon, text]) => (
              <li key={text} className="flex items-center gap-3">
                <span className="rounded-lg bg-white/10 p-2"><Icon className="h-4 w-4 text-brand-200" /></span>{text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-slate-500">© {new Date().getFullYear()} {APP_NAME}</p>
      </div>

      <div className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden"><Logo /></div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-6 text-center text-sm text-slate-500">{footer}</div>}
        </div>
      </div>
    </div>
  );
}
