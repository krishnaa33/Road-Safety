import { db } from './db.js';
import crypto from 'node:crypto';

export const LIFECYCLE_STAGES = [
  'CRASH_REPORTED',
  'TRIAGE',
  'DISPATCH',
  'AMBULANCE_EN_ROUTE',
  'HOSPITAL_MATCHING',
  'ER_PRE_ALERT',
  'PATIENT_ARRIVAL',
  'ADMISSION',
  'CASE_CLOSURE',
];

export const STAGE_LABELS = {
  CRASH_REPORTED: 'Crash Reported',
  TRIAGE: 'Triage',
  DISPATCH: 'Dispatch',
  AMBULANCE_EN_ROUTE: 'Ambulance En Route',
  HOSPITAL_MATCHING: 'Hospital Matching',
  ER_PRE_ALERT: 'ER Pre-Alert',
  PATIENT_ARRIVAL: 'Patient Arrival',
  ADMISSION: 'Admission',
  CASE_CLOSURE: 'Case Closure',
};

export function sanitizeText(val, maxLen = 280) {
  return String(val ?? '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function assertValidTransition(fromStatus, toStatus) {
  if (!fromStatus || fromStatus === toStatus) return;
  if (fromStatus === 'CASE_CLOSURE') {
    throw new Error(`Incident is closed (${fromStatus}) and cannot transition to ${toStatus}`);
  }
  const fromIdx = LIFECYCLE_STAGES.indexOf(fromStatus);
  const toIdx = LIFECYCLE_STAGES.indexOf(toStatus);
  if (fromIdx === -1 || toIdx === -1) {
    throw new Error(`Invalid incident lifecycle status: ${fromStatus} -> ${toStatus}`);
  }
  // Allow DISPATCH -> TRIAGE only when ambulance rejects dispatch
  if (toIdx < fromIdx && !(fromStatus === 'DISPATCH' && toStatus === 'TRIAGE')) {
    throw new Error(`Invalid backward status transition: ${fromStatus} -> ${toStatus}`);
  }
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimateEtaMinutes(distanceKm, speedKmph = 52) {
  // Urban emergency corridor factor (1.28x road winding vs crow-flies)
  const roadKm = distanceKm * 1.28;
  return Math.max(0.6, Number(((roadKm / speedKmph) * 60).toFixed(1)));
}

export function computeTriage(input, latestVitals = null) {
  let score = 28;
  const reasons = [];

  const crashWeights = {
    HIGHWAY_ROLLOVER: 22,
    MULTI_VEHICLE_PILEUP: 24,
    TWO_WHEELER_HEAD_IMPACT: 20,
    TWO_WHEELER: 20,
    FOUR_WHEELER: 18,
    AUTO_RICKSHAW: 19,
    HEAVY_VEHICLE: 24,
    PEDESTRIAN: 21,
    PEDESTRIAN_STRIKE: 18,
    REAR_END_COLLISION: 12,
    UNKNOWN_CRASH: 16,
  };
  score += crashWeights[input.vehicle_category || input.crash_type] ?? crashWeights[input.crash_type] ?? 15;

  if (input.conscious_status === 'UNCONSCIOUS') {
    score += 24;
    reasons.push('Unconscious / Altered Sensorium');
  } else if (input.conscious_status === 'UNCERTAIN') {
    score += 14;
    reasons.push('Consciousness Unverified');
  }

  if (input.bleeding_status === 'SEVERE') {
    score += 18;
    reasons.push('Severe Hemorrhage Risk');
  } else if (input.bleeding_status === 'MODERATE') {
    score += 9;
    reasons.push('Active Bleeding');
  }

  if (input.trapped_status === 'TRAPPED') {
    score += 14;
    reasons.push('Victim Trapped — Extrication Required');
  }

  if (input.airway_risk) {
    score += 10;
    reasons.push('Airway Compromise Suspected');
  }

  const victims = Number(input.victims_count || 1);
  if (victims >= 3) {
    score += 10;
    reasons.push(`Multiple Casualties (${victims})`);
  } else if (victims === 2) {
    score += 5;
    reasons.push('2 Casualties');
  }

  if (latestVitals) {
    if (latestVitals.shock_index >= 1.2) {
      score += 15;
      reasons.push(`Critical Shock Index (${latestVitals.shock_index})`);
    } else if (latestVitals.shock_index >= 1.0) {
      score += 8;
      reasons.push(`Elevated Shock Index (${latestVitals.shock_index})`);
    }
    if (latestVitals.gcs <= 8) {
      score += 15;
      reasons.push(`Severe TBI GCS ${latestVitals.gcs}`);
    }
    if (latestVitals.spo2 < 90) {
      score += 12;
      reasons.push(`Hypoxia SpO2 ${latestVitals.spo2}%`);
    }
  }

  score = Math.min(100, Math.max(15, score));

  let severity = 'MODERATE';
  let priority_tier = 'STANDARD';
  if (score >= 78) {
    severity = 'CRITICAL';
    priority_tier = 'PLATINUM_CRITICAL';
  } else if (score >= 52) {
    severity = 'HIGH';
    priority_tier = 'GOLD_URGENT';
  }

  return { triage_score: score, severity, priority_tier, reasons };
}

export function encodeSmsPacket(incident) {
  const sev = incident.severity === 'CRITICAL' ? 'CRIT' : incident.severity === 'HIGH' ? 'HIGH' : 'MOD';
  const con = incident.conscious_status === 'UNCONSCIOUS' ? 'UNC' : incident.conscious_status === 'UNCERTAIN' ? 'UNK' : 'CON';
  const bld = incident.bleeding_status === 'SEVERE' ? 'SB' : incident.bleeding_status === 'MODERATE' ? 'MB' : 'NB';
  const trp = incident.trapped_status === 'TRAPPED' ? 'TRP' : 'CLR';
  return `GH1|${Number(incident.location_lat).toFixed(4)}|${Number(incident.location_lng).toFixed(4)}|${sev}|V${incident.victims_count || 1}|${con}|${bld}|${trp}|${incident.triage_score}`;
}

export function encodeS112Sms(incident, shortId = null) {
  const vehMap = {
    TWO_WHEELER: '2W',
    TWO_WHEELER_HEAD_IMPACT: '2W',
    FOUR_WHEELER: '4W',
    HIGHWAY_ROLLOVER: '4W',
    MULTI_VEHICLE_PILEUP: '4W',
    AUTO_RICKSHAW: 'AR',
    HEAVY_VEHICLE: 'HV',
    PEDESTRIAN: 'PD',
    PEDESTRIAN_STRIKE: 'PD',
  };
  const sevMap = { CRITICAL: 'C', HIGH: 'H', MODERATE: 'M' };
  const idPart = shortId || (incident.code ? incident.code.replace(/[^A-Z0-9]/g, '').slice(-5) : 'INC01');
  const lat = Number(incident.location_lat).toFixed(4);
  const lng = Number(incident.location_lng).toFixed(4);
  const veh = vehMap[incident.vehicle_category || incident.crash_type] || '4W';
  const vic = Number(incident.victims_count || 1);
  const sev = sevMap[incident.severity] || 'H';
  const epochMin = Math.floor(Date.now() / 60000);
  return `S112|${idPart}|${lat},${lng}|${veh}|${vic}|${sev}|${epochMin}`;
}

export function decodeSmsPacket(rawPacket) {
  const raw = String(rawPacket || '').trim();
  const parts = raw.split('|');

  if (parts[0] === 'S112') {
    if (parts.length < 6) {
      throw new Error('Invalid S112 format. Expected: S112|<ID>|<LAT>,<LNG>|<2W|4W|AR|HV|PD>|<VICTIMS>|<C|H|M>[|<EPOCH_MIN>]');
    }
    const packetRef = parts[1]?.trim();
    if (!packetRef) throw new Error('Missing incident reference ID in S112 packet');

    const coordParts = (parts[2] || '').split(',');
    if (coordParts.length !== 2) throw new Error('Invalid coordinates in S112 packet (expected lat,lng)');
    const lat = parseFloat(coordParts[0]);
    const lng = parseFloat(coordParts[1]);
    if (Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      throw new Error('Coordinates out of valid geographic range (-90..90, -180..180)');
    }

    const vehMap = {
      '2W': 'TWO_WHEELER',
      '4W': 'FOUR_WHEELER',
      AR: 'AUTO_RICKSHAW',
      HV: 'HEAVY_VEHICLE',
      PD: 'PEDESTRIAN',
    };
    const vehicleCategory = vehMap[(parts[3] || '').toUpperCase()];
    if (!vehicleCategory) throw new Error(`Invalid vehicle code "${parts[3]}". Allowed: 2W, 4W, AR, HV, PD`);

    const victims = parseInt(parts[4], 10);
    if (!Number.isFinite(victims) || victims < 1 || victims > 99) {
      throw new Error('Invalid victim count in S112 packet (expected 1-99)');
    }

    const sevCode = (parts[5] || '').toUpperCase();
    const sevMap = { C: 'CRITICAL', H: 'HIGH', M: 'MODERATE' };
    if (!sevMap[sevCode]) throw new Error(`Invalid severity code "${parts[5]}". Allowed: C, H, M`);

    let queuedAt = null;
    if (parts[6]) {
      const epochMin = parseInt(parts[6], 10);
      if (Number.isFinite(epochMin) && epochMin > 100000) {
        queuedAt = new Date(epochMin * 60000).toISOString();
      }
    }

    return {
      format: 'S112',
      packet_ref: packetRef,
      client_packet_id: `s112-${packetRef}-${lat.toFixed(4)}-${lng.toFixed(4)}-${sevCode}`,
      location_lat: lat,
      location_lng: lng,
      vehicle_category: vehicleCategory,
      crash_type: vehicleCategory,
      victims_count: victims,
      severity_hint: sevMap[sevCode],
      conscious_status: sevCode === 'C' ? 'UNCONSCIOUS' : 'UNCERTAIN',
      bleeding_status: sevCode === 'C' ? 'SEVERE' : 'MODERATE',
      trapped_status: vehicleCategory === 'HEAVY_VEHICLE' ? 'TRAPPED' : 'NOT_TRAPPED',
      offline_queued_at: queuedAt,
    };
  }

  if (parts.length < 8 || parts[0] !== 'GH1') {
    throw new Error('Invalid compressed SMS packet format (expected S112|... or GH1|...)');
  }
  const lat = parseFloat(parts[1]);
  const lng = parseFloat(parts[2]);
  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    throw new Error('Invalid coordinates in GH1 SMS packet');
  }
  const sevMap = { CRIT: 'CRITICAL', HIGH: 'HIGH', MOD: 'MODERATE' };
  const conMap = { UNC: 'UNCONSCIOUS', UNK: 'UNCERTAIN', CON: 'CONSCIOUS' };
  const bldMap = { SB: 'SEVERE', MB: 'MODERATE', NB: 'NONE' };
  const victims = parseInt((parts[4] || 'V1').replace('V', ''), 10) || 1;

  return {
    format: 'GH1',
    location_lat: lat,
    location_lng: lng,
    severity_hint: sevMap[parts[3]] || 'HIGH',
    victims_count: victims,
    conscious_status: conMap[parts[5]] || 'UNCERTAIN',
    bleeding_status: bldMap[parts[6]] || 'MODERATE',
    trapped_status: parts[7] === 'TRP' ? 'TRAPPED' : 'NOT_TRAPPED',
  };
}

export function rankAmbulancesForIncident(incident) {
  const ambulances = db.prepare('SELECT * FROM ambulances').all();
  const isCritical = incident.severity === 'CRITICAL' || incident.trapped_status === 'TRAPPED';

  return ambulances
    .map((amb) => {
      const distKm = Number(haversineKm(amb.lat, amb.lng, incident.location_lat, incident.location_lng).toFixed(2));
      const etaMin = estimateEtaMinutes(distKm, amb.speed_kmph);
      const isAvailable = amb.status === 'AVAILABLE';

      let score = 0;
      const reasons = [];

      if (!isAvailable) {
        return {
          ...amb,
          equipment: JSON.parse(amb.equipment_json),
          distance_km: distKm,
          eta_minutes: etaMin,
          eligible: false,
          match_score: 0,
          rejection_reason: `Currently ${amb.status}`,
          reasons: [`Busy on ${amb.current_incident_id || 'active mission'}`],
        };
      }

      // Distance score (max 55)
      score += Math.max(5, Math.round(55 - distKm * 7));
      reasons.push(`${distKm} km away (~${etaMin} min)`);

      // Capability score (max 45)
      if (amb.unit_type === 'TRAUMA_ICU') {
        score += isCritical ? 45 : 32;
        reasons.push('Trauma ICU + Ventilator + Extrication');
      } else if (amb.unit_type === 'ALS') {
        score += isCritical ? 34 : 38;
        reasons.push('ALS Paramedic + Defibrillator');
      } else {
        score += isCritical ? 14 : 30;
        reasons.push('BLS Rapid Stabilization');
      }

      return {
        ...amb,
        equipment: JSON.parse(amb.equipment_json),
        distance_km: distKm,
        eta_minutes: etaMin,
        eligible: true,
        match_score: Math.min(100, score),
        rejection_reason: null,
        reasons,
      };
    })
    .sort((a, b) => {
      if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
      return b.match_score - a.match_score;
    });
}

export function rankHospitalsForIncident(incident, originLat = null, originLng = null) {
  const hospitals = db.prepare('SELECT * FROM hospitals').all();
  const activeLoads = db
    .prepare("SELECT assigned_hospital_id, COUNT(*) as c FROM incidents WHERE status != 'CASE_CLOSURE' AND assigned_hospital_id IS NOT NULL GROUP BY assigned_hospital_id")
    .all();
  const loadMap = Object.fromEntries(activeLoads.map((r) => [r.assigned_hospital_id, r.c]));

  const refLat = originLat ?? incident.location_lat;
  const refLng = originLng ?? incident.location_lng;
  const emtTriage = incident.emt_triage_json ? JSON.parse(incident.emt_triage_json) : null;
  const isCritical = incident.severity === 'CRITICAL' || incident.triage_score >= 75;
  const needsNeuro =
    incident.conscious_status === 'UNCONSCIOUS' ||
    emtTriage?.avpu === 'P' ||
    emtTriage?.avpu === 'U' ||
    (emtTriage?.suspected_injuries || []).includes('Head / TBI');
  const needsBloodOrOt =
    incident.bleeding_status === 'SEVERE' ||
    emtTriage?.bleeding === 'SEVERE' ||
    emtTriage?.bleeding === 'UNCONTROLLED';

  return hospitals
    .map((h) => {
      const distKm = Number(haversineKm(refLat, refLng, h.lat, h.lng).toFixed(2));
      const etaMin = estimateEtaMinutes(distKm, 50);
      const activeWorkload = loadMap[h.id] || 0;
      const reasons = [];
      const rejectionReasons = [];

      // Minimum Clinical Requirements Filter (never overridden by financial schemes like PM-RAHAT)
      if (h.accepting_status === 'DIVERTED') {
        rejectionReasons.push('Operational Status: DIVERTED');
      }
      if (h.er_bays_avail <= 0) {
        rejectionReasons.push('0 ER Trauma Bays Available');
      }
      if (isCritical && h.icu_beds_avail <= 0) {
        rejectionReasons.push('0 ICU Beds for Critical Trauma');
      }
      if (needsNeuro && !h.ct_ready) {
        rejectionReasons.push('CT Scanner Offline (Required for Neuro/Unresponsive)');
      }
      if (needsNeuro && !h.neuro_on_duty) {
        rejectionReasons.push('No Neurosurgeon On-Duty');
      }
      if (h.er_physician_avail === 0) {
        rejectionReasons.push('No Emergency Physician On-Duty');
      }
      if (h.oxygen_avail === 0) {
        rejectionReasons.push('Oxygen Supply Unavailable');
      }
      if (needsBloodOrOt && (!h.ot_ready || h.blood_o_neg <= 0 || h.blood_bank_status === 'DEPLETED')) {
        rejectionReasons.push('Missing Emergency OT or O- Blood Reserve for Hemorrhage');
      }
      if (isCritical && h.trauma_surgeon_avail === 0) {
        rejectionReasons.push('No Trauma Surgeon On-Duty for Critical Case');
      }

      const lastHbMs = h.last_heartbeat_at ? new Date(h.last_heartbeat_at).getTime() : 0;
      const hbIntervalSec = h.heartbeat_interval_sec || 60;
      const isStale = !lastHbMs || Date.now() - lastHbMs > hbIntervalSec * 1000;
      const readinessConfidence = isStale ? 'STALE_UNVERIFIED' : 'VERIFIED_HIGH';

      const eligible = rejectionReasons.length === 0;
      if (!eligible) {
        return {
          ...h,
          active_workload: activeWorkload,
          pm_rahat_covered: Boolean(h.pm_rahat_covered ?? 1),
          readiness_confidence: readinessConfidence,
          readiness_stale: isStale,
          distance_km: distKm,
          eta_minutes: etaMin,
          eligible: false,
          match_score: 0,
          score_breakdown: null,
          rejection_reason: rejectionReasons[0],
          rejection_reasons: rejectionReasons,
          reasons: rejectionReasons,
        };
      }

      // Deterministic Transparent Scoring Breakdown (100-pt clinical + logistics scale; PM-RAHAT excluded from score)
      let traumaPts = 0;
      if (h.trauma_level === 'LEVEL_1') {
        traumaPts = isCritical ? 30 : 22;
        reasons.push('Level-1 Apex Trauma (+' + traumaPts + ')');
      } else if (h.trauma_level === 'LEVEL_2') {
        traumaPts = isCritical ? 20 : 26;
        reasons.push('Level-2 Trauma Center (+' + traumaPts + ')');
      } else {
        traumaPts = isCritical ? 8 : 20;
        reasons.push('Level-3 Stabilization (+' + traumaPts + ')');
      }

      let facilityPts = 0;
      if (h.neuro_on_duty) facilityPts += 10;
      if (h.ortho_on_duty) facilityPts += 4;
      if (h.ct_ready) facilityPts += 6;
      if (h.ot_ready) facilityPts += 6;
      if (h.blood_o_neg >= 3) facilityPts += 4;
      reasons.push(`Facilities: CT/OT/Surg/Blood (+${facilityPts})`);

      const capacityPts = Math.min(10, h.er_bays_avail * 2) + Math.min(8, h.icu_beds_avail * 2);
      reasons.push(`Capacity: ${h.er_bays_avail} ER / ${h.icu_beds_avail} ICU (+${capacityPts})`);

      const etaPts = Math.max(2, Math.round(24 - etaMin * 1.8));
      reasons.push(`Road ETA: ${etaMin} min / ${distKm} km (+${etaPts})`);

      const workloadPenalty = Math.min(12, activeWorkload * 4);
      if (workloadPenalty > 0) {
        reasons.push(`Current ER Workload: ${activeWorkload} active (-${workloadPenalty})`);
      }

      const stalePenalty = isStale ? 6 : 0;
      if (stalePenalty > 0) {
        reasons.push('Readiness Heartbeat Stale (-6)');
      }

      const totalScore = Math.min(100, Math.max(1, traumaPts + facilityPts + capacityPts + etaPts - workloadPenalty - stalePenalty));

      return {
        ...h,
        active_workload: activeWorkload,
        pm_rahat_covered: Boolean(h.pm_rahat_covered ?? 1),
        readiness_confidence: readinessConfidence,
        readiness_stale: isStale,
        distance_km: distKm,
        eta_minutes: etaMin,
        eligible: true,
        match_score: totalScore,
        score_breakdown: {
          trauma_level: traumaPts,
          clinical_facilities: facilityPts,
          capacity_headroom: capacityPts,
          eta_proximity: etaPts,
          workload_penalty: -workloadPenalty,
          stale_penalty: -stalePenalty,
        },
        rejection_reason: null,
        rejection_reasons: [],
        reasons,
      };
    })
    .sort((a, b) => {
      if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
      if (!a.eligible && !b.eligible) return a.eta_minutes - b.eta_minutes;
      return b.match_score - a.match_score;
    });
}

export function logIncidentEvent(incidentId, fromStatus, toStatus, actorRole, actorName, message, payload = null) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO incident_events (incident_id, from_status, to_status, actor_role, actor_name, message, payload_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    incidentId,
    fromStatus,
    toStatus,
    actorRole,
    actorName,
    message,
    payload ? JSON.stringify(payload) : null,
    now
  );
  return now;
}

export function createIncidentRecord(input) {
  const now = new Date();
  const iso = now.toISOString();

  // Deduplicate store-and-forward offline packets by client_packet_id
  if (input.client_packet_id) {
    const existing = db
      .prepare('SELECT * FROM incidents WHERE client_packet_id = ?')
      .get(input.client_packet_id);
    if (existing) {
      return { incident: existing, deduplicated: true };
    }
  }

  const triage = computeTriage(input);
  const countRow = db.prepare('SELECT COUNT(*) as c FROM incidents').get();
  const seq = String(42 + countRow.c).padStart(3, '0');
  const id = `inc-${crypto.randomUUID().slice(0, 8)}`;
  const code = `GH-2026-${seq}`;

  const reportedAt = input.offline_queued_at ? new Date(input.offline_queued_at) : now;
  const goldenDeadline = new Date(reportedAt.getTime() + 60 * 60 * 1000);
  const platinumDeadline = new Date(reportedAt.getTime() + 10 * 60 * 1000);

  const smsPacket =
    input.sms_packet ||
    encodeSmsPacket({
      ...input,
      severity: triage.severity,
      triage_score: triage.triage_score,
    });

  const reporterRef =
    input.reporter_ref || `GS-${now.getFullYear()}-${String(Math.floor(1000 + Math.random() * 8999))}`;
  const locVerified = input.location_verified === false || input.location_verified === 0 ? 0 : 1;
  const lat = Number.isFinite(Number(input.location_lat)) ? Number(input.location_lat) : 9.9252;
  const lng = Number.isFinite(Number(input.location_lng)) ? Number(input.location_lng) : 78.1198;

  // Immediately run CRASH_REPORTED -> TRIAGE as part of central orchestration
  db.prepare(`
    INSERT INTO incidents (
      id, code, client_packet_id, status, severity, priority_tier, triage_score,
      crash_type, vehicle_category, victims_count, conscious_status, bleeding_status, trapped_status, airway_risk,
      location_lat, location_lng, location_label, location_verified, landmark,
      reported_by, reporter_ref, reporter_phone, network_mode, sms_packet, offline_queued_at,
      reported_at, triaged_at, golden_hour_deadline, platinum_hour_deadline,
      notes, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    code,
    input.client_packet_id || `pkt-${crypto.randomUUID().slice(0, 8)}`,
    'TRIAGE',
    triage.severity,
    triage.priority_tier,
    triage.triage_score,
    input.crash_type || input.vehicle_category || 'UNKNOWN_CRASH',
    input.vehicle_category || null,
    Number(input.victims_count || 1),
    input.conscious_status || 'UNCERTAIN',
    input.bleeding_status || 'MODERATE',
    input.trapped_status || 'NOT_TRAPPED',
    input.airway_risk ? 1 : 0,
    lat,
    lng,
    sanitizeText(input.location_label || 'Highway Corridor Incident', 200),
    locVerified,
    sanitizeText(input.landmark || '', 180),
    sanitizeText(input.reported_by || 'Good Samaritan (Anonymous)', 100),
    reporterRef,
    sanitizeText(input.reporter_phone || '', 30),
    input.network_mode || 'ONLINE',
    smsPacket,
    input.offline_queued_at || null,
    reportedAt.toISOString(),
    iso,
    goldenDeadline.toISOString(),
    platinumDeadline.toISOString(),
    sanitizeText(input.notes || '', 500),
    iso
  );

  const networkNote =
    input.network_mode === 'OFFLINE_SMS'
      ? ' [Synced from Zero-Network SMS/Mesh Outbox]'
      : input.network_mode === 'LOW_NET'
        ? ' [Compressed 2G Packet]'
        : '';

  logIncidentEvent(
    id,
    null,
    'CRASH_REPORTED',
    'CITIZEN',
    input.reported_by || 'Good Samaritan',
    `Crash reported at ${input.location_label || 'Highway Corridor'}${networkNote}`,
    { network_mode: input.network_mode || 'ONLINE', sms_packet: smsPacket }
  );

  logIncidentEvent(
    id,
    'CRASH_REPORTED',
    'TRIAGE',
    'ORCHESTRATOR',
    'PRANA Triage Engine',
    `Auto-triaged as ${triage.priority_tier.replace('_', ' ')} (Score ${triage.triage_score}/100). ${triage.reasons.join(' · ')}`,
    triage
  );

  // Create pre-admission packet right at triage so administrative delay is zero
  db.prepare(`
    INSERT INTO admission_packets (
      id, incident_id, patient_temp_id, probable_age, probable_gender,
      blood_group_suspected, injuries_json, interventions_json,
      medicolegal_flag, pre_registered, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)
  `).run(
    `adm-${crypto.randomUUID().slice(0, 8)}`,
    id,
    `TEMP-ER-${seq}A`,
    'Adult (est.)',
    'Pending ID',
    input.bleeding_status === 'SEVERE' ? 'O- Emergency Reserve Recommended' : 'Pending Crossmatch',
    JSON.stringify(triage.reasons.length ? triage.reasons : ['Road Traffic Polytrauma']),
    JSON.stringify(['Bystander First-Aid Protocol Issued']),
    iso
  );

  // Seed independent multi-victim records
  const totalVictims = Math.min(12, Math.max(1, Number(input.victims_count || 1)));
  const insVictim = db.prepare(`
    INSERT INTO incident_victims (
      id, incident_id, victim_label, age_estimate, gender_estimate,
      avpu, bleeding, triage_priority, admission_status, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (let idx = 1; idx <= totalVictims; idx++) {
    const isPrimary = idx === 1;
    const prio = isPrimary && triage.severity === 'CRITICAL' ? 'RED_IMMEDIATE' : 'YELLOW_URGENT';
    insVictim.run(
      `vic-${crypto.randomUUID().slice(0, 8)}`,
      id,
      `Victim #${idx}`,
      'Adult (est.)',
      'Pending ID',
      isPrimary && input.conscious_status === 'UNCONSCIOUS' ? 'U' : 'V',
      isPrimary ? (input.bleeding_status || 'MODERATE') : 'MINOR',
      prio,
      'AT_SCENE',
      isPrimary ? 'Primary reported casualty' : 'Secondary casualty at scene',
      iso,
      iso
    );
  }

  const created = db.prepare('SELECT * FROM incidents WHERE id = ?').get(id);
  return { incident: created, deduplicated: false };
}

export function dispatchAmbulanceToIncident(
  incidentId,
  ambulanceId,
  actorRole = 'CONTROL_ROOM',
  actorName = 'Central Dispatch Officer',
  overrideReason = null,
  supportAmbulanceId = null
) {
  const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId);
  if (!inc) throw new Error('Incident not found');
  assertValidTransition(inc.status, 'DISPATCH');

  const amb = db.prepare('SELECT * FROM ambulances WHERE id = ?').get(ambulanceId);
  if (!amb) throw new Error('Ambulance not found');
  if (amb.status !== 'AVAILABLE') throw new Error(`Ambulance ${amb.call_sign} is not available (${amb.status})`);

  const distKm = haversineKm(amb.lat, amb.lng, inc.location_lat, inc.location_lng);
  const etaMin = estimateEtaMinutes(distKm, amb.speed_kmph);
  const iso = new Date().toISOString();

  db.prepare(`
    UPDATE ambulances
    SET status = 'DISPATCHED', current_incident_id = ?, eta_minutes = ?, updated_at = ?
    WHERE id = ?
  `).run(incidentId, etaMin, iso, ambulanceId);

  if (supportAmbulanceId && supportAmbulanceId !== ambulanceId) {
    const sup = db.prepare('SELECT * FROM ambulances WHERE id = ?').get(supportAmbulanceId);
    if (sup && sup.status === 'AVAILABLE') {
      const supEta = estimateEtaMinutes(haversineKm(sup.lat, sup.lng, inc.location_lat, inc.location_lng), sup.speed_kmph);
      db.prepare(`
        UPDATE ambulances SET status = 'DISPATCHED', current_incident_id = ?, eta_minutes = ?, updated_at = ? WHERE id = ?
      `).run(incidentId, supEta, iso, supportAmbulanceId);
    }
  }

  db.prepare(`
    UPDATE incidents
    SET status = 'DISPATCH',
        assigned_ambulance_id = ?,
        support_ambulance_id = COALESCE(?, support_ambulance_id),
        acknowledged_at = COALESCE(acknowledged_at, ?),
        dispatched_at = COALESCE(dispatched_at, ?),
        updated_at = ?
    WHERE id = ?
  `).run(ambulanceId, supportAmbulanceId || null, iso, iso, iso, incidentId);

  logIncidentEvent(
    incidentId,
    inc.status,
    'DISPATCH',
    actorRole,
    actorName,
    `Dispatched ${amb.call_sign} (${amb.unit_type}) — ${distKm.toFixed(1)} km away, ETA ${etaMin} min.${overrideReason ? ` [Human Override: ${overrideReason}]` : ''}`,
    { ambulance_id: ambulanceId, call_sign: amb.call_sign, eta_minutes: etaMin, override_reason: overrideReason }
  );

  return db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId);
}

export function matchHospitalAndPreAlert(incidentId, hospitalId, actorRole = 'CONTROL_ROOM', actorName = 'Hospital Matching Engine', isReroute = false) {
  const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId);
  if (!inc) throw new Error('Incident not found');
  if (inc.status === 'CASE_CLOSURE') {
    throw new Error('Cannot match hospital on a closed incident');
  }
  const hosp = db.prepare('SELECT * FROM hospitals WHERE id = ?').get(hospitalId);
  if (!hosp) throw new Error('Hospital not found');

  if (hosp.accepting_status === 'DIVERTED' || hosp.er_bays_avail <= 0) {
    throw new Error(`Anti-Rejection Gate Blocked: ${hosp.name} has ${hosp.er_bays_avail} ER bays (${hosp.accepting_status})`);
  }

  const amb = inc.assigned_ambulance_id
    ? db.prepare('SELECT * FROM ambulances WHERE id = ?').get(inc.assigned_ambulance_id)
    : null;
  const originLat = amb ? amb.lat : inc.location_lat;
  const originLng = amb ? amb.lng : inc.location_lng;
  const distKm = haversineKm(originLat, originLng, hosp.lat, hosp.lng);
  const etaMin = estimateEtaMinutes(distKm, amb?.speed_kmph || 52);
  const iso = new Date().toISOString();

  // If rerouting from a prior hospital, mark old pre-alerts REROUTED
  if (inc.assigned_hospital_id && inc.assigned_hospital_id !== hospitalId) {
    db.prepare(`
      UPDATE hospital_pre_alerts
      SET status = 'REROUTED', notes = 'Diverted due to capacity/status change'
      WHERE incident_id = ? AND hospital_id = ? AND status != 'REROUTED'
    `).run(incidentId, inc.assigned_hospital_id);
  }

  const preAlertId = `pa-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO hospital_pre_alerts (
      id, incident_id, hospital_id, ambulance_id, status,
      blood_reserved_units, eta_minutes, notes, created_at
    ) VALUES (?, ?, ?, ?, 'SENT', ?, ?, ?, ?)
  `).run(
    preAlertId,
    incidentId,
    hospitalId,
    inc.assigned_ambulance_id,
    inc.bleeding_status === 'SEVERE' ? 2 : 0,
    etaMin,
    isReroute ? 'AUTO-REROUTED: Prior hospital went on diversion/full' : 'Golden Hour Trauma Pre-Alert',
    iso
  );

  // Move through HOSPITAL_MATCHING -> ER_PRE_ALERT continuously
  const prevStatus = inc.status;
  db.prepare(`
    UPDATE incidents
    SET status = 'ER_PRE_ALERT',
        assigned_hospital_id = ?,
        hospital_matched_at = COALESCE(hospital_matched_at, ?),
        pre_alert_sent_at = ?,
        reroute_count = reroute_count + ?,
        reroute_alert = ?,
        updated_at = ?
    WHERE id = ?
  `).run(
    hospitalId,
    iso,
    iso,
    isReroute ? 1 : 0,
    isReroute ? `Rerouted to ${hosp.name} (ETA ${etaMin} min) — zero wasted gate delay` : null,
    iso,
    incidentId
  );

  if (amb) {
    db.prepare(`
      UPDATE ambulances
      SET status = CASE WHEN status IN ('ON_SCENE', 'TRANSPORTING') THEN 'TRANSPORTING' ELSE status END,
          eta_minutes = ?,
          updated_at = ?
      WHERE id = ?
    `).run(etaMin, iso, amb.id);
  }

  logIncidentEvent(
    incidentId,
    prevStatus,
    'HOSPITAL_MATCHING',
    actorRole,
    actorName,
    `${isReroute ? 'REROUTED & MATCHED' : 'Matched'} ${hosp.name} (${hosp.er_bays_avail} ER bays, ${hosp.icu_beds_avail} ICU beds free, ETA ${etaMin} min).`,
    { hospital_id: hospitalId, eta_minutes: etaMin, reroute: isReroute }
  );

  logIncidentEvent(
    incidentId,
    'HOSPITAL_MATCHING',
    'ER_PRE_ALERT',
    'ORCHESTRATOR',
    'PRANA Pre-Alert Mesh',
    `ER Pre-Alert & e-PCR packet transmitted to ${hosp.code}. Awaiting Trauma Bay lock.`,
    { pre_alert_id: preAlertId, hospital_code: hosp.code }
  );

  return db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId);
}

export function evaluateReroutesForHospital(hospitalId) {
  const hosp = db.prepare('SELECT * FROM hospitals WHERE id = ?').get(hospitalId);
  if (!hosp) return [];

  const affected = db
    .prepare(`
      SELECT * FROM incidents
      WHERE assigned_hospital_id = ?
        AND status IN ('HOSPITAL_MATCHING', 'ER_PRE_ALERT')
    `)
    .all(hospitalId);

  const rerouted = [];
  for (const inc of affected) {
    const amb = inc.assigned_ambulance_id
      ? db.prepare('SELECT * FROM ambulances WHERE id = ?').get(inc.assigned_ambulance_id)
      : null;
    const ranked = rankHospitalsForIncident(inc, amb?.lat, amb?.lng);
    const currentEntry = ranked.find((h) => h.id === hospitalId);
    const stillEligible = currentEntry ? currentEntry.eligible : hosp.accepting_status !== 'DIVERTED' && hosp.er_bays_avail > 0;
    if (stillEligible) continue;

    const bestAlt = ranked.find((h) => h.eligible && h.id !== hospitalId);
    if (bestAlt) {
      matchHospitalAndPreAlert(
        inc.id,
        bestAlt.id,
        'ORCHESTRATOR',
        `Anti-Rejection Reroute Engine (${currentEntry?.rejection_reason || 'Readiness Lost'})`,
        true
      );
      rerouted.push({
        incident_id: inc.id,
        from_hospital: hosp.name,
        to_hospital: bestAlt.name,
        reason: currentEntry?.rejection_reason || 'Hospital readiness loss',
      });
    }
  }
  return rerouted;
}

export function recordVitals(incidentId, payload) {
  const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId);
  if (!inc) throw new Error('Incident not found');

  const hr = Number(payload.hr);
  const spo2 = Number(payload.spo2);
  const bpSys = Number(payload.bp_sys);
  const bpDia = Number(payload.bp_dia);
  const gcs = Number(payload.gcs);
  const respRate = Number(payload.resp_rate || 20);
  const tempC = payload.temperature_c !== undefined && payload.temperature_c !== '' && payload.temperature_c !== null
    ? Number(payload.temperature_c)
    : null;

  if (!Number.isFinite(hr) || hr < 20 || hr > 240) throw new Error('Invalid Heart Rate measurement (expected 20-240 bpm)');
  if (!Number.isFinite(bpSys) || bpSys < 30 || bpSys > 260) throw new Error('Invalid Systolic BP measurement (expected 30-260 mmHg)');
  if (!Number.isFinite(spo2) || spo2 < 40 || spo2 > 100) throw new Error('Invalid SpO2 measurement (expected 40-100%)');

  const shockIndex = Number((hr / bpSys).toFixed(2));
  const siThreshold = Number(payload.si_threshold || 1.0);

  const alerts = [];
  if (shockIndex >= 1.2) alerts.push('CRITICAL SHOCK INDEX ALERT (SI >= 1.2)');
  else if (shockIndex >= siThreshold) alerts.push(`ELEVATED SHOCK INDEX WARNING (SI >= ${siThreshold})`);
  if (spo2 < 90) alerts.push('HYPOXIA WARNING (SpO2 < 90%)');
  if (gcs <= 8) alerts.push('LOW GCS OBSERVATION (GCS <= 8)');

  const triageAlert = alerts.length ? alerts.join(' | ') : 'WITHIN MONITORED RANGE';
  const iso = new Date().toISOString();

  db.prepare(`
    INSERT INTO vitals_telemetry (
      incident_id, ambulance_id, hr, spo2, bp_sys, bp_dia, gcs, resp_rate,
      temperature_c, shock_index, triage_alert, interventions_json, recorded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    incidentId,
    payload.ambulance_id || inc.assigned_ambulance_id,
    hr,
    spo2,
    bpSys,
    bpDia,
    gcs,
    respRate,
    tempC,
    shockIndex,
    triageAlert,
    JSON.stringify(payload.interventions || []),
    iso
  );

  // Re-evaluate triage score dynamically based on live physiology
  const updatedTriage = computeTriage(inc, { shock_index: shockIndex, gcs, spo2 });
  db.prepare(`
    UPDATE incidents
    SET triage_score = ?, severity = ?, priority_tier = ?, updated_at = ?
    WHERE id = ?
  `).run(updatedTriage.triage_score, updatedTriage.severity, updatedTriage.priority_tier, iso, incidentId);

  if (payload.interventions && payload.interventions.length > 0) {
    db.prepare(`
      UPDATE admission_packets SET interventions_json = ? WHERE incident_id = ?
    `).run(JSON.stringify(payload.interventions), incidentId);
  }

  if (alerts.length > 0) {
    logIncidentEvent(
      incidentId,
      inc.status,
      inc.status,
      'AMBULANCE',
      payload.actor_name || 'EMT Telemetry Stream',
      `VITALS OBSERVATION ALERT: HR ${hr}, BP ${bpSys}/${bpDia}, SpO2 ${spo2}%, GCS ${gcs}${tempC ? `, Temp ${tempC}°C` : ''} (${triageAlert})`,
      { hr, spo2, bp_sys: bpSys, bp_dia: bpDia, gcs, temperature_c: tempC, shock_index: shockIndex }
    );
  }

  return { shock_index: shockIndex, triage_alert: triageAlert, triage: updatedTriage };
}

export function respondToDispatch(incidentId, decision, reason = '', actorName = 'EMT Crew') {
  const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId);
  if (!inc) throw new Error('Incident not found');
  if (!inc.assigned_ambulance_id) throw new Error('No ambulance currently assigned');

  const amb = db.prepare('SELECT * FROM ambulances WHERE id = ?').get(inc.assigned_ambulance_id);
  const iso = new Date().toISOString();

  if (decision === 'ACCEPT') {
    const distKm = haversineKm(amb.lat, amb.lng, inc.location_lat, inc.location_lng);
    const eta = estimateEtaMinutes(distKm, amb.speed_kmph);
    db.prepare(`UPDATE ambulances SET status = 'EN_ROUTE', eta_minutes = ?, updated_at = ? WHERE id = ?`).run(eta, iso, amb.id);
    db.prepare(`
      UPDATE incidents
      SET status = 'AMBULANCE_EN_ROUTE',
          accepted_at = COALESCE(accepted_at, ?),
          en_route_at = COALESCE(en_route_at, ?),
          escalated_at = NULL,
          escalation_reason = NULL,
          updated_at = ?
      WHERE id = ?
    `).run(iso, iso, iso, inc.id);
    logIncidentEvent(inc.id, inc.status, 'AMBULANCE_EN_ROUTE', 'AMBULANCE', `${amb.emt_name} (${amb.call_sign})`, `Dispatch ACCEPTED by crew. En route to scene (ETA ${eta} min).`);
    return { decision: 'ACCEPT', eta_minutes: eta };
  }

  if (decision === 'REJECT') {
    const rejReason = reason || 'Crew / Mechanical / Equipment unavailable';
    db.prepare(`UPDATE ambulances SET status = 'AVAILABLE', current_incident_id = NULL, eta_minutes = NULL, updated_at = ? WHERE id = ?`).run(iso, amb.id);
    db.prepare(`UPDATE incidents SET status = 'TRIAGE', assigned_ambulance_id = NULL, updated_at = ? WHERE id = ?`).run(iso, inc.id);
    logIncidentEvent(inc.id, inc.status, 'TRIAGE', 'AMBULANCE', actorName || `${amb.emt_name} (${amb.call_sign})`, `Dispatch REJECTED by ${amb.call_sign}: ${rejReason}. Returned to Control Room queue.`, { reason: rejReason });
    return { decision: 'REJECT', reason: rejReason };
  }

  throw new Error('Decision must be ACCEPT or REJECT');
}

export function saveEmtTriage(incidentId, triagePayload, actorName = 'EMT Field Observation') {
  const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId);
  if (!inc) throw new Error('Incident not found');
  const iso = new Date().toISOString();

  const consciousMap = { A: 'CONSCIOUS', V: 'UNCERTAIN', P: 'UNCONSCIOUS', U: 'UNCONSCIOUS' };
  const bleedMap = { NONE: 'NONE', MINOR: 'MODERATE', SEVERE: 'SEVERE', UNCONTROLLED: 'SEVERE' };

  const updatedInput = {
    ...inc,
    conscious_status: consciousMap[triagePayload.avpu] || inc.conscious_status,
    bleeding_status: bleedMap[triagePayload.bleeding] || inc.bleeding_status,
    airway_risk: triagePayload.airway === 'COMPROMISED' ? 1 : 0,
  };
  const recalculated = computeTriage(updatedInput);

  db.prepare(`
    UPDATE incidents
    SET emt_triage_json = ?,
        conscious_status = ?,
        bleeding_status = ?,
        airway_risk = ?,
        triage_score = ?,
        severity = ?,
        priority_tier = ?,
        updated_at = ?
    WHERE id = ?
  `).run(
    JSON.stringify(triagePayload),
    updatedInput.conscious_status,
    updatedInput.bleeding_status,
    updatedInput.airway_risk,
    recalculated.triage_score,
    recalculated.severity,
    recalculated.priority_tier,
    iso,
    incidentId
  );

  if (triagePayload.suspected_injuries?.length) {
    db.prepare('UPDATE admission_packets SET injuries_json = ? WHERE incident_id = ?').run(
      JSON.stringify(triagePayload.suspected_injuries),
      incidentId
    );
  }

  logIncidentEvent(
    incidentId,
    inc.status,
    inc.status,
    'AMBULANCE',
    actorName,
    `EMT Rapid Triage Recorded (Observations only): AVPU=${triagePayload.avpu}, Airway=${triagePayload.airway}, Breathing=${triagePayload.breathing}, Bleeding=${triagePayload.bleeding}, Mechanism=${triagePayload.mechanism}.`,
    triagePayload
  );
  return recalculated;
}

export function transmitMistReport(incidentId, mistPayload, actorName = 'EMT Crew') {
  const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId);
  if (!inc) throw new Error('Incident not found');
  const iso = new Date().toISOString();

  const record = { ...mistPayload, transmitted_at: iso, transmitted_by: actorName };
  db.prepare('UPDATE incidents SET mist_json = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(record),
    iso,
    incidentId
  );

  logIncidentEvent(
    incidentId,
    inc.status,
    inc.status,
    'AMBULANCE',
    actorName,
    `MIST Handover Summary Transmitted to Receiving Hospital: [M] ${mistPayload.M} | [I] ${mistPayload.I} | [S] ${mistPayload.S} | [T] ${mistPayload.T}`,
    record
  );
  return record;
}

export function logHospitalReadinessChange(hospitalId, fieldName, prevVal, nextVal, updatedBy = 'ER Charge Officer') {
  const iso = new Date().toISOString();
  db.prepare(`
    INSERT INTO hospital_readiness_logs (hospital_id, field_name, previous_state, new_state, updated_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(hospitalId, fieldName, String(prevVal), String(nextVal), updatedBy, iso);
}

export function requestIncidentInfo(incidentId, question, actorName = 'Hospital ER Desk') {
  const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId);
  if (!inc) throw new Error('Incident not found');
  logIncidentEvent(
    incidentId,
    inc.status,
    inc.status,
    'HOSPITAL',
    actorName,
    `INFO REQUEST TO EMT: ${question}`,
    { info_request: question }
  );
  return { requested: true };
}

export function confirmBloodGroup(incidentId, bloodGroup, actorName = 'Hospital Blood Bank') {
  const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId);
  if (!inc) throw new Error('Incident not found');
  const iso = new Date().toISOString();
  db.prepare('UPDATE incidents SET confirmed_blood_group = ?, updated_at = ? WHERE id = ?').run(
    bloodGroup,
    iso,
    incidentId
  );
  db.prepare('UPDATE admission_packets SET blood_group_suspected = ? WHERE incident_id = ?').run(
    `${bloodGroup} (Clinically Confirmed)`,
    incidentId
  );
  logIncidentEvent(
    incidentId,
    inc.status,
    inc.status,
    'HOSPITAL',
    actorName,
    `Lab Blood Group Clinically Confirmed: ${bloodGroup}`
  );
  return { confirmed_blood_group: bloodGroup };
}

export function importVerifiedTraumaPassport(incidentId, passport, actorName = 'ER Triage Desk') {
  const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId);
  if (!inc) throw new Error('Matching Incident not found in ecosystem');
  if (passport.schema_version !== '2.0' && passport.v !== 1) {
    throw new Error('Unsupported Trauma Passport schema version');
  }

  const hashes = inc.imported_passport_hashes_json ? JSON.parse(inc.imported_passport_hashes_json) : [];
  const sig = passport.integrity_hash || passport.ts || 'legacy';
  if (hashes.includes(sig)) {
    throw new Error(`Duplicate QR Trauma Passport import blocked (${sig.slice(0, 12)})`);
  }

  hashes.push(sig);
  const iso = new Date().toISOString();
  db.prepare('UPDATE incidents SET imported_passport_hashes_json = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(hashes),
    iso,
    incidentId
  );

  if (passport.mist && !inc.mist_json) {
    db.prepare('UPDATE incidents SET mist_json = ? WHERE id = ?').run(
      JSON.stringify({ ...passport.mist, imported_via_qr: true, transmitted_at: iso }),
      incidentId
    );
  }

  logIncidentEvent(
    incidentId,
    inc.status,
    inc.status,
    'HOSPITAL',
    actorName,
    `Verified Offline QR Trauma Passport v${passport.schema_version || '2.0'} imported (Integrity: ${String(sig).slice(0, 10)}...).`,
    { schema_version: passport.schema_version, integrity_hash: sig }
  );
  return { imported: true, integrity_hash: sig };
}

export function createHospitalTransfer(incidentId, payload) {
  const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId);
  if (!inc) throw new Error('Incident not found');

  const latestV = db
    .prepare('SELECT * FROM vitals_telemetry WHERE incident_id = ? ORDER BY id DESC LIMIT 1')
    .get(incidentId);

  const unstable =
    inc.severity === 'CRITICAL' ||
    (latestV && (latestV.shock_index >= 1.0 || latestV.gcs <= 8 || latestV.spo2 < 90));

  if (unstable && !payload.unstable_safety_acknowledged) {
    throw new Error('Clinical Safety Gate: Patient is unstable. Explicit safety acknowledgement is required.');
  }
  if (!payload.clinician_approved || !payload.clinician_name?.trim()) {
    throw new Error('Authorized clinician name and approval are required before transfer.');
  }

  const id = `trf-${crypto.randomUUID().slice(0, 8)}`;
  const iso = new Date().toISOString();
  db.prepare(`
    INSERT INTO hospital_transfers (
      id, incident_id, current_facility_id, receiving_facility_id,
      clinical_observations, transfer_reason, stabilization_checklist_json,
      transport_ready, patient_unstable, clinician_name, clinician_approved, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    incidentId,
    payload.current_facility_id,
    payload.receiving_facility_id,
    payload.clinical_observations || '',
    payload.transfer_reason || 'Tertiary Neuro/Trauma Care Escalation',
    JSON.stringify(payload.stabilization_checklist || []),
    payload.transport_ready ? 1 : 0,
    unstable ? 1 : 0,
    payload.clinician_name,
    1,
    iso
  );

  const recvHosp = db.prepare('SELECT * FROM hospitals WHERE id = ?').get(payload.receiving_facility_id);
  logIncidentEvent(
    incidentId,
    inc.status,
    inc.status,
    'HOSPITAL',
    payload.clinician_name,
    `PHC-to-Tertiary Transfer Approved → ${recvHosp?.name || payload.receiving_facility_id} (${payload.transfer_reason}). ${unstable ? '[UNSTABLE TRANSFER REVIEWED]' : '[STABILIZED]'}`,
    { transfer_id: id, unstable }
  );

  if (recvHosp) {
    matchHospitalAndPreAlert(incidentId, recvHosp.id, 'HOSPITAL', payload.clinician_name, false);
  }
  return db.prepare('SELECT * FROM hospital_transfers WHERE id = ?').get(id);
}

export function saveSchemePreparation(incidentId, payload) {
  const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId);
  if (!inc) throw new Error('Incident not found');
  const id = `sch-${crypto.randomUUID().slice(0, 8)}`;
  const iso = new Date().toISOString();

  db.prepare(`
    INSERT INTO scheme_preparations (
      id, incident_id, hospital_id, scheme_type, payload_json,
      missing_docs_json, readiness_score, status, created_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'SANDBOX_PREPARED', ?, ?)
  `).run(
    id,
    incidentId,
    payload.hospital_id || inc.assigned_hospital_id || 'hosp-mdu-grh',
    payload.scheme_type,
    JSON.stringify(payload.form_data || {}),
    JSON.stringify(payload.missing_docs || []),
    Number(payload.readiness_score || 0),
    payload.created_by || 'Hospital Admin Desk',
    iso
  );

  return db.prepare('SELECT * FROM scheme_preparations WHERE id = ?').get(id);
}

export function computeDispatchPlan(incident) {
  const rankings = rankAmbulancesForIncident(incident);
  const emergencyUnits = db.prepare('SELECT * FROM emergency_units').all();
  const veh = incident.vehicle_category || incident.crash_type;
  const isHeavyOrTrapped =
    veh === 'HEAVY_VEHICLE' ||
    veh === 'MULTI_VEHICLE_PILEUP' ||
    veh === 'HIGHWAY_ROLLOVER' ||
    incident.trapped_status === 'TRAPPED';
  const isCritical = incident.severity === 'CRITICAL' || incident.triage_score >= 75;
  const multiVictim = Number(incident.victims_count || 1) >= 2;

  const requirements = [];
  if (isCritical || isHeavyOrTrapped) {
    requirements.push('Primary ALS / Trauma ICU Ambulance');
  } else {
    requirements.push('Nearest ALS or BLS Rapid Ambulance');
  }
  if (multiVictim) {
    requirements.push(`Secondary BLS Support Unit (${incident.victims_count} victims)`);
  }
  if (isHeavyOrTrapped) {
    requirements.push('Fire / Hydraulic Extrication Unit Notification');
  }
  if (isCritical) {
    requirements.push('Traffic Green Corridor Escort Notification');
  }

  const primaryAls = rankings.find((a) => a.eligible && (a.unit_type === 'TRAUMA_ICU' || a.unit_type === 'ALS')) || rankings.find((a) => a.eligible) || null;
  const secondaryBls = multiVictim
    ? rankings.find((a) => a.eligible && a.id !== primaryAls?.id && (a.unit_type === 'BLS' || a.unit_type === 'ALS')) || null
    : null;

  const nearestFire = emergencyUnits
    .filter((u) => u.unit_role === 'FIRE_EXTRICATION')
    .map((u) => ({ ...u, distance_km: Number(haversineKm(u.lat, u.lng, incident.location_lat, incident.location_lng).toFixed(2)) }))
    .sort((a, b) => a.distance_km - b.distance_km)[0] || null;

  const ruleName =
    veh === 'HEAVY_VEHICLE'
      ? 'Heavy-Vehicle Crush Protocol'
      : isHeavyOrTrapped
        ? 'High-Energy Entrapment / Rollover Rule'
        : isCritical
          ? 'Platinum Critical Trauma Rule'
          : 'Standard Golden Hour Dispatch Rule';

  return {
    rule_name: ruleName,
    requirements,
    recommended_primary: primaryAls,
    recommended_support_bls: secondaryBls,
    recommended_fire_unit: isHeavyOrTrapped ? nearestFire : null,
    ack_timeout_seconds: 45,
    explanation: `Selected under "${ruleName}" based on vehicle class (${veh}), ${incident.victims_count} victim(s), severity ${incident.severity}, and live unit proximity/equipment.`,
  };
}

export function notifyEmergencyUnit(incidentId, unitId, actorName = 'Control Room 112') {
  const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId);
  if (!inc) throw new Error('Incident not found');
  const unit = db.prepare('SELECT * FROM emergency_units WHERE id = ?').get(unitId);
  if (!unit) throw new Error('Emergency service unit not found');
  const iso = new Date().toISOString();

  db.prepare(`
    UPDATE emergency_units SET status = 'NOTIFIED', assigned_incident_id = ?, updated_at = ? WHERE id = ?
  `).run(incidentId, iso, unitId);

  if (unit.unit_role === 'FIRE_EXTRICATION') {
    db.prepare('UPDATE incidents SET fire_extrication_notified = 1, updated_at = ? WHERE id = ?').run(iso, incidentId);
  }

  logIncidentEvent(
    incidentId,
    inc.status,
    inc.status,
    'CONTROL_ROOM',
    actorName,
    `Support Unit Notified (Simulated): ${unit.call_sign} (${unit.unit_role.replace('_', ' ')}) from ${unit.station_name}.`,
    { unit_id: unit.id, call_sign: unit.call_sign }
  );
  return unit;
}

export function acknowledgeAndEscalateCheck(incidentId, mode = 'ACKNOWLEDGE', actorName = 'Control Room 112', reason = '') {
  const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId);
  if (!inc) throw new Error('Incident not found');
  const iso = new Date().toISOString();

  if (mode === 'ACKNOWLEDGE') {
    db.prepare('UPDATE incidents SET acknowledged_at = COALESCE(acknowledged_at, ?), updated_at = ? WHERE id = ?').run(iso, iso, incidentId);
    logIncidentEvent(incidentId, inc.status, inc.status, 'CONTROL_ROOM', actorName, 'Emergency acknowledged by Central Control Room 112.');
    return { acknowledged_at: iso };
  }

  if (mode === 'ESCALATE') {
    const escReason = reason || 'Ambulance acknowledgement timeout exceeded (>45s) — Escalated for human override';
    db.prepare('UPDATE incidents SET escalated_at = ?, escalation_reason = ?, updated_at = ? WHERE id = ?').run(
      iso,
      escReason,
      iso,
      incidentId
    );
    logIncidentEvent(incidentId, inc.status, inc.status, 'CONTROL_ROOM', actorName, `ESCALATION TRIGGERED: ${escReason}`, { escalation: true });
    return { escalated_at: iso, escalation_reason: escReason };
  }

  throw new Error('Invalid mode');
}

export function buildNearestVsSuitableComparison(hospitalRankings) {
  if (!hospitalRankings?.length) return null;
  const byEta = [...hospitalRankings].sort((a, b) => a.eta_minutes - b.eta_minutes);
  const nearest = byEta[0];
  const suitable = hospitalRankings.find((h) => h.eligible) || null;

  if (!suitable) {
    return {
      nearest_hospital: nearest,
      suitable_hospital: null,
      same_hospital: false,
      comparison_explanation: `Nearest hospital is ${nearest.name} (${nearest.eta_minutes} min), which is currently INELIGIBLE (${nearest.rejection_reason}). No facility passes all clinical requirements; escalate to Control Room.`,
    };
  }

  const same = nearest.id === suitable.id;
  const extraMin = Number((suitable.eta_minutes - nearest.eta_minutes).toFixed(1));
  const explanation = same
    ? `${suitable.name} (${suitable.eta_minutes} min) is both the nearest hospital and the highest-scoring clinically suitable facility (Score ${suitable.match_score}/100).`
    : nearest.eligible
      ? `Nearest is ${nearest.name} (${nearest.eta_minutes} min, Score ${nearest.match_score}), whereas ${suitable.name} (${suitable.eta_minutes} min, +${extraMin} min) scores higher (${suitable.match_score}/100) due to stronger trauma/facility readiness.`
      : `Nearest is ${nearest.name} (${nearest.eta_minutes} min), but it was FILTERED OUT (${nearest.rejection_reason}). SETU 112 recommends ${suitable.name} (${suitable.eta_minutes} min, +${extraMin} min) because it meets all clinical requirements (Score ${suitable.match_score}/100).`;

  return {
    nearest_hospital: nearest,
    suitable_hospital: suitable,
    same_hospital: same,
    extra_eta_minutes: extraMin,
    comparison_explanation: explanation,
  };
}

export function computeGoldenHourRisk(incident, assignedAmb, assignedHosp, hospitalRankings, targetMinutes = 60) {
  const nowMs = Date.now();
  const reportedMs = new Date(incident.reported_at).getTime();
  const stopMs = incident.admitted_at
    ? new Date(incident.admitted_at).getTime()
    : incident.arrived_at
      ? new Date(incident.arrived_at).getTime()
      : nowMs;

  const elapsedMin = Number(Math.max(0, (stopMs - reportedMs) / 60000).toFixed(1));
  const bestHospEta = assignedHosp
    ? hospitalRankings.find((h) => h.id === assignedHosp.id)?.eta_minutes ?? 8
    : hospitalRankings.find((h) => h.eligible)?.eta_minutes ?? 10;

  let remainingToHospitalMin = 0;
  if (incident.admitted_at || incident.arrived_at || incident.status === 'PATIENT_ARRIVAL' || incident.status === 'ADMISSION' || incident.status === 'CASE_CLOSURE') {
    remainingToHospitalMin = 0;
  } else if (assignedAmb?.status === 'TRANSPORTING') {
    remainingToHospitalMin = Number((assignedAmb.eta_minutes ?? bestHospEta).toFixed(1));
  } else if (assignedAmb?.status === 'ON_SCENE') {
    remainingToHospitalMin = Number((5 + bestHospEta).toFixed(1)); // est 5m scene stabilization + road ETA
  } else if (assignedAmb) {
    remainingToHospitalMin = Number(((assignedAmb.eta_minutes ?? 4) + 5 + bestHospEta).toFixed(1));
  } else {
    remainingToHospitalMin = Number((6 + 5 + bestHospEta).toFixed(1));
  }

  const projectedTotalMin = Number((elapsedMin + remainingToHospitalMin).toFixed(1));
  const remainingWindowMin = Number((targetMinutes - elapsedMin).toFixed(1));

  const delayWarnings = [];
  const escalationRecommendations = [];

  if (!assignedAmb) {
    delayWarnings.push('No ambulance dispatched yet');
    escalationRecommendations.push('Dispatch highest-ranked ALS/Trauma ICU unit immediately');
  } else if (incident.status === 'DISPATCH' && !incident.accepted_at) {
    delayWarnings.push('Dispatched ambulance has not yet acknowledged assignment');
    escalationRecommendations.push('Trigger crew acknowledgement ping or reassign backup unit');
  }
  if (!assignedHosp) {
    delayWarnings.push('Receiving trauma hospital not locked yet');
    escalationRecommendations.push('Lock clinically matched trauma ER & transmit pre-alert');
  } else if (assignedHosp.readiness_stale) {
    delayWarnings.push(`Target hospital ${assignedHosp.code} readiness heartbeat is stale/unverified`);
    escalationRecommendations.push('Verify ER bed readiness with charge nurse before departure');
  }
  if (projectedTotalMin > targetMinutes) {
    delayWarnings.push(`Heuristic projected arrival (${projectedTotalMin}m) exceeds ${targetMinutes}m Golden Hour target`);
    escalationRecommendations.push('Activate Traffic Green Corridor escort & expedite ER bay lock');
  } else if (elapsedMin >= 45 && !incident.arrived_at) {
    delayWarnings.push('Incident elapsed time >= 45 min (approaching 60m threshold)');
    escalationRecommendations.push('Alert receiving trauma team for direct-to-OT/resus bypass');
  }

  let riskLevel = 'ON_TRACK';
  if (projectedTotalMin > targetMinutes || remainingWindowMin < 5) {
    riskLevel = 'HIGH_DELAY_RISK';
  } else if (projectedTotalMin >= targetMinutes * 0.72 || delayWarnings.length >= 2) {
    riskLevel = 'ELEVATED_RISK';
  }

  return {
    target_minutes: targetMinutes,
    elapsed_minutes: elapsedMin,
    estimated_time_to_hospital_min: remainingToHospitalMin,
    projected_total_minutes: projectedTotalMin,
    remaining_window_min: remainingWindowMin,
    risk_level: riskLevel,
    delay_warnings: delayWarnings,
    escalation_recommendations: escalationRecommendations,
    heuristic_disclaimer:
      'Heuristic operational estimate derived from recorded timestamps and road ETA — not a clinically validated prediction.',
  };
}

export function computeBottleneckAnalytics(incidents, hospitals) {
  const diffSec = (a, b) => (a && b ? Math.max(0, (new Date(b) - new Date(a)) / 1000) : null);

  const dispatchDelays = incidents.map((i) => diffSec(i.reported_at, i.dispatched_at)).filter((v) => v !== null);
  const arrivalTimes = incidents.map((i) => diffSec(i.dispatched_at, i.on_scene_at)).filter((v) => v !== null);
  const acceptTimes = incidents.map((i) => diffSec(i.pre_alert_sent_at, i.pre_alert_ack_at)).filter((v) => v !== null);
  const transportTimes = incidents.map((i) => diffSec(i.transporting_at, i.arrived_at)).filter((v) => v !== null);

  const avg = (arr) => (arr.length ? Number((arr.reduce((s, x) => s + x, 0) / arr.length).toFixed(1)) : null);

  const totalReroutes = incidents.reduce((s, i) => s + (i.reroute_count || 0), 0);
  const divertedHospCount = hospitals.filter((h) => h.accepting_status === 'DIVERTED' || h.er_bays_avail === 0).length;

  const resourceUnavailability = [
    { resource: 'CT Scanner Offline', count: hospitals.filter((h) => !h.ct_ready).length },
    { resource: 'Emergency OT Offline', count: hospitals.filter((h) => !h.ot_ready).length },
    { resource: 'Neurosurgeon Off-Duty', count: hospitals.filter((h) => !h.neuro_on_duty).length },
    { resource: 'Zero ER Bays / Diverted', count: divertedHospCount },
    { resource: 'Low/Depleted O- Blood', count: hospitals.filter((h) => h.blood_o_neg <= 1 || h.blood_bank_status === 'DEPLETED').length },
  ];

  // Curated historical benchmark series clearly tagged as DEMO HISTORICAL BASELINE
  const historicalBaseline = [
    { month: 'Aug (Baseline)', dispatchMin: 3.4, arrivalMin: 11.2, acceptMin: 4.8, transportMin: 16.5, compliancePct: 68 },
    { month: 'Sep (Baseline)', dispatchMin: 2.9, arrivalMin: 10.1, acceptMin: 3.6, transportMin: 15.2, compliancePct: 74 },
    { month: 'Oct (Pilot)', dispatchMin: 1.8, arrivalMin: 8.4, acceptMin: 2.1, transportMin: 13.8, compliancePct: 84 },
    { month: 'Nov (Pilot)', dispatchMin: 1.2, arrivalMin: 7.5, acceptMin: 1.4, transportMin: 12.6, compliancePct: 91 },
  ];

  return {
    live_metrics: {
      avg_dispatch_delay_sec: avg(dispatchDelays),
      avg_ambulance_arrival_min: arrivalTimes.length ? Number((avg(arrivalTimes) / 60).toFixed(1)) : null,
      avg_hospital_acceptance_sec: avg(acceptTimes),
      avg_transport_min: transportTimes.length ? Number((avg(transportTimes) / 60).toFixed(1)) : null,
      hospital_rejection_reroutes: totalReroutes,
      diverted_hospitals_now: divertedHospCount,
    },
    resource_unavailability: resourceUnavailability,
    historical_demo_series: historicalBaseline,
    data_label: 'Live session telemetry combined with clearly marked historical pilot benchmarks',
  };
}

export function addIncidentVictim(incidentId, payload) {
  const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId);
  if (!inc) throw new Error('Incident not found');
  const count = db.prepare('SELECT COUNT(*) as c FROM incident_victims WHERE incident_id = ?').get(incidentId).c;
  const id = `vic-${crypto.randomUUID().slice(0, 8)}`;
  const iso = new Date().toISOString();

  db.prepare(`
    INSERT INTO incident_victims (
      id, incident_id, victim_label, age_estimate, gender_estimate,
      avpu, bleeding, triage_priority, assigned_ambulance_id, assigned_hospital_id,
      admission_status, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    incidentId,
    sanitizeText(payload.victim_label || `Victim #${count + 1}`, 80),
    sanitizeText(payload.age_estimate || 'Adult (est.)', 40),
    sanitizeText(payload.gender_estimate || 'Pending ID', 40),
    payload.avpu || 'V',
    payload.bleeding || 'MODERATE',
    payload.triage_priority || 'YELLOW_URGENT',
    payload.assigned_ambulance_id || null,
    payload.assigned_hospital_id || null,
    payload.admission_status || 'AT_SCENE',
    sanitizeText(payload.notes || '', 240),
    iso,
    iso
  );

  db.prepare('UPDATE incidents SET victims_count = ?, updated_at = ? WHERE id = ?').run(count + 1, iso, incidentId);
  logIncidentEvent(incidentId, inc.status, inc.status, 'CONTROL_ROOM', 'Multi-Victim Triage', `Added ${payload.victim_label || `Victim #${count + 1}`} (${payload.triage_priority || 'YELLOW_URGENT'}).`);
  return db.prepare('SELECT * FROM incident_victims WHERE id = ?').get(id);
}

export function updateIncidentVictim(incidentId, victimId, patch) {
  const vic = db.prepare('SELECT * FROM incident_victims WHERE id = ? AND incident_id = ?').get(victimId, incidentId);
  if (!vic) throw new Error('Victim record not found');
  const iso = new Date().toISOString();

  const nextAmbId = patch.assigned_ambulance_id !== undefined ? (patch.assigned_ambulance_id || null) : vic.assigned_ambulance_id;
  if (nextAmbId && nextAmbId !== vic.assigned_ambulance_id) {
    const amb = db.prepare('SELECT * FROM ambulances WHERE id = ?').get(nextAmbId);
    if (amb && amb.status === 'AVAILABLE') {
      const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId);
      const eta = estimateEtaMinutes(haversineKm(amb.lat, amb.lng, inc.location_lat, inc.location_lng), amb.speed_kmph);
      db.prepare("UPDATE ambulances SET status = 'DISPATCHED', current_incident_id = ?, eta_minutes = ?, updated_at = ? WHERE id = ?").run(
        incidentId, eta, iso, amb.id
      );
    }
  }

  let erMrn = patch.er_mrn !== undefined ? patch.er_mrn : vic.er_mrn;
  const nextAdmitStatus = patch.admission_status || vic.admission_status;
  if (nextAdmitStatus === 'ADMITTED' && !erMrn) {
    erMrn = `ER-VIC-${Math.floor(10000 + Math.random() * 89999)}`;
  }

  db.prepare(`
    UPDATE incident_victims
    SET triage_priority = ?,
        avpu = ?,
        bleeding = ?,
        assigned_ambulance_id = ?,
        assigned_hospital_id = ?,
        admission_status = ?,
        er_mrn = ?,
        notes = ?,
        updated_at = ?
    WHERE id = ?
  `).run(
    patch.triage_priority || vic.triage_priority,
    patch.avpu || vic.avpu,
    patch.bleeding || vic.bleeding,
    nextAmbId,
    patch.assigned_hospital_id !== undefined ? (patch.assigned_hospital_id || null) : vic.assigned_hospital_id,
    nextAdmitStatus,
    erMrn,
    patch.notes !== undefined ? sanitizeText(patch.notes, 240) : vic.notes,
    iso,
    victimId
  );

  return db.prepare('SELECT * FROM incident_victims WHERE id = ?').get(victimId);
}

export function escalateAdditionalResource(incidentId, category, actorName = 'Control Room 112', notes = '') {
  const inc = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId);
  if (!inc) throw new Error('Incident not found');
  const iso = new Date().toISOString();

  const labels = {
    ADDITIONAL_AMBULANCE: 'Additional Ambulance',
    ALS_SUPPORT: 'ALS Critical Support Unit',
    FIRE_RESCUE: 'Fire & Rescue Tender',
    EXTRICATION_ASSISTANCE: 'Hydraulic Extrication Assistance',
    MEDICAL_SUPPORT: 'Additional Emergency Medical Support',
  };
  const label = labels[category] || category;
  let assignedUnitId = null;
  let unitCallSign = null;

  if (category === 'ADDITIONAL_AMBULANCE' || category === 'ALS_SUPPORT') {
    const query = category === 'ALS_SUPPORT'
      ? "SELECT * FROM ambulances WHERE status = 'AVAILABLE' AND unit_type IN ('ALS','TRAUMA_ICU') LIMIT 1"
      : "SELECT * FROM ambulances WHERE status = 'AVAILABLE' LIMIT 1";
    const unit = db.prepare(query).get();
    if (unit) {
      assignedUnitId = unit.id;
      unitCallSign = unit.call_sign;
      const eta = estimateEtaMinutes(haversineKm(unit.lat, unit.lng, inc.location_lat, inc.location_lng), unit.speed_kmph);
      db.prepare("UPDATE ambulances SET status = 'DISPATCHED', current_incident_id = ?, eta_minutes = ?, updated_at = ? WHERE id = ?").run(
        incidentId, eta, iso, unit.id
      );
    }
  } else {
    const roleFilter = category === 'MEDICAL_SUPPORT' ? "unit_role = 'MEDICAL_SUPPORT'" : "unit_role = 'FIRE_EXTRICATION'";
    const eu = db.prepare(`SELECT * FROM emergency_units WHERE ${roleFilter} LIMIT 1`).get();
    if (eu) {
      assignedUnitId = eu.id;
      unitCallSign = eu.call_sign;
      db.prepare("UPDATE emergency_units SET status = 'NOTIFIED', assigned_incident_id = ?, updated_at = ? WHERE id = ?").run(
        incidentId, iso, eu.id
      );
    }
  }

  const id = `esc-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO resource_escalations (
      id, incident_id, resource_category, resource_label, delivery_mode,
      status, assigned_unit_id, requested_by, notes, created_at
    ) VALUES (?, ?, ?, ?, 'SIMULATED', ?, ?, ?, ?, ?)
  `).run(
    id,
    incidentId,
    category,
    label,
    assignedUnitId ? `SIMULATED_DISPATCHED (${unitCallSign})` : 'SIMULATED_STANDBY_QUEUED',
    assignedUnitId,
    sanitizeText(actorName, 100),
    sanitizeText(notes || `Requested ${label}`, 240),
    iso
  );

  logIncidentEvent(
    incidentId,
    inc.status,
    inc.status,
    'CONTROL_ROOM',
    actorName,
    `RESOURCE ESCALATION [SIMULATED]: ${label}${unitCallSign ? ` → Assigned ${unitCallSign}` : ' (Queued — all units active)'}.`,
    { escalation_id: id, category, assigned_unit_id: assignedUnitId }
  );

  return db.prepare('SELECT * FROM resource_escalations WHERE id = ?').get(id);
}

export function getEcosystemSnapshot() {
  const nowMs = Date.now();
  const hospitals = db
    .prepare('SELECT * FROM hospitals ORDER BY trauma_level ASC, name ASC')
    .all()
    .map((h) => {
      const logs = db
        .prepare('SELECT * FROM hospital_readiness_logs WHERE hospital_id = ? ORDER BY id DESC LIMIT 12')
        .all(h.id);
      const lastHbMs = h.last_heartbeat_at ? new Date(h.last_heartbeat_at).getTime() : 0;
      const intervalSec = h.heartbeat_interval_sec || 60;
      const stale = !lastHbMs || nowMs - lastHbMs > intervalSec * 1000;
      return {
        ...h,
        readiness_logs: logs,
        readiness_stale: stale,
        seconds_since_heartbeat: lastHbMs ? Math.max(0, Math.floor((nowMs - lastHbMs) / 1000)) : null,
      };
    });
  const ambulances = db
    .prepare('SELECT * FROM ambulances ORDER BY call_sign ASC')
    .all()
    .map((a) => ({ ...a, equipment: JSON.parse(a.equipment_json) }));
  const emergencyUnits = db.prepare('SELECT * FROM emergency_units ORDER BY call_sign ASC').all();

  const incidentsRaw = db.prepare('SELECT * FROM incidents ORDER BY reported_at DESC').all();

  const incidents = incidentsRaw.map((inc) => {
    const events = db
      .prepare('SELECT * FROM incident_events WHERE incident_id = ? ORDER BY id DESC')
      .all(inc.id)
      .map((e) => ({ ...e, payload: e.payload_json ? JSON.parse(e.payload_json) : null }));

    const vitals = db
      .prepare('SELECT * FROM vitals_telemetry WHERE incident_id = ? ORDER BY id DESC LIMIT 12')
      .all(inc.id)
      .map((v) => ({
        ...v,
        interventions: v.interventions_json ? JSON.parse(v.interventions_json) : [],
      }));

    const preAlerts = db
      .prepare(`
        SELECT pa.*, h.name as hospital_name, h.code as hospital_code
        FROM hospital_pre_alerts pa
        JOIN hospitals h ON h.id = pa.hospital_id
        WHERE pa.incident_id = ?
        ORDER BY pa.created_at DESC
      `)
      .all(inc.id);

    const admissionRow = db
      .prepare('SELECT * FROM admission_packets WHERE incident_id = ?')
      .get(inc.id);

    const admissionPacket = admissionRow
      ? {
          ...admissionRow,
          injuries: JSON.parse(admissionRow.injuries_json),
          interventions: JSON.parse(admissionRow.interventions_json),
        }
      : null;

    const assignedAmb = inc.assigned_ambulance_id
      ? ambulances.find((a) => a.id === inc.assigned_ambulance_id) || null
      : null;
    const assignedHosp = inc.assigned_hospital_id
      ? hospitals.find((h) => h.id === inc.assigned_hospital_id) || null
      : null;

    const ambulanceRankings = rankAmbulancesForIncident(inc);
    const hospitalRankings = rankHospitalsForIncident(
      inc,
      assignedAmb?.lat ?? inc.location_lat,
      assignedAmb?.lng ?? inc.location_lng
    );

    const transfers = db
      .prepare('SELECT * FROM hospital_transfers WHERE incident_id = ? ORDER BY created_at DESC')
      .all(inc.id)
      .map((t) => ({ ...t, stabilization_checklist: JSON.parse(t.stabilization_checklist_json) }));

    const schemePreps = db
      .prepare('SELECT * FROM scheme_preparations WHERE incident_id = ? ORDER BY created_at DESC')
      .all(inc.id)
      .map((s) => ({
        ...s,
        form_data: JSON.parse(s.payload_json),
        missing_docs: JSON.parse(s.missing_docs_json),
      }));

    const victims = db
      .prepare('SELECT * FROM incident_victims WHERE incident_id = ? ORDER BY created_at ASC')
      .all(inc.id);

    const resourceEscalations = db
      .prepare('SELECT * FROM resource_escalations WHERE incident_id = ? ORDER BY created_at DESC')
      .all(inc.id);

    const nearestVsSuitable = buildNearestVsSuitableComparison(hospitalRankings);
    const goldenHourRisk = computeGoldenHourRisk(inc, assignedAmb, assignedHosp, hospitalRankings);

    return {
      ...inc,
      emt_triage: inc.emt_triage_json ? JSON.parse(inc.emt_triage_json) : null,
      mist_report: inc.mist_json ? JSON.parse(inc.mist_json) : null,
      imported_passport_hashes: inc.imported_passport_hashes_json ? JSON.parse(inc.imported_passport_hashes_json) : [],
      assigned_ambulance: assignedAmb,
      assigned_hospital: assignedHosp,
      events,
      vitals,
      latest_vitals: vitals[0] || null,
      pre_alerts: preAlerts,
      admission_packet: admissionPacket,
      transfers,
      scheme_preparations: schemePreps,
      victims,
      resource_escalations: resourceEscalations,
      ambulance_rankings: ambulanceRankings,
      hospital_rankings: hospitalRankings,
      nearest_vs_suitable: nearestVsSuitable,
      golden_hour_risk: goldenHourRisk,
      dispatch_plan: computeDispatchPlan(inc),
      no_eligible_hospital: !hospitalRankings.some((h) => h.eligible),
    };
  });

  // Compute real-time KPIs from genuine recorded timestamps only
  const activeIncidents = incidents.filter((i) => i.status !== 'CASE_CLOSURE');
  const criticalCount = activeIncidents.filter((i) => i.severity === 'CRITICAL').length;
  const offlineSyncedCount = incidents.filter((i) => i.network_mode === 'OFFLINE_SMS').length;
  const dispatchedIncidents = incidents.filter((i) => i.dispatched_at && i.reported_at);
  const avgDispatchSec = dispatchedIncidents.length
    ? Math.round(
        dispatchedIncidents.reduce(
          (sum, i) => sum + (new Date(i.dispatched_at) - new Date(i.reported_at)) / 1000,
          0
        ) / dispatchedIncidents.length
      )
    : null;

  const arrivedOrScene = incidents.filter((i) => (i.arrived_at || i.on_scene_at) && i.reported_at);
  const avgResponseMinutes = arrivedOrScene.length
    ? Number(
        (
          arrivedOrScene.reduce(
            (sum, i) => sum + (new Date(i.arrived_at || i.on_scene_at) - new Date(i.reported_at)) / 60000,
            0
          ) / arrivedOrScene.length
        ).toFixed(1)
      )
    : null;

  const admittedOrClosed = incidents.filter((i) => i.admitted_at || i.closed_at);
  const goldenCompliant = admittedOrClosed.filter(
    (i) => new Date(i.admitted_at || i.closed_at) <= new Date(i.golden_hour_deadline)
  );
  const goldenHourCompliancePct = admittedOrClosed.length
    ? Math.round((goldenCompliant.length / admittedOrClosed.length) * 100)
    : null;

  const approaching60mCount = activeIncidents.filter(
    (i) => nowMs - new Date(i.reported_at).getTime() >= 45 * 60 * 1000
  ).length;

  return {
    server_time: new Date().toISOString(),
    lifecycle_stages: LIFECYCLE_STAGES,
    stage_labels: STAGE_LABELS,
    hospitals,
    ambulances,
    emergency_units: emergencyUnits,
    incidents,
    bottleneck_analytics: computeBottleneckAnalytics(incidents, hospitals),
    kpis: {
      active_incidents: activeIncidents.length,
      total_incidents: incidents.length,
      platinum_critical_active: criticalCount,
      available_ambulances: ambulances.filter((a) => a.status === 'AVAILABLE').length,
      dispatched_ambulances: ambulances.filter((a) => a.status !== 'AVAILABLE' && a.status !== 'OFFLINE').length,
      total_ambulances: ambulances.length,
      hospitals_accepting: hospitals.filter((h) => h.accepting_status !== 'DIVERTED' && h.er_bays_avail > 0).length,
      total_hospitals: hospitals.length,
      total_er_bays_avail: hospitals.reduce((s, h) => s + (h.accepting_status === 'DIVERTED' ? 0 : h.er_bays_avail), 0),
      total_icu_beds_avail: hospitals.reduce((s, h) => s + (h.accepting_status === 'DIVERTED' ? 0 : h.icu_beds_avail), 0),
      avg_dispatch_seconds: avgDispatchSec,
      avg_response_minutes: avgResponseMinutes,
      golden_hour_compliance_pct: goldenHourCompliancePct,
      approaching_60m_count: approaching60mCount,
      offline_packets_synced: offlineSyncedCount,
      zero_gate_rejections: true,
    },
  };
}
