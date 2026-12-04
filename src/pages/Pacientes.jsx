import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Search, UserPlus, Users, Phone, ChevronRight } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Button, Card, EmptyState, ErrorBox, LoadingBlock, PageHeader, SearchInput } from '../components/ui';
import PacienteForm from '../components/PacienteForm';
import { edad, fecha, iniciales } from '../lib/format';

const normalizar = (s = '') => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export default function Pacientes() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [pacientes, setPacientes] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [orden, setOrden] = useState('nombre');
  const formOpen = params.get('nuevo') === '1';

  useEffect(() => {
    supabase.from('pacientes').select('id, nombre_completo, telefono, email, fecha_nacimiento, ultima_visita, created_at').order('nombre_completo')
      .then(({ data, error: e }) => { if (e) setError(e.message); setPacientes(data || []); });
  }, []);

  const filtrados = useMemo(() => {
    if (!pacientes) return [];
    const n = normalizar(q.trim());
    let list = n ? pacientes.filter((p) => normalizar(p.nombre_completo).includes(n) || (p.telefono || '').includes(n) || normalizar(p.email || '').includes(n)) : pacientes;
    if (orden === 'visita') list = [...list].sort((a, b) => (b.ultima_visita || '').localeCompare(a.ultima_visita || ''));
    if (orden === 'reciente') list = [...list].sort((a, b) => b.created_at.localeCompare(a.created_at));
    return list;
  }, [pacientes, q, orden]);

  const cerrarForm = () => { params.delete('nuevo'); setParams(params, { replace: true }); };

  return (
    <div>
      <PageHeader
        title="Pacientes"
        subtitle={pacientes ? `${pacientes.length} pacientes registrados` : ' '}
        actions={<Button icon={UserPlus} onClick={() => setParams({ nuevo: '1' })}>Nuevo paciente</Button>}
      />

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row">
          <SearchInput className="flex-1" icon={Search} value={q} onChange={setQ} placeholder="Buscar por nombre, teléfono o email…" />
          <select value={orden} onChange={(e) => setOrden(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm">
            <option value="nombre">Orden: A–Z</option>
            <option value="visita">Orden: última visita</option>
            <option value="reciente">Orden: más recientes</option>
          </select>
        </div>

        {error && <div className="p-4"><ErrorBox>{error}</ErrorBox></div>}
        {!pacientes ? <LoadingBlock /> : filtrados.length === 0 ? (
          q ? <EmptyState icon={Search} title="Sin resultados" description={`No encontramos pacientes que coincidan con “${q}”.`} />
            : <EmptyState icon={Users} title="Todavía no hay pacientes" description="Registrá tu primer paciente para empezar a cargar recetas." action={<Button icon={UserPlus} onClick={() => setParams({ nuevo: '1' })}>Nuevo paciente</Button>} />
        ) : (
          <>
            {/* tabla escritorio */}
            <table className="hidden w-full text-sm md:table">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-5 py-3">Paciente</th><th className="px-5 py-3">Contacto</th><th className="px-5 py-3">Edad</th><th className="px-5 py-3">Última visita</th><th className="w-10" /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtrados.map((p) => (
                  <tr key={p.id} onClick={() => navigate(`/pacientes/${p.id}`)} className="cursor-pointer hover:bg-slate-50">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">{iniciales(p.nombre_completo)}</span>
                        <span className="font-medium text-slate-900">{p.nombre_completo}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-slate-600">
                      <div>{p.telefono || '—'}</div>
                      {p.email && <div className="text-xs text-slate-400">{p.email}</div>}
                    </td>
                    <td className="px-5 py-3 text-slate-600">{edad(p.fecha_nacimiento) ?? '—'}</td>
                    <td className="px-5 py-3 text-slate-600">{fecha(p.ultima_visita)}</td>
                    <td className="px-3"><ChevronRight className="h-4 w-4 text-slate-300" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* lista móvil */}
            <ul className="divide-y divide-slate-100 md:hidden">
              {filtrados.map((p) => (
                <li key={p.id}>
                  <Link to={`/pacientes/${p.id}`} className="flex items-center gap-3 px-4 py-3 active:bg-slate-50">
                    <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700">{iniciales(p.nombre_completo)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-900">{p.nombre_completo}</span>
                      <span className="flex items-center gap-1 text-xs text-slate-500"><Phone className="h-3 w-3" />{p.telefono || 'Sin teléfono'} · Visita {fecha(p.ultima_visita)}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-300" />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      {formOpen && <PacienteForm open onClose={cerrarForm} onSaved={(p) => navigate(`/pacientes/${p.id}`)} />}
    </div>
  );
}
