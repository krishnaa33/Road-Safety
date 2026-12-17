import React, { createContext, useContext, useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient.js';
import { loadUiPreferences, saveUiPreferences } from '../utils/offlineQueue.js';

const AuthContext = createContext(null);

export const ROLE_META = {
  PUBLIC_DEMO: {
    id: 'PUBLIC_DEMO',
    label: 'Public Demo (All Roles)',
    description: 'Unrestricted demonstration mode across Citizen, Ambulance, Hospital, and Control Room.',
  },
  CITIZEN: {
    id: 'CITIZEN',
    label: 'Citizen / Good Samaritan',
    description: 'Authorized for SOS crash reporting and responder tracking (/sos).',
  },
  AMBULANCE: {
    id: 'AMBULANCE',
    label: 'Ambulance / EMT Crew',
    description: 'Authorized for mission updates, live vitals, QR passport, and ER pre-alerts (/ambulance).',
  },
  HOSPITAL: {
    id: 'HOSPITAL',
    label: 'Hospital Emergency Dept',
    description: 'Authorized for trauma capacity management, bay locking, and ER admission (/hospital).',
  },
  CONTROL_ROOM: {
    id: 'CONTROL_ROOM',
    label: 'Central Control Room 112',
    description: 'Full operational command across dispatch, hospital matching, and analytics.',
  },
};

export function AuthProvider({ children }) {
  const [authState, setAuthState] = useState(() => {
    const prefs = loadUiPreferences();
    return {
      mode: prefs.authMode || 'PUBLIC_DEMO', // 'PUBLIC_DEMO' | 'OPERATIONAL'
      role: prefs.authRole || 'PUBLIC_DEMO',
      userName: prefs.authUserName || 'Demo Responder',
      email: prefs.authEmail || '',
    };
  });

  useEffect(() => {
    if (!isSupabaseConfigured() || !supabase) return;
    supabase.auth.getSession().then(async ({ data }) => {
      const user = data?.session?.user;
      if (!user) return;
      const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single();
      if (profile) {
        setAuthState({
          mode: 'OPERATIONAL',
          role: profile.role,
          userName: profile.full_name,
          email: user.email || '',
        });
      }
    });
  }, []);

  const persist = (next) => {
    setAuthState(next);
    saveUiPreferences({
      authMode: next.mode,
      authRole: next.role,
      authUserName: next.userName,
      authEmail: next.email,
    });
  };

  const switchToDemoMode = () => {
    persist({
      mode: 'PUBLIC_DEMO',
      role: 'PUBLIC_DEMO',
      userName: 'Public Demo Operator',
      email: '',
    });
  };

  const signInOperationalRole = async ({ role, name, email, password }) => {
    if (isSupabaseConfigured() && supabase && email && password) {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      const { data: profile } = await supabase.from('profiles').select('*').eq('id', data.user.id).single();
      const resolvedRole = profile?.role || role;
      persist({
        mode: 'OPERATIONAL',
        role: resolvedRole,
        userName: profile?.full_name || name || email,
        email,
      });
      return;
    }

    persist({
      mode: 'OPERATIONAL',
      role,
      userName: name || ROLE_META[role]?.label || role,
      email: email || `${role.toLowerCase()}@setu112.gov.in`,
    });
  };

  const signOut = async () => {
    if (isSupabaseConfigured() && supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    switchToDemoMode();
  };

  const canAccessRole = (requiredRole) => {
    if (authState.mode === 'PUBLIC_DEMO') return true;
    if (authState.role === 'CONTROL_ROOM') return true;
    return authState.role === requiredRole;
  };

  return (
    <AuthContext.Provider
      value={{
        authState,
        isDemoMode: authState.mode === 'PUBLIC_DEMO',
        canAccessRole,
        switchToDemoMode,
        signInOperationalRole,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
