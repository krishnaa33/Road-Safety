// SETU 112 — Secure Server-Side Supabase Edge Function
// Verifies JWT + Role-Based Authorization, Sanitizes Inputs, Enforces Authoritative DB Transitions,
// Records Audit Logs & Notification Events. Service-role key remains strictly inside Deno env.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function sanitizeText(val: unknown, maxLen = 280): string {
  return String(val ?? '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function computeTriageScore(input: Record<string, unknown>): { score: number; severity: string; tier: string } {
  let score = 40;
  if (input.conscious_status === 'UNCONSCIOUS') score += 24;
  if (input.bleeding_status === 'SEVERE') score += 18;
  if (input.trapped_status === 'TRAPPED') score += 14;
  if (input.airway_risk) score += 10;
  score = Math.min(100, Math.max(15, score));
  const severity = score >= 78 ? 'CRITICAL' : score >= 52 ? 'HIGH' : 'MODERATE';
  const tier = score >= 78 ? 'PLATINUM_CRITICAL' : score >= 52 ? 'GOLD_URGENT' : 'STANDARD';
  return { score, severity, tier };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

    const authHeader = req.headers.get('Authorization') ?? '';
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: userRes } = await userClient.auth.getUser();
    const user = userRes?.user ?? null;

    let callerRole = 'CITIZEN';
    let callerHospitalId: string | null = null;
    if (user) {
      const { data: profile } = await adminClient
        .from('profiles')
        .select('role, hospital_id, full_name')
        .eq('id', user.id)
        .single();
      if (profile) {
        callerRole = profile.role;
        callerHospitalId = profile.hospital_id;
      }
    }

    const body = await req.json();
    const action = sanitizeText(body?.action, 64);

    // Role authorization gate for operational actions
    const requireRoles = (allowed: string[]) => {
      if (!user) throw new Error('Authentication required for operational command');
      if (!allowed.includes(callerRole)) {
        throw new Error(`Forbidden: role ${callerRole} lacks permission for ${action}`);
      }
    };

    if (action === 'CREATE_INCIDENT') {
      const lat = Number(body.location_lat);
      const lng = Number(body.location_lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        throw new Error('Invalid geographic coordinates');
      }
      const clientPacketId = body.client_packet_id ? sanitizeText(body.client_packet_id, 96) : null;
      if (clientPacketId) {
        const { data: existing } = await adminClient
          .from('incidents')
          .select('*')
          .eq('client_packet_id', clientPacketId)
          .maybeSingle();
        if (existing) {
          return new Response(JSON.stringify({ incident: existing, deduplicated: true }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }

      const { score, severity, tier } = computeTriageScore(body);
      const now = new Date();
      const code = `GH-${now.getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`;
      const { data: incident, error } = await adminClient
        .from('incidents')
        .insert({
          code,
          client_packet_id: clientPacketId,
          status: 'TRIAGE',
          severity,
          priority_tier: tier,
          triage_score: score,
          vehicle_category: sanitizeText(body.vehicle_category || body.crash_type || 'UNKNOWN', 48),
          victims_count: Math.min(99, Math.max(1, Number(body.victims_count || 1))),
          location_lat: lat,
          location_lng: lng,
          location_label: sanitizeText(body.location_label || 'Highway Corridor', 200),
          location_verified: body.location_verified !== false,
          reported_by_user_id: user?.id ?? null,
          reported_by: sanitizeText(body.reported_by || 'Good Samaritan', 100),
          triaged_at: now.toISOString(),
          golden_hour_deadline: new Date(now.getTime() + 60 * 60 * 1000).toISOString(),
          platinum_hour_deadline: new Date(now.getTime() + 10 * 60 * 1000).toISOString(),
        })
        .select()
        .single();
      if (error) throw error;

      await adminClient.from('triage_assessments').insert({
        incident_id: incident.id,
        assessed_by_role: 'ORCHESTRATOR',
        assessed_by_name: 'SETU 112 Edge Triage',
        triage_score: score,
      });

      await adminClient.from('notification_events').insert({
        incident_id: incident.id,
        target_role: 'CONTROL_ROOM',
        event_type: 'NEW_CRASH',
        title: `New ${severity} SOS: ${incident.code}`,
        body: incident.location_label,
      });

      await adminClient.from('audit_logs').insert({
        incident_id: incident.id,
        actor_user_id: user?.id ?? null,
        actor_role: callerRole,
        actor_name: incident.reported_by,
        action_type: 'CREATE_INCIDENT',
        entity_table: 'incidents',
        entity_id: incident.id,
        new_state_json: { status: 'TRIAGE', triage_score: score },
        message: `Incident ${incident.code} created & auto-triaged`,
      });

      return new Response(JSON.stringify({ incident, deduplicated: false }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'UPDATE_HOSPITAL_CAPACITY') {
      requireRoles(['HOSPITAL', 'CONTROL_ROOM']);
      const hospitalId = sanitizeText(body.hospital_id, 64);
      if (callerRole === 'HOSPITAL' && callerHospitalId && callerHospitalId !== hospitalId) {
        throw new Error('Hospital-scoped restriction: cannot modify another hospital facility');
      }

      const { data: hospital, error } = await adminClient
        .from('hospitals')
        .update({
          operational_status: body.accepting_status || 'ACCEPTING',
          last_heartbeat_at: new Date().toISOString(),
        })
        .eq('id', hospitalId)
        .select()
        .single();
      if (error) throw error;

      if (body.er_bays_avail !== undefined || body.icu_beds_avail !== undefined || body.ct_ready !== undefined) {
        await adminClient
          .from('hospital_resources')
          .update({
            ...(body.er_bays_avail !== undefined ? { er_bays_avail: Number(body.er_bays_avail) } : {}),
            ...(body.icu_beds_avail !== undefined ? { icu_beds_avail: Number(body.icu_beds_avail) } : {}),
            ...(body.ct_ready !== undefined ? { ct_ready: Boolean(body.ct_ready) } : {}),
            ...(body.ot_ready !== undefined ? { ot_ready: Boolean(body.ot_ready) } : {}),
            updated_by: sanitizeText(body.updated_by || 'Hospital Operator', 100),
          })
          .eq('hospital_id', hospitalId);
      }

      await adminClient.from('audit_logs').insert({
        hospital_id: hospitalId,
        actor_user_id: user?.id ?? null,
        actor_role: callerRole,
        actor_name: sanitizeText(body.updated_by || 'Hospital Operator', 100),
        action_type: 'READINESS_UPDATE',
        entity_table: 'hospital_resources',
        entity_id: hospitalId,
        new_state_json: body,
        message: `Updated readiness for ${hospital.code}`,
      });

      // Automatic anti-rejection diversion check
      if (hospital.operational_status === 'DIVERTED' || body.er_bays_avail === 0) {
        const { data: affected } = await adminClient
          .from('incidents')
          .select('*')
          .eq('assigned_hospital_id', hospitalId)
          .in('status', ['HOSPITAL_MATCHING', 'ER_PRE_ALERT']);
        const { data: candidates } = await adminClient
          .from('hospitals')
          .select('*, hospital_resources!inner(*)')
          .neq('id', hospitalId)
          .neq('operational_status', 'DIVERTED')
          .gt('hospital_resources.er_bays_avail', 0);

        for (const inc of affected || []) {
          const best = (candidates || []).sort(
            (a, b) =>
              haversineKm(inc.location_lat, inc.location_lng, a.lat, a.lng) -
              haversineKm(inc.location_lat, inc.location_lng, b.lat, b.lng)
          )[0];
          if (best) {
            await adminClient
              .from('incidents')
              .update({
                assigned_hospital_id: best.id,
                reroute_count: (inc.reroute_count || 0) + 1,
                reroute_alert: `Auto-rerouted to ${best.name}`,
              })
              .eq('id', inc.id);
          }
        }
      }

      return new Response(JSON.stringify({ hospital }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Default snapshot query
    const [{ data: hospitals }, { data: ambulances }, { data: incidents }, { data: responseResources }] =
      await Promise.all([
        adminClient.from('hospitals').select('*, hospital_resources(*)'),
        adminClient.from('ambulances').select('*'),
        adminClient.from('incidents').select('*').order('reported_at', { ascending: false }),
        adminClient.from('response_resources').select('*'),
      ]);

    return new Response(
      JSON.stringify({ snapshot: { hospitals, ambulances, incidents, response_resources: responseResources } }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
