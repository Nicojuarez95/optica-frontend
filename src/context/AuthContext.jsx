import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase, unwrap } from '../lib/supabase';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (user) => {
    if (!user) { setProfile(null); return; }
    const { data } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
    setProfile(data || { id: user.id, name: user.user_metadata?.name || '', email: user.email });
  }, []);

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

  const value = { session, user: session?.user ?? null, profile, loading, signIn, signUp, signOut, updateProfile };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
