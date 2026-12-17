import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, seedInitialData } from './db.js';
import {
  acknowledgeAndEscalateCheck,
  addIncidentVictim,
  computeTriage,
  confirmBloodGroup,
  createHospitalTransfer,
  createIncidentRecord,
  decodeSmsPacket,
  dispatchAmbulanceToIncident,
  escalateAdditionalResource,
  estimateEtaMinutes,
  evaluateReroutesForHospital,
  getEcosystemSnapshot,
  haversineKm,
  importVerifiedTraumaPassport,
  logHospitalReadinessChange,
  logIncidentEvent,
  matchHospitalAndPreAlert,
  notifyEmergencyUnit,
  rankHospitalsForIncident,
  recordVitals,
  requestIncidentInfo,
  respondToDispatch,
  saveEmtTriage,
  saveSchemePreparation,
  transmitMistReport,
  updateIncidentVictim,
} from './engine.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json({ limit: '1mb' }));

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    const roleHeader = req.get('x-setu-role');
    if (!roleHeader || roleHeader === 'PUBLIC_DEMO' || roleHeader === 'CONTROL_ROOM') {
      return next();
    }
    if (allowedRoles.includes(roleHeader)) {
      return next();
    }
    return res.status(403).json({
      error: `Unauthorized: Role ${roleHeader} is not permitted for ${req.method} ${req.path}`,
    });
  };
}

// SSE subscribers
const sseClients = new Set();

function broadcastSnapshot(eventType = 'snapshot', meta = null) {
  if (sseClients.size === 0) return;
  const snapshot = getEcosystemSnapshot();
  const payload = JSON.stringify({ eventType, meta, snapshot });
  for (const res of sseClients) {
    try {
      res.write(`event: ecosystem\ndata: ${payload}\n\n`);
    } catch {
      sseClients.delete(res);
    }
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'prana-golden-hour-orchestrator', time: new Date().toISOString() });
});

app.get('/api/ecosystem', (_req, res) => {
  res.json(getEcosystemSnapshot());
});

app.get('/api/stream', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write(': connected\n\n');
  sseClients.add(res);

  const initial = JSON.stringify({ eventType: 'connected', meta: null, snapshot: getEcosystemSnapshot() });
  res.write(`event: ecosystem\ndata: ${initial}\n\n`);

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
      sseClients.delete(res);
    }
  }, 15000);

  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.delete(res);
  });
});

// 1. Citizen / Good Samaritan Crash Report (Online, Low-Net, or Manual Unverified Location)
app.post('/api/incidents', (req, res) => {
  try {
    const body = req.body || {};
    const hasLat = body.location_lat !== undefined && body.location_lat !== null && body.location_lat !== '';
    const hasLng = body.location_lng !== undefined && body.location_lng !== null && body.location_lng !== '';
    if (hasLat !== hasLng) {
      return res.status(400).json({ error: 'Both location_lat and location_lng are required together.' });
    }
    if (hasLat && hasLng) {
      const lat = Number(body.location_lat);
      const lng = Number(body.location_lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return res.status(400).json({ error: 'Invalid GPS coordinates: expected lat in -90..90 and lng in -180..180.' });
      }
    }
    if (body.victims_count !== undefined && body.victims_count !== null) {
      const vCount = Number(body.victims_count);
      if (!Number.isInteger(vCount) || vCount < 1 || vCount > 99) {
        return res.status(400).json({ error: 'Invalid victims_count: expected integer between 1 and 99.' });
      }
    }
    const hasCoords = hasLat && hasLng;
    if (!hasCoords && !String(body.location_label || '').trim()) {
      return res.status(400).json({ error: 'Provide GPS coordinates or a manual location description.' });
    }
    const { incident, deduplicated } = createIncidentRecord({
      ...body,
      location_lat: hasCoords ? Number(body.location_lat) : 9.9252,
      location_lng: hasCoords ? Number(body.location_lng) : 78.1198,
      location_verified: body.location_verified ?? hasCoords,
    });
    if (!deduplicated) {
      broadcastSnapshot('incident_created', { incident_id: incident.id, code: incident.code });
    }
    res.status(deduplicated ? 200 : 201).json({ incident, deduplicated, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 1b. Zero-Network Compressed SMS / LoRa Mesh Relay (Simulated 2G Dead-Zone Gateway)
app.post('/api/incidents/sms-relay', (req, res) => {
  try {
    const { raw_packet, location_label, reported_by, reporter_phone, client_packet_id, offline_queued_at } = req.body || {};
    const decoded = decodeSmsPacket(raw_packet);
    const { incident, deduplicated } = createIncidentRecord({
      ...decoded,
      crash_type: decoded.crash_type || (decoded.trapped_status === 'TRAPPED' ? 'HIGHWAY_ROLLOVER' : 'UNKNOWN_CRASH'),
      location_label: location_label || `Simulated 2G SMS Fix (${decoded.location_lat.toFixed(4)}, ${decoded.location_lng.toFixed(4)})`,
      location_verified: req.body?.location_verified ?? false,
      landmark: `Decoded from ${String(raw_packet).length}B Simulated Dead-Zone SMS Packet`,
      reported_by: reported_by || 'Good Samaritan (Simulated SMS Relay)',
      reporter_phone: reporter_phone || '+91-SMS-SIM',
      network_mode: 'OFFLINE_SMS',
      sms_packet: raw_packet,
      client_packet_id: client_packet_id || decoded.client_packet_id,
      offline_queued_at: offline_queued_at || decoded.offline_queued_at,
    });
    if (!deduplicated) {
      broadcastSnapshot('sms_relayed', { incident_id: incident.id, code: incident.code });
    }
    res.status(deduplicated ? 200 : 201).json({ incident, deduplicated, decoded, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 2. Control Room Dispatch Ambulance (with optional Human Override & Support BLS)
app.post('/api/incidents/:id/dispatch', requireRole('CONTROL_ROOM'), (req, res) => {
  try {
    const { ambulance_id, actor_name, override_reason, support_ambulance_id } = req.body || {};
    if (!ambulance_id) return res.status(400).json({ error: 'ambulance_id is required' });
    const incident = dispatchAmbulanceToIncident(
      req.params.id,
      ambulance_id,
      'CONTROL_ROOM',
      actor_name || 'Central Dispatch Officer',
      override_reason || null,
      support_ambulance_id || null
    );
    broadcastSnapshot('ambulance_dispatched', { incident_id: incident.id, ambulance_id });
    res.json({ incident, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 2b. Notify Fire / Extrication / Traffic Support Unit (Simulated)
app.post('/api/incidents/:id/notify-unit', (req, res) => {
  try {
    const { unit_id, actor_name } = req.body || {};
    if (!unit_id) return res.status(400).json({ error: 'unit_id is required' });
    const unit = notifyEmergencyUnit(req.params.id, unit_id, actor_name);
    broadcastSnapshot('support_unit_notified', { incident_id: req.params.id, unit_id });
    res.json({ unit, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 2c. Acknowledge Emergency / Check Escalation Timeout
app.post('/api/incidents/:id/ack-check', (req, res) => {
  try {
    const { mode, actor_name, reason } = req.body || {};
    const result = acknowledgeAndEscalateCheck(req.params.id, mode || 'ACKNOWLEDGE', actor_name, reason);
    broadcastSnapshot('ack_or_escalation', { incident_id: req.params.id, mode });
    res.json({ ...result, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 3. Ambulance Status & Lifecycle Progression
app.post('/api/incidents/:id/ambulance-status', requireRole('AMBULANCE'), (req, res) => {
  try {
    const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(req.params.id);
    if (!inc) return res.status(404).json({ error: 'Incident not found' });

    const { status, actor_name } = req.body || {};
    const amb = inc.assigned_ambulance_id
      ? db.prepare('SELECT * FROM ambulances WHERE id = ?').get(inc.assigned_ambulance_id)
      : null;
    if (!amb) return res.status(400).json({ error: 'No ambulance assigned to this incident yet' });

    const iso = new Date().toISOString();

    if (status === 'EN_ROUTE') {
      const distKm = haversineKm(amb.lat, amb.lng, inc.location_lat, inc.location_lng);
      const eta = estimateEtaMinutes(distKm, amb.speed_kmph);
      db.prepare(`UPDATE ambulances SET status = 'EN_ROUTE', eta_minutes = ?, updated_at = ? WHERE id = ?`).run(
        eta,
        iso,
        amb.id
      );
      db.prepare(`
        UPDATE incidents
        SET status = 'AMBULANCE_EN_ROUTE', en_route_at = COALESCE(en_route_at, ?), updated_at = ?
        WHERE id = ?
      `).run(iso, iso, inc.id);
      logIncidentEvent(
        inc.id,
        inc.status,
        'AMBULANCE_EN_ROUTE',
        'AMBULANCE',
        actor_name || `${amb.emt_name} (${amb.call_sign})`,
        `${amb.call_sign} en route to crash site. ETA ${eta} min.`
      );
    } else if (status === 'ON_SCENE' || status === 'AT_SCENE') {
      db.prepare(`
        UPDATE ambulances
        SET status = 'ON_SCENE', lat = ?, lng = ?, eta_minutes = 0, updated_at = ?
        WHERE id = ?
      `).run(inc.location_lat, inc.location_lng, iso, amb.id);

      // Automatically enter HOSPITAL_MATCHING once EMT reaches victim
      db.prepare(`
        UPDATE incidents
        SET status = CASE WHEN status IN ('DISPATCH', 'AMBULANCE_EN_ROUTE', 'TRIAGE') THEN 'HOSPITAL_MATCHING' ELSE status END,
            on_scene_at = COALESCE(on_scene_at, ?),
            hospital_matched_at = COALESCE(hospital_matched_at, ?),
            updated_at = ?
        WHERE id = ?
      `).run(iso, iso, iso, inc.id);

      logIncidentEvent(
        inc.id,
        inc.status,
        'HOSPITAL_MATCHING',
        'AMBULANCE',
        actor_name || `${amb.emt_name} (${amb.call_sign})`,
        `${amb.call_sign} arrived on scene. Stabilizing victim & initiating optimal Hospital Matching.`
      );
    } else if (status === 'TRANSPORTING') {
      if (!inc.assigned_hospital_id) {
        // Auto-pick best hospital so EMT is never stuck without destination
        const ranked = rankHospitalsForIncident(inc, amb.lat, amb.lng);
        const best = ranked.find((h) => h.eligible);
        if (!best) throw new Error('No eligible trauma hospitals with capacity found!');
        matchHospitalAndPreAlert(inc.id, best.id, 'ORCHESTRATOR', 'Auto-Match Anti-Rejection Engine');
      }
      const refreshedInc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(inc.id);
      const hosp = db.prepare('SELECT * FROM hospitals WHERE id = ?').get(refreshedInc.assigned_hospital_id);
      const distKm = haversineKm(amb.lat, amb.lng, hosp.lat, hosp.lng);
      const eta = estimateEtaMinutes(distKm, amb.speed_kmph);

      db.prepare(`UPDATE ambulances SET status = 'TRANSPORTING', eta_minutes = ?, updated_at = ? WHERE id = ?`).run(
        eta,
        iso,
        amb.id
      );
      db.prepare('UPDATE incidents SET transporting_at = COALESCE(transporting_at, ?), updated_at = ? WHERE id = ?').run(
        iso,
        iso,
        inc.id
      );
      logIncidentEvent(
        inc.id,
        refreshedInc.status,
        refreshedInc.status,
        'AMBULANCE',
        actor_name || `${amb.emt_name} (${amb.call_sign})`,
        `Departed scene. Transporting victim to ${hosp.name} (ETA ${eta} min).`
      );
    } else if (status === 'AT_HOSPITAL') {
      if (!inc.assigned_hospital_id) throw new Error('No destination hospital assigned');
      const hosp = db.prepare('SELECT * FROM hospitals WHERE id = ?').get(inc.assigned_hospital_id);
      db.prepare(`
        UPDATE ambulances
        SET status = 'AT_HOSPITAL', lat = ?, lng = ?, eta_minutes = 0, updated_at = ?
        WHERE id = ?
      `).run(hosp.lat, hosp.lng, iso, amb.id);

      db.prepare(`
        UPDATE incidents
        SET status = 'PATIENT_ARRIVAL', arrived_at = COALESCE(arrived_at, ?), reroute_alert = NULL, updated_at = ?
        WHERE id = ?
      `).run(iso, iso, inc.id);

      logIncidentEvent(
        inc.id,
        inc.status,
        'PATIENT_ARRIVAL',
        'AMBULANCE',
        actor_name || `${amb.emt_name} (${amb.call_sign})`,
        `Patient arrived at ${hosp.name} ER Gate. Trauma team handoff underway.`
      );
    } else {
      return res.status(400).json({ error: `Unsupported ambulance status: ${status}` });
    }

    broadcastSnapshot('ambulance_status_updated', { incident_id: inc.id, status });
    res.json({ incident: db.prepare('SELECT * FROM incidents WHERE id = ?').get(inc.id), snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 3b. Ambulance Accept / Reject Dispatch
app.post('/api/incidents/:id/dispatch-response', requireRole('AMBULANCE'), (req, res) => {
  try {
    const { decision, reason, actor_name } = req.body || {};
    const result = respondToDispatch(req.params.id, decision, reason, actor_name);
    broadcastSnapshot('dispatch_response', { incident_id: req.params.id, ...result });
    res.json({ ...result, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 3c. EMT Rapid Visual Triage Assessment
app.post('/api/incidents/:id/triage-assessment', requireRole('AMBULANCE'), (req, res) => {
  try {
    const { actor_name, ...triagePayload } = req.body || {};
    const result = saveEmtTriage(req.params.id, triagePayload, actor_name);
    broadcastSnapshot('emt_triage_saved', { incident_id: req.params.id });
    res.json({ triage: result, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 3d. Structured MIST Report Transmission to Hospital
app.post('/api/incidents/:id/mist', requireRole('AMBULANCE'), (req, res) => {
  try {
    const { actor_name, ...mistPayload } = req.body || {};
    const record = transmitMistReport(req.params.id, mistPayload, actor_name);
    broadcastSnapshot('mist_transmitted', { incident_id: req.params.id });
    res.json({ mist_report: record, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 3e. Ambulance Shift / Offline / Availability Status
app.patch('/api/ambulances/:id/status', requireRole('AMBULANCE'), (req, res) => {
  try {
    const amb = db.prepare('SELECT * FROM ambulances WHERE id = ?').get(req.params.id);
    if (!amb) return res.status(404).json({ error: 'Ambulance not found' });
    const { status, shift_status } = req.body || {};
    const iso = new Date().toISOString();
    const nextStatus = status || amb.status;
    const nextShift = shift_status || amb.shift_status || 'ON_DUTY';
    db.prepare('UPDATE ambulances SET status = ?, shift_status = ?, updated_at = ? WHERE id = ?').run(
      nextStatus,
      nextShift,
      iso,
      amb.id
    );
    broadcastSnapshot('ambulance_unit_updated', { ambulance_id: amb.id });
    res.json({ ambulance: db.prepare('SELECT * FROM ambulances WHERE id = ?').get(amb.id), snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 3f. Escalate to Control Room when No Hospital Meets Minimum Clinical Criteria
app.post('/api/incidents/:id/escalate', (req, res) => {
  try {
    const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(req.params.id);
    if (!inc) return res.status(404).json({ error: 'Incident not found' });
    const { reason, actor_name } = req.body || {};
    logIncidentEvent(
      inc.id,
      inc.status,
      inc.status,
      'AMBULANCE',
      actor_name || 'EMT Crew',
      `CONTROL ROOM ESCALATION: ${reason || 'No hospital meets minimum clinical requirements; requesting human override.'}`,
      { escalation: true }
    );
    broadcastSnapshot('control_escalation', { incident_id: inc.id });
    res.json({ escalated: true, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 4. EMT Vitals & Interventions Telemetry (Single or Offline Batch Sync)
app.post('/api/incidents/:id/vitals', requireRole('AMBULANCE'), (req, res) => {
  try {
    const body = req.body || {};
    const batch = Array.isArray(body.batch) ? body.batch : [body];
    let lastResult = null;
    for (const item of batch) {
      lastResult = recordVitals(req.params.id, item);
    }
    broadcastSnapshot('vitals_recorded', { incident_id: req.params.id, count: batch.length });
    res.json({ ...lastResult, synced_count: batch.length, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 5. Match Hospital & Trigger ER Pre-Alert
app.post('/api/incidents/:id/match-hospital', (req, res) => {
  try {
    const { hospital_id, actor_role, actor_name } = req.body || {};
    if (!hospital_id) return res.status(400).json({ error: 'hospital_id is required' });
    const incident = matchHospitalAndPreAlert(
      req.params.id,
      hospital_id,
      actor_role || 'CONTROL_ROOM',
      actor_name || 'Hospital Matching Engine',
      false
    );
    broadcastSnapshot('hospital_matched', { incident_id: incident.id, hospital_id });
    res.json({ incident, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 6. Hospital ER Pre-Alert Acknowledgement & Trauma Bay Assignment
app.post('/api/incidents/:id/pre-alert-ack', requireRole('HOSPITAL'), (req, res) => {
  try {
    const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(req.params.id);
    if (!inc) return res.status(404).json({ error: 'Incident not found' });
    if (!inc.assigned_hospital_id) return res.status(400).json({ error: 'No hospital matched to this incident' });

    const { assigned_bay, blood_reserved_units, actor_name, notes } = req.body || {};
    const iso = new Date().toISOString();
    const bay = assigned_bay || 'Red Resuscitation Bay 1';
    const bloodUnits = Number(blood_reserved_units ?? (inc.bleeding_status === 'SEVERE' ? 2 : 0));

    db.prepare(`
      UPDATE hospital_pre_alerts
      SET status = 'BAY_ASSIGNED',
          assigned_bay = ?,
          trauma_team_ready = 1,
          blood_reserved_units = ?,
          notes = COALESCE(?, notes),
          ack_at = ?
      WHERE incident_id = ? AND hospital_id = ? AND status != 'REROUTED'
    `).run(bay, bloodUnits, notes || null, iso, inc.id, inc.assigned_hospital_id);

    db.prepare(`
      UPDATE incidents
      SET pre_alert_ack_at = COALESCE(pre_alert_ack_at, ?), updated_at = ?
      WHERE id = ?
    `).run(iso, iso, inc.id);

    const hosp = db.prepare('SELECT * FROM hospitals WHERE id = ?').get(inc.assigned_hospital_id);
    logIncidentEvent(
      inc.id,
      inc.status,
      inc.status,
      'HOSPITAL',
      actor_name || `${hosp.code} ER Charge Nurse`,
      `Pre-Alert Acknowledged! ${bay} locked, Trauma Team mobilized${bloodUnits > 0 ? `, ${bloodUnits}u O- Blood reserved` : ''}.`,
      { assigned_bay: bay, blood_reserved_units: bloodUnits }
    );

    broadcastSnapshot('pre_alert_acked', { incident_id: inc.id, bay });
    res.json({ incident: db.prepare('SELECT * FROM incidents WHERE id = ?').get(inc.id), snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 7. Hospital Gate Arrival Confirmation
app.post('/api/incidents/:id/arrive', requireRole('HOSPITAL', 'AMBULANCE'), (req, res) => {
  try {
    const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(req.params.id);
    if (!inc) return res.status(404).json({ error: 'Incident not found' });
    if (!inc.assigned_hospital_id) return res.status(400).json({ error: 'No hospital assigned' });

    const hosp = db.prepare('SELECT * FROM hospitals WHERE id = ?').get(inc.assigned_hospital_id);
    const iso = new Date().toISOString();

    if (inc.assigned_ambulance_id) {
      db.prepare(`
        UPDATE ambulances SET status = 'AT_HOSPITAL', lat = ?, lng = ?, eta_minutes = 0, updated_at = ? WHERE id = ?
      `).run(hosp.lat, hosp.lng, iso, inc.assigned_ambulance_id);
    }

    db.prepare(`
      UPDATE incidents SET status = 'PATIENT_ARRIVAL', arrived_at = COALESCE(arrived_at, ?), reroute_alert = NULL, updated_at = ? WHERE id = ?
    `).run(iso, iso, inc.id);

    logIncidentEvent(
      inc.id,
      inc.status,
      'PATIENT_ARRIVAL',
      'HOSPITAL',
      req.body?.actor_name || `${hosp.code} Triage Desk`,
      `Patient wheeled directly into pre-assigned Trauma Bay at ${hosp.name}. Zero gate wait.`
    );

    broadcastSnapshot('patient_arrived', { incident_id: inc.id });
    res.json({ incident: db.prepare('SELECT * FROM incidents WHERE id = ?').get(inc.id), snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 8. Zero-Delay Emergency Admission
app.post('/api/incidents/:id/admit', requireRole('HOSPITAL'), (req, res) => {
  try {
    const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(req.params.id);
    if (!inc) return res.status(404).json({ error: 'Incident not found' });
    if (!inc.assigned_hospital_id) return res.status(400).json({ error: 'No hospital assigned' });

    const hosp = db.prepare('SELECT * FROM hospitals WHERE id = ?').get(inc.assigned_hospital_id);
    const iso = new Date().toISOString();
    const mrn = `ER-${hosp.code.replace(/[^A-Z0-9]/g, '')}-${Math.floor(10000 + Math.random() * 89999)}`;

    // Reserve actual bed on admission
    db.prepare(`
      UPDATE hospitals
      SET er_bays_avail = MAX(0, er_bays_avail - 1),
          icu_beds_avail = CASE WHEN ? = 'CRITICAL' THEN MAX(0, icu_beds_avail - 1) ELSE icu_beds_avail END,
          updated_at = ?
      WHERE id = ?
    `).run(inc.severity, iso, hosp.id);

    db.prepare(`
      UPDATE admission_packets
      SET er_mrn = ?, admitted_at = ?
      WHERE incident_id = ?
    `).run(mrn, iso, inc.id);

    db.prepare(`
      UPDATE incidents
      SET status = 'ADMISSION', arrived_at = COALESCE(arrived_at, ?), admitted_at = ?, updated_at = ?
      WHERE id = ?
    `).run(iso, iso, iso, inc.id);

    logIncidentEvent(
      inc.id,
      inc.status,
      'ADMISSION',
      'HOSPITAL',
      req.body?.actor_name || `${hosp.code} Trauma Attending`,
      `Zero-Delay Admission complete! Instant ER MRN ${mrn} issued via pre-registered e-PCR packet.`,
      { er_mrn: mrn }
    );

    // Check if remaining beds dropped to 0 for other incoming incidents
    evaluateReroutesForHospital(hosp.id);

    broadcastSnapshot('patient_admitted', { incident_id: inc.id, er_mrn: mrn });
    res.json({ er_mrn: mrn, incident: db.prepare('SELECT * FROM incidents WHERE id = ?').get(inc.id), snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 9. Case Closure & Fleet Release
app.post('/api/incidents/:id/close', requireRole('HOSPITAL'), (req, res) => {
  try {
    const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(req.params.id);
    if (!inc) return res.status(404).json({ error: 'Incident not found' });

    const { outcome, actor_name } = req.body || {};
    const closureOutcome = outcome || 'STABILIZED_IN_TRAUMA_ICU';
    const iso = new Date().toISOString();

    db.prepare(`
      UPDATE incidents
      SET status = 'CASE_CLOSURE', closed_at = ?, closure_outcome = ?, updated_at = ?
      WHERE id = ?
    `).run(iso, closureOutcome, iso, inc.id);

    if (inc.assigned_ambulance_id) {
      const amb = db.prepare('SELECT * FROM ambulances WHERE id = ?').get(inc.assigned_ambulance_id);
      if (amb) {
        db.prepare(`
          UPDATE ambulances
          SET status = 'AVAILABLE', current_incident_id = NULL, eta_minutes = NULL,
              lat = base_lat, lng = base_lng, updated_at = ?
          WHERE id = ?
        `).run(iso, amb.id);
      }
    }

    const withinGolden = new Date(iso) <= new Date(inc.golden_hour_deadline);
    logIncidentEvent(
      inc.id,
      inc.status,
      'CASE_CLOSURE',
      'HOSPITAL',
      actor_name || 'Trauma Registry Officer',
      `Case closed (${closureOutcome}). ${withinGolden ? 'Achieved within Golden Hour SLA!' : 'Completed post-Golden Hour.'} Ambulance unit released back to service.`
    );

    broadcastSnapshot('case_closed', { incident_id: inc.id, outcome: closureOutcome });
    res.json({ incident: db.prepare('SELECT * FROM incidents WHERE id = ?').get(inc.id), snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 10. Hospital Live Capacity, Readiness Audit & Diversion Update (Triggers Anti-Rejection Reroute!)
app.patch('/api/hospitals/:id/capacity', requireRole('HOSPITAL'), (req, res) => {
  try {
    const hosp = db.prepare('SELECT * FROM hospitals WHERE id = ?').get(req.params.id);
    if (!hosp) return res.status(404).json({ error: 'Hospital not found' });

    const b = req.body || {};
    const iso = new Date().toISOString();
    const updatedBy = b.updated_by || 'ER Duty Officer';

    const erAvail = b.er_bays_avail !== undefined ? Math.max(0, Math.min(hosp.er_bays_total, Number(b.er_bays_avail))) : hosp.er_bays_avail;
    const icuAvail = b.icu_beds_avail !== undefined ? Math.max(0, Math.min(hosp.icu_beds_total, Number(b.icu_beds_avail))) : hosp.icu_beds_avail;
    const ventAvail = b.ventilators_avail !== undefined ? Math.max(0, Number(b.ventilators_avail)) : hosp.ventilators_avail;
    const bloodONeg = b.blood_o_neg !== undefined ? Math.max(0, Number(b.blood_o_neg)) : hosp.blood_o_neg;
    const neuro = b.neuro_on_duty !== undefined ? (b.neuro_on_duty ? 1 : 0) : hosp.neuro_on_duty;
    const ct = b.ct_ready !== undefined ? (b.ct_ready ? 1 : 0) : hosp.ct_ready;
    const ot = b.ot_ready !== undefined ? (b.ot_ready ? 1 : 0) : hosp.ot_ready;
    const traumaSurg = b.trauma_surgeon_avail !== undefined ? (b.trauma_surgeon_avail ? 1 : 0) : hosp.trauma_surgeon_avail;
    const erPhys = b.er_physician_avail !== undefined ? (b.er_physician_avail ? 1 : 0) : hosp.er_physician_avail;
    const bloodBank = b.blood_bank_status || hosp.blood_bank_status || 'AVAILABLE';
    const oxygen = b.oxygen_avail !== undefined ? (b.oxygen_avail ? 1 : 0) : hosp.oxygen_avail;
    const hbInterval = b.heartbeat_interval_sec !== undefined ? Math.max(15, Number(b.heartbeat_interval_sec)) : (hosp.heartbeat_interval_sec || 60);
    const accepting = b.accepting_status || (erAvail === 0 ? 'DIVERTED' : hosp.accepting_status);

    const changes = [
      ['er_bays_avail', hosp.er_bays_avail, erAvail],
      ['icu_beds_avail', hosp.icu_beds_avail, icuAvail],
      ['ventilators_avail', hosp.ventilators_avail, ventAvail],
      ['blood_o_neg', hosp.blood_o_neg, bloodONeg],
      ['neuro_on_duty', hosp.neuro_on_duty, neuro],
      ['ct_ready', hosp.ct_ready, ct],
      ['ot_ready', hosp.ot_ready, ot],
      ['trauma_surgeon_avail', hosp.trauma_surgeon_avail, traumaSurg],
      ['er_physician_avail', hosp.er_physician_avail, erPhys],
      ['blood_bank_status', hosp.blood_bank_status, bloodBank],
      ['oxygen_avail', hosp.oxygen_avail, oxygen],
      ['accepting_status', hosp.accepting_status, accepting],
    ];
    for (const [field, prevVal, nextVal] of changes) {
      if (String(prevVal) !== String(nextVal)) {
        logHospitalReadinessChange(hosp.id, field, prevVal, nextVal, updatedBy);
      }
    }

    db.prepare(`
      UPDATE hospitals
      SET er_bays_avail = ?, icu_beds_avail = ?, ventilators_avail = ?,
          blood_o_neg = ?, neuro_on_duty = ?, ct_ready = ?, ot_ready = ?,
          trauma_surgeon_avail = ?, er_physician_avail = ?, blood_bank_status = ?,
          oxygen_avail = ?, heartbeat_interval_sec = ?, last_heartbeat_at = ?,
          accepting_status = ?, updated_at = ?
      WHERE id = ?
    `).run(
      erAvail, icuAvail, ventAvail, bloodONeg, neuro, ct, ot,
      traumaSurg, erPhys, bloodBank, oxygen, hbInterval, iso,
      accepting, iso, hosp.id
    );

    const reroutes = evaluateReroutesForHospital(hosp.id);
    broadcastSnapshot('hospital_capacity_updated', { hospital_id: hosp.id, reroutes });
    res.json({ hospital: db.prepare('SELECT * FROM hospitals WHERE id = ?').get(hosp.id), reroutes, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 10b. Confirm Hospital Readiness Heartbeat
app.post('/api/hospitals/:id/heartbeat', (req, res) => {
  try {
    const hosp = db.prepare('SELECT * FROM hospitals WHERE id = ?').get(req.params.id);
    if (!hosp) return res.status(404).json({ error: 'Hospital not found' });
    const iso = new Date().toISOString();
    const interval = req.body?.heartbeat_interval_sec ? Math.max(15, Number(req.body.heartbeat_interval_sec)) : hosp.heartbeat_interval_sec;
    db.prepare('UPDATE hospitals SET last_heartbeat_at = ?, heartbeat_interval_sec = ?, updated_at = ? WHERE id = ?').run(
      iso, interval, iso, hosp.id
    );
    logHospitalReadinessChange(hosp.id, 'heartbeat_confirmed', 'STALE/CHECK', 'VERIFIED', req.body?.updated_by || 'ER Duty Officer');
    broadcastSnapshot('hospital_heartbeat', { hospital_id: hosp.id });
    res.json({ confirmed_at: iso, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 10c. Hospital Request Info / Confirm Blood Group / Import QR Passport / Transfer / Scheme Prep
app.post('/api/incidents/:id/request-info', (req, res) => {
  try {
    const result = requestIncidentInfo(req.params.id, req.body?.question || 'Please confirm patient stability & bleeding control', req.body?.actor_name);
    broadcastSnapshot('info_requested', { incident_id: req.params.id });
    res.json({ ...result, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/incidents/:id/confirm-blood-group', (req, res) => {
  try {
    const { blood_group, actor_name } = req.body || {};
    if (!blood_group) return res.status(400).json({ error: 'blood_group is required' });
    const result = confirmBloodGroup(req.params.id, blood_group, actor_name);
    broadcastSnapshot('blood_group_confirmed', { incident_id: req.params.id, blood_group });
    res.json({ ...result, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/incidents/:id/import-passport', requireRole('HOSPITAL'), (req, res) => {
  try {
    const { passport, actor_name } = req.body || {};
    if (!passport) return res.status(400).json({ error: 'passport payload is required' });
    const result = importVerifiedTraumaPassport(req.params.id, passport, actor_name);
    broadcastSnapshot('passport_imported', { incident_id: req.params.id });
    res.json({ ...result, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(409).json({ error: err.message });
  }
});

app.post('/api/incidents/:id/transfer', (req, res) => {
  try {
    const transfer = createHospitalTransfer(req.params.id, req.body || {});
    broadcastSnapshot('hospital_transfer_created', { incident_id: req.params.id, transfer_id: transfer.id });
    res.status(201).json({ transfer, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/incidents/:id/scheme-prepare', (req, res) => {
  try {
    const prep = saveSchemePreparation(req.params.id, req.body || {});
    broadcastSnapshot('scheme_prepared', { incident_id: req.params.id, scheme_type: prep.scheme_type });
    res.status(201).json({ preparation: prep, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 10d. Multi-Victim Management & Resource Escalation
app.post('/api/incidents/:id/victims', (req, res) => {
  try {
    const victim = addIncidentVictim(req.params.id, req.body || {});
    broadcastSnapshot('victim_added', { incident_id: req.params.id, victim_id: victim.id });
    res.status(201).json({ victim, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/incidents/:id/victims/:victimId', (req, res) => {
  try {
    const victim = updateIncidentVictim(req.params.id, req.params.victimId, req.body || {});
    broadcastSnapshot('victim_updated', { incident_id: req.params.id, victim_id: victim.id });
    res.json({ victim, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/incidents/:id/escalate-resource', (req, res) => {
  try {
    const { category, actor_name, notes } = req.body || {};
    if (!category) return res.status(400).json({ error: 'category is required' });
    const escalation = escalateAdditionalResource(req.params.id, category, actor_name, notes);
    broadcastSnapshot('resource_escalated', { incident_id: req.params.id, category });
    res.status(201).json({ escalation, snapshot: getEcosystemSnapshot() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 11. Demo Reset & Instant Judge Scenarios
app.post('/api/demo/reset', (_req, res) => {
  seedInitialData(true);
  broadcastSnapshot('demo_reset');
  res.json({ status: 'reset', snapshot: getEcosystemSnapshot() });
});

app.post('/api/demo/scenario', (req, res) => {
  try {
    const { type } = req.body || {};
    const iso = new Date().toISOString();

    if (type === 'SIM_TWO_WHEELER') {
      const { incident } = createIncidentRecord({
        crash_type: 'TWO_WHEELER',
        vehicle_category: 'TWO_WHEELER',
        victims_count: 1,
        conscious_status: 'CONFUSED',
        bleeding_status: 'MODERATE',
        trapped_status: 'NOT_TRAPPED',
        airway_risk: false,
        location_lat: 9.9308,
        location_lng: 78.1264,
        location_label: 'Goripalayam Junction — Vaigai North Approach, Madurai (Demo)',
        landmark: 'Near Tallakulam Bus Stop',
        reported_by: 'Good Samaritan Aravind M.',
        reporter_phone: '+91-98421-22001',
        network_mode: 'ONLINE',
        notes: 'Demo two-wheeler skid injury; rider confused with suspected clavicle & scalp trauma.',
      });
      broadcastSnapshot('scenario_created', { type, incident_id: incident.id });
      return res.json({ incident, summary: `Two-wheeler crash (${incident.code}) created at Goripalayam`, snapshot: getEcosystemSnapshot() });
    }

    if (type === 'SIM_FOUR_WHEELER') {
      const { incident } = createIncidentRecord({
        crash_type: 'FOUR_WHEELER',
        vehicle_category: 'FOUR_WHEELER',
        victims_count: 2,
        conscious_status: 'UNCONSCIOUS',
        bleeding_status: 'SEVERE',
        trapped_status: 'SUSPECTED',
        airway_risk: true,
        location_lat: 9.9462,
        location_lng: 78.1482,
        location_label: 'Mattuthavani Ring Road Flyover, Madurai (Demo)',
        landmark: 'Eastbound Merging Ramp',
        reported_by: 'Highway Commuter Kavitha R.',
        reporter_phone: '+91-98421-22002',
        network_mode: 'ONLINE',
        notes: 'Demo high-speed sedan divider collision; airbag deployment, 2 casualties.',
      });
      broadcastSnapshot('scenario_created', { type, incident_id: incident.id });
      return res.json({ incident, summary: `Four-wheeler crash (${incident.code}) created at Mattuthavani`, snapshot: getEcosystemSnapshot() });
    }

    if (type === 'SIM_HEAVY_VEHICLE' || type === 'HIGHWAY_PILEUP') {
      const { incident } = createIncidentRecord({
        crash_type: 'HEAVY_VEHICLE',
        vehicle_category: 'HEAVY_VEHICLE',
        victims_count: 3,
        conscious_status: 'UNCONSCIOUS',
        bleeding_status: 'SEVERE',
        trapped_status: 'TRAPPED',
        airway_risk: true,
        location_lat: 9.8745,
        location_lng: 78.0592,
        location_label: 'Kappalur NH-44 Bypass Toll Approach, Madurai (Demo)',
        landmark: 'Lorry & multi-vehicle highway collision',
        reported_by: 'Toll Plaza Operator / Demo Sensor',
        reporter_phone: '+91-98421-22003',
        network_mode: 'ONLINE',
        notes: 'Demo heavy-vehicle crush collision; cabin entrapment, hydraulic extrication advised.',
      });
      broadcastSnapshot('scenario_created', { type, incident_id: incident.id });
      return res.json({ incident, summary: `Heavy-vehicle collision (${incident.code}) created on NH-44 Kappalur`, snapshot: getEcosystemSnapshot() });
    }

    if (type === 'SIM_PEDESTRIAN') {
      const { incident } = createIncidentRecord({
        crash_type: 'PEDESTRIAN',
        vehicle_category: 'PEDESTRIAN',
        victims_count: 1,
        conscious_status: 'CONFUSED',
        bleeding_status: 'SEVERE',
        trapped_status: 'NOT_TRAPPED',
        airway_risk: false,
        location_lat: 9.9154,
        location_lng: 78.1128,
        location_label: 'Periyar Bus Terminus Pedestrian Crossing, Madurai (Demo)',
        landmark: 'West Tower Gate Junction',
        reported_by: 'Shopkeeper Selvam K.',
        reporter_phone: '+91-98421-22004',
        network_mode: 'ONLINE',
        notes: 'Demo pedestrian hit-and-run trauma with open femur bleed.',
      });
      broadcastSnapshot('scenario_created', { type, incident_id: incident.id });
      return res.json({ incident, summary: `Pedestrian accident (${incident.code}) created at Periyar Crossing`, snapshot: getEcosystemSnapshot() });
    }

    if (type === 'SIM_CT_FAILURE') {
      const target =
        db.prepare("SELECT * FROM hospitals WHERE ct_ready = 1 ORDER BY CASE trauma_level WHEN 'LEVEL_1' THEN 1 WHEN 'LEVEL_2' THEN 2 ELSE 3 END LIMIT 1").get() ||
        db.prepare('SELECT * FROM hospitals LIMIT 1').get();
      if (!target) return res.status(400).json({ error: 'No hospitals available' });

      db.prepare('UPDATE hospitals SET ct_ready = 0, last_heartbeat_at = ?, updated_at = ? WHERE id = ?').run(iso, iso, target.id);
      logHospitalReadinessChange(target.id, 'ct_ready', 'READY', 'OFFLINE_FAULT', 'Demo Simulator (Hardware Fault)');
      const reroutes = evaluateReroutesForHospital(target.id);
      broadcastSnapshot('hospital_capacity_updated', { type, hospital_id: target.id, reroutes });
      return res.json({
        hospital: db.prepare('SELECT * FROM hospitals WHERE id = ?').get(target.id),
        reroutes,
        summary: `CT Scanner offline at ${target.code}; matcher penalized & ${reroutes.length} reroute(s) triggered`,
        snapshot: getEcosystemSnapshot(),
      });
    }

    if (type === 'SIM_ICU_EXHAUSTION') {
      const target =
        db.prepare("SELECT * FROM hospitals WHERE icu_beds_avail > 0 ORDER BY CASE trauma_level WHEN 'LEVEL_1' THEN 1 WHEN 'LEVEL_2' THEN 2 ELSE 3 END, icu_beds_avail DESC LIMIT 1").get() ||
        db.prepare('SELECT * FROM hospitals LIMIT 1').get();
      if (!target) return res.status(400).json({ error: 'No hospitals available' });

      db.prepare("UPDATE hospitals SET icu_beds_avail = 0, accepting_status = 'CRITICAL_LOAD', last_heartbeat_at = ?, updated_at = ? WHERE id = ?").run(
        iso,
        iso,
        target.id
      );
      logHospitalReadinessChange(target.id, 'icu_beds_avail', String(target.icu_beds_avail), '0 (EXHAUSTED)', 'Demo Simulator (Surge Load)');
      logHospitalReadinessChange(target.id, 'accepting_status', target.accepting_status, 'CRITICAL_LOAD', 'Demo Simulator (Surge Load)');
      const reroutes = evaluateReroutesForHospital(target.id);
      broadcastSnapshot('hospital_capacity_updated', { type, hospital_id: target.id, reroutes });
      return res.json({
        hospital: db.prepare('SELECT * FROM hospitals WHERE id = ?').get(target.id),
        reroutes,
        summary: `ICU exhausted (0 beds, CRITICAL LOAD) at ${target.code}; ${reroutes.length} reroute(s) evaluated`,
        snapshot: getEcosystemSnapshot(),
      });
    }

    if (type === 'SIM_AMBULANCE_BREAKDOWN') {
      const targetAmb =
        db.prepare("SELECT * FROM ambulances WHERE status IN ('EN_ROUTE', 'DISPATCHED', 'TRANSPORTING') LIMIT 1").get() ||
        db.prepare("SELECT * FROM ambulances WHERE status = 'AVAILABLE' LIMIT 1").get() ||
        db.prepare('SELECT * FROM ambulances LIMIT 1').get();
      if (!targetAmb) return res.status(400).json({ error: 'No ambulances available' });

      const activeIncId = targetAmb.current_incident_id;
      db.prepare("UPDATE ambulances SET status = 'OFFLINE', current_incident_id = NULL, eta_minutes = NULL, updated_at = ? WHERE id = ?").run(
        iso,
        targetAmb.id
      );

      let reassignedAmb = null;
      if (activeIncId) {
        const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(activeIncId);
        if (inc) {
          const alertText = `UNIT BREAKDOWN: ${targetAmb.call_sign} went OFFLINE; failover escalation active.`;
          db.prepare('UPDATE incidents SET assigned_ambulance_id = NULL, reroute_alert = ?, updated_at = ? WHERE id = ?').run(
            alertText,
            iso,
            inc.id
          );
          logIncidentEvent(
            inc.id,
            inc.status,
            inc.status,
            'AMBULANCE',
            targetAmb.call_sign,
            `UNIT BREAKDOWN ALERT: ${targetAmb.call_sign} went OFFLINE (mechanical failure). Auto-escalating replacement unit.`
          );
          const backupAmb = db
            .prepare("SELECT * FROM ambulances WHERE status = 'AVAILABLE' AND id != ? ORDER BY CASE unit_type WHEN 'TRAUMA_ICU' THEN 1 WHEN 'ALS' THEN 2 ELSE 3 END LIMIT 1")
            .get(targetAmb.id);
          if (backupAmb) {
            const distKm = haversineKm(backupAmb.lat, backupAmb.lng, inc.location_lat, inc.location_lng);
            const etaMin = estimateEtaMinutes(distKm, backupAmb.speed_kmph);
            db.prepare("UPDATE ambulances SET status = 'DISPATCHED', current_incident_id = ?, eta_minutes = ?, updated_at = ? WHERE id = ?").run(
              inc.id,
              etaMin,
              iso,
              backupAmb.id
            );
            const nextStatus = inc.status === 'TRIAGE' ? 'DISPATCH' : inc.status;
            db.prepare('UPDATE incidents SET assigned_ambulance_id = ?, status = ?, dispatched_at = COALESCE(dispatched_at, ?), updated_at = ? WHERE id = ?').run(
              backupAmb.id,
              nextStatus,
              iso,
              iso,
              inc.id
            );
            logIncidentEvent(
              inc.id,
              inc.status,
              nextStatus,
              'CONTROL_ROOM',
              'SETU 112 Failover Dispatch',
              `Backup unit ${backupAmb.call_sign} (${backupAmb.unit_type}, ETA ${etaMin}m) dispatched after ${targetAmb.call_sign} breakdown.`
            );
            reassignedAmb = db.prepare('SELECT * FROM ambulances WHERE id = ?').get(backupAmb.id);
          }
        }
      }

      broadcastSnapshot('ambulance_breakdown', { type, ambulance_id: targetAmb.id, reassigned_id: reassignedAmb?.id || null });
      return res.json({
        broken_ambulance: db.prepare('SELECT * FROM ambulances WHERE id = ?').get(targetAmb.id),
        reassigned_ambulance: reassignedAmb,
        summary: `${targetAmb.call_sign} marked OFFLINE (breakdown)${reassignedAmb ? `; backup ${reassignedAmb.call_sign} dispatched` : ''}`,
        snapshot: getEcosystemSnapshot(),
      });
    }

    if (type === 'SIM_2G_SMS_ARRIVAL') {
      const randSeq = Math.floor(10 + Math.random() * 89);
      const epochMin = Math.floor(Date.now() / 60000);
      const smsPacket = `S112|MDU${randSeq}|9.9082,78.0945|HV|2|C|${epochMin}`;
      const decoded = decodeSmsPacket(smsPacket);
      const { incident, deduplicated } = createIncidentRecord({
        client_packet_id: `sms-sim-${decoded.short_code}-${epochMin}`,
        crash_type: decoded.crash_type,
        vehicle_category: decoded.vehicle_category,
        victims_count: decoded.victims_count,
        conscious_status: decoded.conscious_status,
        bleeding_status: decoded.bleeding_status,
        trapped_status: decoded.trapped_status,
        airway_risk: decoded.airway_risk,
        location_lat: decoded.location_lat,
        location_lng: decoded.location_lng,
        location_verified: false,
        location_label: '2G Dead-Zone Corridor — Avaniyapuram Ring Rd, Madurai (Demo)',
        landmark: `Reconstructed via ${Buffer.byteLength(smsPacket, 'utf8')}B 2G SMS Burst`,
        reported_by: 'SIMULATED 2G SMS RELAY',
        network_mode: 'LOW_NET',
        sms_packet: smsPacket,
        notes: `Demo 2G dead-zone packet decoded (${Buffer.byteLength(smsPacket, 'utf8')} bytes): ${smsPacket}`,
      });
      if (!deduplicated) {
        logIncidentEvent(
          incident.id,
          'CRASH_REPORTED',
          incident.status,
          'SMS_GATEWAY',
          'Simulated 2G SMS Decoder',
          `Simulated 2G burst received (${Buffer.byteLength(smsPacket, 'utf8')} bytes): ${smsPacket}`
        );
      }
      broadcastSnapshot('sms_incident_reconstructed', { type, incident_id: incident.id, packet_bytes: Buffer.byteLength(smsPacket, 'utf8') });
      return res.json({
        incident,
        sms_packet: smsPacket,
        packet_bytes: Buffer.byteLength(smsPacket, 'utf8'),
        summary: `Decoded ${Buffer.byteLength(smsPacket, 'utf8')}B 2G SMS → Incident ${incident.code}`,
        snapshot: getEcosystemSnapshot(),
      });
    }

    if (type === 'SIM_HOSPITAL_ACCEPTANCE') {
      let inc = db
        .prepare(
          `SELECT i.* FROM incidents i
           LEFT JOIN hospital_pre_alerts pa ON pa.incident_id = i.id AND pa.status != 'REROUTED'
           WHERE i.status NOT IN ('CASE_CLOSURE', 'ADMISSION')
             AND (pa.status IS NULL OR pa.status != 'BAY_ASSIGNED')
           ORDER BY i.reported_at DESC LIMIT 1`
        )
        .get();
      if (!inc) {
        inc = db.prepare("SELECT * FROM incidents WHERE status != 'CASE_CLOSURE' ORDER BY reported_at DESC LIMIT 1").get();
      }
      if (!inc) return res.status(400).json({ error: 'No active incident to accept' });

      let targetHospId = inc.assigned_hospital_id;
      if (!targetHospId) {
        const rankings = rankHospitalsForIncident(inc);
        const best = rankings.find((h) => h.eligible) || rankings[0];
        if (!best) return res.status(400).json({ error: 'No hospital available' });
        matchHospitalAndPreAlert(inc.id, best.id, 'ORCHESTRATOR', 'Auto-Matched for Hospital Acceptance Sim');
        targetHospId = best.id;
        inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(inc.id);
      }

      const bay = 'Red Resus Bay 1 (Confirmed)';
      const bloodUnits = 2;
      db.prepare(`
        UPDATE hospital_pre_alerts
        SET status = 'BAY_ASSIGNED', assigned_bay = ?, trauma_team_ready = 1, blood_reserved_units = ?, ack_at = ?
        WHERE incident_id = ? AND hospital_id = ? AND status != 'REROUTED'
      `).run(bay, bloodUnits, iso, inc.id, targetHospId);
      db.prepare('UPDATE incidents SET pre_alert_ack_at = COALESCE(pre_alert_ack_at, ?), updated_at = ? WHERE id = ?').run(iso, iso, inc.id);

      const hosp = db.prepare('SELECT * FROM hospitals WHERE id = ?').get(targetHospId);
      logIncidentEvent(
        inc.id,
        inc.status,
        inc.status,
        'HOSPITAL',
        `${hosp.code} ER Desk (Demo Sim)`,
        `Hospital Acceptance Confirmed: ${hosp.name} locked ${bay}, mobilized Trauma Team & reserved ${bloodUnits}u O- Blood.`
      );
      broadcastSnapshot('pre_alert_acknowledged', { type, incident_id: inc.id, hospital_id: targetHospId });
      return res.json({
        incident: db.prepare('SELECT * FROM incidents WHERE id = ?').get(inc.id),
        hospital: hosp,
        summary: `${hosp.code} accepted ${inc.code} and locked ${bay}`,
        snapshot: getEcosystemSnapshot(),
      });
    }

    if (type === 'DIVERSION_REROUTE') {
      const { incident } = createIncidentRecord({
        crash_type: 'TWO_WHEELER',
        vehicle_category: 'TWO_WHEELER',
        victims_count: 1,
        conscious_status: 'UNCONSCIOUS',
        bleeding_status: 'SEVERE',
        trapped_status: 'NOT_TRAPPED',
        airway_risk: true,
        location_lat: 9.9325,
        location_lng: 78.1245,
        location_label: 'Sellur — Vaigai Causeway Junction, Madurai (Demo)',
        landmark: 'North Bank Curve',
        reported_by: 'Bystander Meena P.',
        network_mode: 'ONLINE',
      });
      const availAmb = db.prepare("SELECT * FROM ambulances WHERE status = 'AVAILABLE' LIMIT 1").get();
      if (availAmb) {
        dispatchAmbulanceToIncident(incident.id, availAmb.id);
        db.prepare("UPDATE ambulances SET status = 'TRANSPORTING', lat = 9.9310, lng = 78.1265 WHERE id = ?").run(availAmb.id);
      }
      matchHospitalAndPreAlert(incident.id, 'hosp-mdu-grh', 'ORCHESTRATOR', 'Initial Match');
      recordVitals(incident.id, {
        hr: 128,
        spo2: 88,
        bp_sys: 92,
        bp_dia: 58,
        gcs: 7,
        resp_rate: 26,
        interventions: ['C-Spine Collar', 'O2 Non-Rebreather 15L/m', 'IV Crystalloid'],
      });
      db.prepare("UPDATE hospitals SET accepting_status = 'DIVERTED', er_bays_avail = 0 WHERE id = 'hosp-mdu-grh'").run();
      const reroutes = evaluateReroutesForHospital('hosp-mdu-grh');
      broadcastSnapshot('scenario_diversion', { incident_id: incident.id, reroutes });
      return res.json({ incident: db.prepare('SELECT * FROM incidents WHERE id = ?').get(incident.id), reroutes, snapshot: getEcosystemSnapshot() });
    }

    return res.status(400).json({ error: 'Unknown scenario type' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Real-time Ambulance GPS Movement Tick (every 2.5s)
setInterval(() => {
  try {
    const activeAmbs = db
      .prepare("SELECT * FROM ambulances WHERE status IN ('DISPATCHED', 'EN_ROUTE', 'TRANSPORTING') AND current_incident_id IS NOT NULL")
      .all();

    let moved = false;
    const iso = new Date().toISOString();

    for (const amb of activeAmbs) {
      const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(amb.current_incident_id);
      if (!inc) continue;

      let targetLat = inc.location_lat;
      let targetLng = inc.location_lng;

      if (amb.status === 'TRANSPORTING' && inc.assigned_hospital_id) {
        const hosp = db.prepare('SELECT * FROM hospitals WHERE id = ?').get(inc.assigned_hospital_id);
        if (hosp) {
          targetLat = hosp.lat;
          targetLng = hosp.lng;
        }
      }

      const distKm = haversineKm(amb.lat, amb.lng, targetLat, targetLng);
      if (distKm > 0.12) {
        // Move ~14% closer per 2.5s tick so map motion is clearly visible in live demo
        const stepFactor = Math.min(0.22, Math.max(0.08, 0.14 / Math.max(0.35, distKm)));
        const nextLat = amb.lat + (targetLat - amb.lat) * stepFactor;
        const nextLng = amb.lng + (targetLng - amb.lng) * stepFactor;
        const newDist = haversineKm(nextLat, nextLng, targetLat, targetLng);
        const newEta = estimateEtaMinutes(newDist, amb.speed_kmph);

        db.prepare(`
          UPDATE ambulances SET lat = ?, lng = ?, eta_minutes = ?, updated_at = ? WHERE id = ?
        `).run(nextLat, nextLng, newEta, iso, amb.id);
        moved = true;
      }
    }

    if (moved) {
      broadcastSnapshot('telemetry_tick');
    }
  } catch (err) {
    console.error('Telemetry tick skipped:', err.message);
  }
}, 2500);

// Serve built frontend in production if frontend/dist/ exists
const distDir = path.resolve(import.meta.dirname, '../frontend/dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`SETU 112 Orchestration Server running at http://127.0.0.1:${PORT}`);
});
