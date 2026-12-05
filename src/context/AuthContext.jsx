import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase, unwrap } from '../lib/supabase';
import { api } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [cuenta, setCuenta] = useState({ suscripcion: null, esAdmin: false });

  // Estado de la suscripción y permisos de administrador (lo calcula el servidor)
  const refrescar = useCallback(async () => {
    try {
      const yo = await api('/yo');
      setCuenta({ suscripcion: yo.suscripcion, esAdmin: !!yo.es_admin });
    } catch {
      setCuenta({ suscripcion: null, esAdmin: false });
    }
  }, []);

  const loadProfile = useCallback(async (user) => {
    if (!user) { setProfile(null); setCuenta({ suscripcion: null, esAdmin: false }); return; }
    const { data } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
    setProfile(data || { id: user.id, name: user.user_metadata?.name || '', email: user.email });
    refrescar();
  }, [refrescar]);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadProfile(data.session?.user);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setTimeout(() => loadProfile(s?.user), 0); // no bloquear el callback de auth
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  const signIn = async (email, password) => {
    unwrap(await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password }));
  };

  const signUp = async (name, email, password) => {
    const data = unwrap(await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: { data: { name: name.trim() }, emailRedirectTo: `${window.location.origin}/login` },
    }));
    return { needsConfirmation: !data.session };
  };

  const signOut = () => supabase.auth.signOut();

  const updateProfile = async (values) => {
    const data = unwrap(await supabase.from('profiles').update(values).eq('id', session.user.id).select().single());
    setProfile(data);
    return data;
  };

  const value = {
    session, user: session?.user ?? null, profile, loading, signIn, signUp, signOut, updateProfile,
    suscripcion: cuenta.suscripcion, esAdmin: cuenta.esAdmin, refrescar,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
