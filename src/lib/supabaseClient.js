import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export function isSupabaseConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export const supabase = isSupabaseConfigured()
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
      realtime: {
        params: { eventsPerSecond: 10 },
      },
    })
  : null;

export async function signInRoleDemo(email, password) {
  if (!supabase) return { user: { email, role: 'DEMO_MODE' }, mode: 'DEMO' };
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return { user: data.user, mode: 'SUPABASE' };
}

export async function uploadIncidentMedia(incidentId, file) {
  if (!supabase || !file) return null;
  const ext = file.name.split('.').pop() || 'jpg';
  const filePath = `${incidentId}/${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from('incident-media').upload(filePath, file, {
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('incident-media').getPublicUrl(filePath);
  return data.publicUrl;
}
