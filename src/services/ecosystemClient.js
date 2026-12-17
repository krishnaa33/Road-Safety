import { isSupabaseConfigured, supabase } from '../lib/supabaseClient.js';
import { loadUiPreferences } from '../utils/offlineQueue.js';

async function apiJson(url, options = {}) {
  const prefs = loadUiPreferences();
  const activeRole = prefs.authMode === 'OPERATIONAL' && prefs.authRole ? prefs.authRole : 'PUBLIC_DEMO';
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-SETU-ROLE': activeRole,
      ...(options.headers || {}),
    },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

async function invokeEdgeOrLocal(action, payload, localUrl, localMethod = 'POST') {
  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase.functions.invoke('orchestrate-incident', {
        body: { action, ...payload },
      });
      if (!error && data) return data;
    } catch {
      // Fall back gracefully to local demo orchestrator if Edge Function unavailable
    }
  }
  return apiJson(localUrl, {
    method: localMethod,
    body: localMethod === 'GET' ? undefined : JSON.stringify(payload || {}),
  });
}

export const ecosystemClient = {
  getBackendMode() {
    return isSupabaseConfigured() ? 'SUPABASE_CLOUD' : 'LOCAL_DEMO_ENGINE';
  },

  async fetchSnapshot() {
    if (isSupabaseConfigured() && supabase) {
      try {
        const { data, error } = await supabase.functions.invoke('orchestrate-incident', {
          body: { action: 'GET_SNAPSHOT' },
        });
        if (!error && data?.snapshot) return data.snapshot;
      } catch {
        // graceful fallback to local demo API
      }
    }
    return apiJson('/api/ecosystem');
  },

  subscribeRealtime(onSnapshot, onStatusChange) {
    let es = null;
    let retryTimer = null;
    let sbChannel = null;

    if (isSupabaseConfigured() && supabase) {
      const realtimeTables = [
        'incidents',
        'ambulances',
        'hospitals',
        'hospital_resources',
        'dispatch_assignments',
        'hospital_acceptances',
        'vital_observations',
        'response_resources',
        'notification_events',
      ];
      let channel = supabase.channel('setu112-ecosystem-realtime');
      for (const tbl of realtimeTables) {
        channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: tbl }, async () => {
          const snap = await ecosystemClient.fetchSnapshot();
          onSnapshot(snap);
        });
      }
      sbChannel = channel.subscribe((status) => {
        onStatusChange(status === 'SUBSCRIBED');
      });
    }

    const connectSse = () => {
      es = new EventSource('/api/stream');
      es.onopen = () => onStatusChange(true);
      es.addEventListener('ecosystem', (ev) => {
        try {
          const parsed = JSON.parse(ev.data);
          if (parsed?.snapshot) onSnapshot(parsed.snapshot);
        } catch {
          // ignore malformed frames
        }
      });
      es.onerror = () => {
        if (!isSupabaseConfigured()) onStatusChange(false);
        es.close();
        retryTimer = setTimeout(connectSse, 2500);
      };
    };

    connectSse();

    return () => {
      clearTimeout(retryTimer);
      if (es) es.close();
      if (sbChannel && supabase) supabase.removeChannel(sbChannel);
    };
  },

  createIncident(payload) {
    return invokeEdgeOrLocal('CREATE_INCIDENT', payload, '/api/incidents');
  },

  relaySms(payload) {
    return invokeEdgeOrLocal('SMS_RELAY', payload, '/api/incidents/sms-relay');
  },

  dispatchAmbulance(incidentId, ambulanceId, overrideReason = null, supportAmbulanceId = null) {
    return invokeEdgeOrLocal(
      'DISPATCH_AMBULANCE',
      {
        incident_id: incidentId,
        ambulance_id: ambulanceId,
        override_reason: overrideReason,
        support_ambulance_id: supportAmbulanceId,
      },
      `/api/incidents/${incidentId}/dispatch`
    );
  },

  notifyEmergencyUnit(incidentId, unitId, actorName) {
    return apiJson(`/api/incidents/${incidentId}/notify-unit`, {
      method: 'POST',
      body: JSON.stringify({ unit_id: unitId, actor_name: actorName }),
    });
  },

  ackOrEscalateIncident(incidentId, mode, actorName, reason) {
    return apiJson(`/api/incidents/${incidentId}/ack-check`, {
      method: 'POST',
      body: JSON.stringify({ mode, actor_name: actorName, reason }),
    });
  },

  updateAmbulanceStatus(incidentId, status, actorName) {
    return invokeEdgeOrLocal(
      'AMBULANCE_STATUS',
      { incident_id: incidentId, status, actor_name: actorName },
      `/api/incidents/${incidentId}/ambulance-status`
    );
  },

  respondToDispatch(incidentId, decision, reason, actorName) {
    return invokeEdgeOrLocal(
      'DISPATCH_RESPONSE',
      { incident_id: incidentId, decision, reason, actor_name: actorName },
      `/api/incidents/${incidentId}/dispatch-response`
    );
  },

  saveEmtTriage(incidentId, triagePayload) {
    return invokeEdgeOrLocal(
      'EMT_TRIAGE',
      { incident_id: incidentId, ...triagePayload },
      `/api/incidents/${incidentId}/triage-assessment`
    );
  },

  transmitMist(incidentId, mistPayload) {
    return invokeEdgeOrLocal(
      'MIST_TRANSMIT',
      { incident_id: incidentId, ...mistPayload },
      `/api/incidents/${incidentId}/mist`
    );
  },

  updateAmbulanceUnit(ambulanceId, patch) {
    return invokeEdgeOrLocal(
      'AMBULANCE_UNIT_UPDATE',
      { ambulance_id: ambulanceId, ...patch },
      `/api/ambulances/${ambulanceId}/status`,
      'PATCH'
    );
  },

  escalateNoHospital(incidentId, reason, actorName) {
    return invokeEdgeOrLocal(
      'ESCALATE_CONTROL',
      { incident_id: incidentId, reason, actor_name: actorName },
      `/api/incidents/${incidentId}/escalate`
    );
  },

  recordVitals(incidentId, payload) {
    return invokeEdgeOrLocal(
      'RECORD_VITALS',
      { incident_id: incidentId, ...payload },
      `/api/incidents/${incidentId}/vitals`
    );
  },

  matchHospital(incidentId, hospitalId, actorRole, actorName) {
    return invokeEdgeOrLocal(
      'MATCH_HOSPITAL',
      { incident_id: incidentId, hospital_id: hospitalId, actor_role: actorRole, actor_name: actorName },
      `/api/incidents/${incidentId}/match-hospital`
    );
  },

  ackPreAlert(incidentId, assignedBay, bloodUnits) {
    return invokeEdgeOrLocal(
      'ACK_PRE_ALERT',
      { incident_id: incidentId, assigned_bay: assignedBay, blood_reserved_units: bloodUnits },
      `/api/incidents/${incidentId}/pre-alert-ack`
    );
  },

  confirmArrival(incidentId) {
    return invokeEdgeOrLocal('CONFIRM_ARRIVAL', { incident_id: incidentId }, `/api/incidents/${incidentId}/arrive`);
  },

  admitPatient(incidentId) {
    return invokeEdgeOrLocal('ADMIT_PATIENT', { incident_id: incidentId }, `/api/incidents/${incidentId}/admit`);
  },

  closeCase(incidentId, outcome) {
    return invokeEdgeOrLocal('CLOSE_CASE', { incident_id: incidentId, outcome }, `/api/incidents/${incidentId}/close`);
  },

  updateHospitalCapacity(hospitalId, patch) {
    return invokeEdgeOrLocal(
      'UPDATE_HOSPITAL_CAPACITY',
      { hospital_id: hospitalId, ...patch },
      `/api/hospitals/${hospitalId}/capacity`,
      'PATCH'
    );
  },

  confirmHospitalHeartbeat(hospitalId, payload) {
    return apiJson(`/api/hospitals/${hospitalId}/heartbeat`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    });
  },

  requestIncidentInfo(incidentId, question, actorName) {
    return apiJson(`/api/incidents/${incidentId}/request-info`, {
      method: 'POST',
      body: JSON.stringify({ question, actor_name: actorName }),
    });
  },

  confirmBloodGroup(incidentId, bloodGroup, actorName) {
    return apiJson(`/api/incidents/${incidentId}/confirm-blood-group`, {
      method: 'POST',
      body: JSON.stringify({ blood_group: bloodGroup, actor_name: actorName }),
    });
  },

  importTraumaPassport(incidentId, passport, actorName) {
    return apiJson(`/api/incidents/${incidentId}/import-passport`, {
      method: 'POST',
      body: JSON.stringify({ passport, actor_name: actorName }),
    });
  },

  createTransfer(incidentId, payload) {
    return apiJson(`/api/incidents/${incidentId}/transfer`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    });
  },

  prepareScheme(incidentId, payload) {
    return apiJson(`/api/incidents/${incidentId}/scheme-prepare`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    });
  },

  addVictim(incidentId, payload) {
    return apiJson(`/api/incidents/${incidentId}/victims`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    });
  },

  updateVictim(incidentId, victimId, patch) {
    return apiJson(`/api/incidents/${incidentId}/victims/${victimId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch || {}),
    });
  },

  escalateResource(incidentId, category, actorName, notes) {
    return apiJson(`/api/incidents/${incidentId}/escalate-resource`, {
      method: 'POST',
      body: JSON.stringify({ category, actor_name: actorName, notes }),
    });
  },

  triggerScenario(type) {
    return apiJson('/api/demo/scenario', { method: 'POST', body: JSON.stringify({ type }) });
  },

  resetDemo() {
    return apiJson('/api/demo/reset', { method: 'POST', body: '{}' });
  },
};
