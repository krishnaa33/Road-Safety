import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(import.meta.dirname, 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(DATA_DIR, 'golden_hour.db');
const dbParent = path.dirname(DB_PATH);
if (!fs.existsSync(dbParent)) {
  fs.mkdirSync(dbParent, { recursive: true });
}
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA foreign_keys = ON;');

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS hospitals (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      trauma_level TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      address TEXT NOT NULL,
      icu_beds_total INTEGER NOT NULL,
      icu_beds_avail INTEGER NOT NULL,
      er_bays_total INTEGER NOT NULL,
      er_bays_avail INTEGER NOT NULL,
      ventilators_avail INTEGER NOT NULL,
      blood_o_neg INTEGER NOT NULL,
      blood_o_pos INTEGER NOT NULL,
      neuro_on_duty INTEGER NOT NULL DEFAULT 1,
      ortho_on_duty INTEGER NOT NULL DEFAULT 1,
      ct_ready INTEGER NOT NULL DEFAULT 1,
      ot_ready INTEGER NOT NULL DEFAULT 1,
      accepting_status TEXT NOT NULL DEFAULT 'ACCEPTING',
      phone TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ambulances (
      id TEXT PRIMARY KEY,
      call_sign TEXT NOT NULL,
      unit_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'AVAILABLE',
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      base_lat REAL NOT NULL,
      base_lng REAL NOT NULL,
      station_name TEXT NOT NULL,
      driver_name TEXT NOT NULL,
      emt_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      equipment_json TEXT NOT NULL,
      current_incident_id TEXT,
      eta_minutes REAL,
      speed_kmph REAL NOT NULL DEFAULT 54,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS incidents (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      client_packet_id TEXT UNIQUE,
      status TEXT NOT NULL,
      severity TEXT NOT NULL,
      priority_tier TEXT NOT NULL,
      triage_score INTEGER NOT NULL,
      crash_type TEXT NOT NULL,
      victims_count INTEGER NOT NULL DEFAULT 1,
      conscious_status TEXT NOT NULL,
      bleeding_status TEXT NOT NULL,
      trapped_status TEXT NOT NULL,
      airway_risk INTEGER NOT NULL DEFAULT 0,
      location_lat REAL NOT NULL,
      location_lng REAL NOT NULL,
      location_label TEXT NOT NULL,
      landmark TEXT,
      reported_by TEXT NOT NULL,
      reporter_phone TEXT,
      network_mode TEXT NOT NULL DEFAULT 'ONLINE',
      sms_packet TEXT,
      offline_queued_at TEXT,
      reported_at TEXT NOT NULL,
      triaged_at TEXT,
      dispatched_at TEXT,
      en_route_at TEXT,
      on_scene_at TEXT,
      hospital_matched_at TEXT,
      pre_alert_sent_at TEXT,
      pre_alert_ack_at TEXT,
      arrived_at TEXT,
      admitted_at TEXT,
      closed_at TEXT,
      golden_hour_deadline TEXT NOT NULL,
      platinum_hour_deadline TEXT NOT NULL,
      assigned_ambulance_id TEXT,
      assigned_hospital_id TEXT,
      reroute_count INTEGER NOT NULL DEFAULT 0,
      reroute_alert TEXT,
      closure_outcome TEXT,
      notes TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS incident_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      incident_id TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      message TEXT NOT NULL,
      payload_json TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS vitals_telemetry (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      incident_id TEXT NOT NULL,
      ambulance_id TEXT,
      hr INTEGER NOT NULL,
      spo2 INTEGER NOT NULL,
      bp_sys INTEGER NOT NULL,
      bp_dia INTEGER NOT NULL,
      gcs INTEGER NOT NULL,
      resp_rate INTEGER NOT NULL,
      shock_index REAL NOT NULL,
      triage_alert TEXT,
      interventions_json TEXT,
      recorded_at TEXT NOT NULL,
      FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS hospital_pre_alerts (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL,
      hospital_id TEXT NOT NULL,
      ambulance_id TEXT,
      status TEXT NOT NULL,
      assigned_bay TEXT,
      trauma_team_ready INTEGER NOT NULL DEFAULT 0,
      blood_reserved_units INTEGER NOT NULL DEFAULT 0,
      eta_minutes REAL,
      notes TEXT,
      created_at TEXT NOT NULL,
      ack_at TEXT,
      FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE,
      FOREIGN KEY (hospital_id) REFERENCES hospitals(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS admission_packets (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL UNIQUE,
      patient_temp_id TEXT NOT NULL,
      probable_age TEXT,
      probable_gender TEXT,
      blood_group_suspected TEXT,
      injuries_json TEXT NOT NULL,
      interventions_json TEXT NOT NULL,
      medicolegal_flag INTEGER NOT NULL DEFAULT 1,
      pre_registered INTEGER NOT NULL DEFAULT 1,
      er_mrn TEXT,
      created_at TEXT NOT NULL,
      admitted_at TEXT,
      FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS hospital_readiness_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hospital_id TEXT NOT NULL,
      field_name TEXT NOT NULL,
      previous_state TEXT NOT NULL,
      new_state TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (hospital_id) REFERENCES hospitals(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS hospital_transfers (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL,
      current_facility_id TEXT NOT NULL,
      receiving_facility_id TEXT NOT NULL,
      clinical_observations TEXT NOT NULL,
      transfer_reason TEXT NOT NULL,
      stabilization_checklist_json TEXT NOT NULL,
      transport_ready INTEGER NOT NULL DEFAULT 0,
      patient_unstable INTEGER NOT NULL DEFAULT 0,
      clinician_name TEXT NOT NULL,
      clinician_approved INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS scheme_preparations (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL,
      hospital_id TEXT NOT NULL,
      scheme_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      missing_docs_json TEXT NOT NULL,
      readiness_score INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'DRAFT_PREPARED',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS emergency_units (
      id TEXT PRIMARY KEY,
      call_sign TEXT NOT NULL,
      unit_role TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'STANDBY',
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      station_name TEXT NOT NULL,
      assigned_incident_id TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS incident_victims (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL,
      victim_label TEXT NOT NULL,
      age_estimate TEXT,
      gender_estimate TEXT,
      avpu TEXT DEFAULT 'V',
      bleeding TEXT DEFAULT 'MODERATE',
      triage_priority TEXT NOT NULL DEFAULT 'YELLOW_URGENT',
      assigned_ambulance_id TEXT,
      assigned_hospital_id TEXT,
      admission_status TEXT NOT NULL DEFAULT 'AT_SCENE',
      er_mrn TEXT,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS resource_escalations (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL,
      resource_category TEXT NOT NULL,
      resource_label TEXT NOT NULL,
      delivery_mode TEXT NOT NULL DEFAULT 'SIMULATED',
      status TEXT NOT NULL DEFAULT 'REQUESTED',
      assigned_unit_id TEXT,
      requested_by TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
    );
  `);

  const cols = db.prepare("PRAGMA table_info('incidents')").all().map((c) => c.name);
  if (!cols.includes('location_verified')) {
    db.exec('ALTER TABLE incidents ADD COLUMN location_verified INTEGER NOT NULL DEFAULT 1;');
  }
  if (!cols.includes('vehicle_category')) {
    db.exec('ALTER TABLE incidents ADD COLUMN vehicle_category TEXT;');
  }
  if (!cols.includes('reporter_ref')) {
    db.exec('ALTER TABLE incidents ADD COLUMN reporter_ref TEXT;');
  }
  if (!cols.includes('emt_triage_json')) {
    db.exec('ALTER TABLE incidents ADD COLUMN emt_triage_json TEXT;');
  }
  if (!cols.includes('mist_json')) {
    db.exec('ALTER TABLE incidents ADD COLUMN mist_json TEXT;');
  }
  if (!cols.includes('confirmed_blood_group')) {
    db.exec('ALTER TABLE incidents ADD COLUMN confirmed_blood_group TEXT;');
  }
  if (!cols.includes('imported_passport_hashes_json')) {
    db.exec("ALTER TABLE incidents ADD COLUMN imported_passport_hashes_json TEXT DEFAULT '[]';");
  }
  if (!cols.includes('acknowledged_at')) {
    db.exec('ALTER TABLE incidents ADD COLUMN acknowledged_at TEXT;');
  }
  if (!cols.includes('accepted_at')) {
    db.exec('ALTER TABLE incidents ADD COLUMN accepted_at TEXT;');
  }
  if (!cols.includes('transporting_at')) {
    db.exec('ALTER TABLE incidents ADD COLUMN transporting_at TEXT;');
  }
  if (!cols.includes('escalated_at')) {
    db.exec('ALTER TABLE incidents ADD COLUMN escalated_at TEXT;');
  }
  if (!cols.includes('escalation_reason')) {
    db.exec('ALTER TABLE incidents ADD COLUMN escalation_reason TEXT;');
  }
  if (!cols.includes('fire_extrication_notified')) {
    db.exec('ALTER TABLE incidents ADD COLUMN fire_extrication_notified INTEGER NOT NULL DEFAULT 0;');
  }
  if (!cols.includes('support_ambulance_id')) {
    db.exec('ALTER TABLE incidents ADD COLUMN support_ambulance_id TEXT;');
  }

  const hospCols = db.prepare("PRAGMA table_info('hospitals')").all().map((c) => c.name);
  if (!hospCols.includes('pm_rahat_covered')) {
    db.exec('ALTER TABLE hospitals ADD COLUMN pm_rahat_covered INTEGER NOT NULL DEFAULT 1;');
  }
  if (!hospCols.includes('trauma_surgeon_avail')) {
    db.exec('ALTER TABLE hospitals ADD COLUMN trauma_surgeon_avail INTEGER NOT NULL DEFAULT 1;');
  }
  if (!hospCols.includes('er_physician_avail')) {
    db.exec('ALTER TABLE hospitals ADD COLUMN er_physician_avail INTEGER NOT NULL DEFAULT 1;');
  }
  if (!hospCols.includes('blood_bank_status')) {
    db.exec("ALTER TABLE hospitals ADD COLUMN blood_bank_status TEXT NOT NULL DEFAULT 'AVAILABLE';");
  }
  if (!hospCols.includes('oxygen_avail')) {
    db.exec('ALTER TABLE hospitals ADD COLUMN oxygen_avail INTEGER NOT NULL DEFAULT 1;');
  }
  if (!hospCols.includes('heartbeat_interval_sec')) {
    db.exec('ALTER TABLE hospitals ADD COLUMN heartbeat_interval_sec INTEGER NOT NULL DEFAULT 60;');
  }
  if (!hospCols.includes('last_heartbeat_at')) {
    db.exec('ALTER TABLE hospitals ADD COLUMN last_heartbeat_at TEXT;');
    db.prepare('UPDATE hospitals SET last_heartbeat_at = COALESCE(last_heartbeat_at, updated_at)').run();
  }

  const ambCols = db.prepare("PRAGMA table_info('ambulances')").all().map((c) => c.name);
  if (!ambCols.includes('shift_status')) {
    db.exec("ALTER TABLE ambulances ADD COLUMN shift_status TEXT NOT NULL DEFAULT 'ON_DUTY';");
  }

  const vitCols = db.prepare("PRAGMA table_info('vitals_telemetry')").all().map((c) => c.name);
  if (!vitCols.includes('temperature_c')) {
    db.exec('ALTER TABLE vitals_telemetry ADD COLUMN temperature_c REAL;');
  }
}

export function seedInitialData(forceReset = false) {
  if (forceReset) {
    db.exec(`
      DELETE FROM resource_escalations;
      DELETE FROM incident_victims;
      DELETE FROM emergency_units;
      DELETE FROM scheme_preparations;
      DELETE FROM hospital_transfers;
      DELETE FROM hospital_readiness_logs;
      DELETE FROM admission_packets;
      DELETE FROM hospital_pre_alerts;
      DELETE FROM vitals_telemetry;
      DELETE FROM incident_events;
      DELETE FROM incidents;
      DELETE FROM ambulances;
      DELETE FROM hospitals;
    `);
  }

  const hospCount = db.prepare('SELECT COUNT(*) as c FROM hospitals').get().c;
  const now = new Date();
  const iso = now.toISOString();

  if (hospCount === 0) {
    const insertHospital = db.prepare(`
      INSERT INTO hospitals (
        id, name, code, trauma_level, lat, lng, address,
        icu_beds_total, icu_beds_avail, er_bays_total, er_bays_avail,
        ventilators_avail, blood_o_neg, blood_o_pos,
        neuro_on_duty, ortho_on_duty, ct_ready, ot_ready,
        accepting_status, phone, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    // Fictional Madurai-area demonstration hospitals (diverse trauma levels & readiness states)
    const hospitals = [
      [
        'hosp-mdu-grh',
        'Madurai Rajaji Trauma Wing (Demo)',
        'MDU-GRH',
        'LEVEL_1',
        9.9296,
        78.1286,
        'Panagal Road, Goripalayam, Madurai (Demo Data)',
        24, 5, 16, 4, 6, 8, 18, 1, 1, 1, 1, 'ACCEPTING', '+91-452-253-0001', iso,
      ],
      [
        'hosp-mdu-apex',
        'Meenakshi Mission Neuro & Trauma (Demo)',
        'MDU-MMH',
        'LEVEL_1',
        9.9478,
        78.1512,
        'Lake Area, Mattuthavani Ring Rd, Madurai (Demo Data)',
        20, 4, 14, 4, 5, 6, 15, 1, 1, 1, 1, 'ACCEPTING', '+91-452-258-0002', iso,
      ],
      [
        'hosp-mdu-vel',
        'Velammal Trauma & Cardiac Hub (Demo)',
        'MDU-VEL',
        'LEVEL_2',
        9.8935,
        78.1462,
        'Anuppanadi Ring Road, Madurai (Demo Data)',
        16, 5, 10, 4, 4, 4, 11, 0, 1, 1, 1, 'ACCEPTING', '+91-452-251-0003', iso,
      ],
      [
        'hosp-mdu-vaigai',
        'Vaigai Speciality Emergency Centre (Demo)',
        'MDU-VAI',
        'LEVEL_2',
        9.9362,
        78.1425,
        'KK Nagar Main Rd, Madurai (Demo Data)',
        12, 1, 8, 2, 2, 3, 8, 1, 1, 1, 1, 'CRITICAL_LOAD', '+91-452-254-0004', iso,
      ],
      [
        'hosp-mdu-thm',
        'Thirumangalam Highway Trauma Unit (Demo)',
        'MDU-THM',
        'LEVEL_3',
        9.8780,
        78.0620,
        'NH-44 Bypass, Thirumangalam, Madurai (Demo Data)',
        6, 2, 6, 3, 2, 2, 5, 0, 1, 1, 0, 'ACCEPTING', '+91-452-257-0005', iso,
      ],
      [
        'hosp-mdu-arp',
        'Arapalayam Metro Trauma Clinic (Demo)',
        'MDU-ARP',
        'LEVEL_3',
        9.9265,
        78.0972,
        'Arapalayam Cross Rd, Madurai (Demo Data)',
        6, 2, 5, 2, 1, 1, 4, 0, 1, 0, 0, 'ACCEPTING', '+91-452-256-0006', iso,
      ],
    ];

    for (const h of hospitals) {
      insertHospital.run(...h);
    }
    db.prepare('UPDATE hospitals SET last_heartbeat_at = ?').run(iso);
  }

  const ambCount = db.prepare('SELECT COUNT(*) as c FROM ambulances').get().c;
  if (ambCount === 0) {
    const insertAmb = db.prepare(`
      INSERT INTO ambulances (
        id, call_sign, unit_type, status, lat, lng, base_lat, base_lng,
        station_name, driver_name, emt_name, phone, equipment_json,
        current_incident_id, eta_minutes, speed_kmph, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const ambulances = [
      [
        'amb-mdu-101',
        'SETU-ICU-101',
        'TRAUMA_ICU',
        'AVAILABLE',
        9.9445,
        78.1460,
        9.9445,
        78.1460,
        'Mattuthavani Ring Rd Post, Madurai',
        'Karthik Raja',
        'Dr. Kavya Sundaram (EMT-P)',
        '+91-98421-10101',
        JSON.stringify(['Ventilator', 'Defibrillator', 'Hydraulic Extrication', 'O2 Manifold', 'FAST Ultrasound']),
        null,
        null,
        58,
        iso,
      ],
      [
        'amb-mdu-102',
        'SETU-ALS-102',
        'ALS',
        'AVAILABLE',
        9.9230,
        78.1180,
        9.9230,
        78.1180,
        'Periyar / Goripalayam Hub, Madurai',
        'Senthil Kumar',
        'Arun Prakash (EMT-P)',
        '+91-98421-10102',
        JSON.stringify(['Defibrillator', 'C-Spine Kit', 'IV Infusion Pump', 'O2 Cylinder', 'Suction']),
        null,
        null,
        52,
        iso,
      ],
      [
        'amb-mdu-103',
        'SETU-BLS-103',
        'BLS',
        'AVAILABLE',
        9.8890,
        78.0780,
        9.8890,
        78.0780,
        'Thirumangalam NH-44 Toll Post, Madurai',
        'Muruganandam P',
        'Divya Bharathi (EMT-B)',
        '+91-98421-10103',
        JSON.stringify(['Trauma Dressing', 'Splints', 'AED', 'O2 Cylinder', 'Spine Board']),
        null,
        null,
        48,
        iso,
      ],
      [
        'amb-mdu-104',
        'SETU-ALS-104',
        'ALS',
        'AVAILABLE',
        9.9680,
        78.0840,
        9.9680,
        78.0840,
        'Samayanallur NH-44 North Post, Madurai',
        'Vigneshwaran S',
        'Nandhini R (EMT-P)',
        '+91-98421-10104',
        JSON.stringify(['Defibrillator', 'C-Spine Kit', 'IV Crystalloids', 'O2 Manifold']),
        null,
        null,
        54,
        iso,
      ],
      [
        'amb-mdu-105',
        'SETU-ICU-105',
        'TRAUMA_ICU',
        'AVAILABLE',
        9.9110,
        78.1490,
        9.9110,
        78.1490,
        'Teppakulam / Ring Rd East Hub, Madurai',
        'Balamurugan M',
        'Dr. Praveen Kumar (EMT-P)',
        '+91-98421-10105',
        JSON.stringify(['Ventilator', 'Defibrillator', 'Blood Cooler (O-)', 'FAST Ultrasound']),
        null,
        null,
        56,
        iso,
      ],
    ];

    for (const a of ambulances) {
      insertAmb.run(...a);
    }
  }

  const euCount = db.prepare('SELECT COUNT(*) as c FROM emergency_units').get().c;
  if (euCount === 0) {
    const insertEu = db.prepare(`
      INSERT INTO emergency_units (id, call_sign, unit_role, status, lat, lng, station_name, assigned_incident_id, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertEu.run('eu-fire-01', 'FIRE-EXT-01', 'FIRE_EXTRICATION', 'STANDBY', 9.9340, 78.1330, 'Tallakulam Fire & Extrication Station, Madurai', null, iso);
    insertEu.run('eu-traf-02', 'TRAFFIC-GC-02', 'GREEN_CORRIDOR', 'STANDBY', 9.9210, 78.1150, 'Periyar Traffic Green Corridor Escort', null, iso);
    insertEu.run('eu-fire-03', 'RESCUE-HVY-03', 'FIRE_EXTRICATION', 'STANDBY', 9.8950, 78.0820, 'Kappalur NH-44 Heavy Rescue Unit', null, iso);
    insertEu.run('eu-med-04', 'MED-SUP-04', 'MEDICAL_SUPPORT', 'STANDBY', 9.9390, 78.1410, 'KK Nagar Rapid Medical & Blood Courier', null, iso);
  }

  const incCount = db.prepare('SELECT COUNT(*) as c FROM incidents').get().c;
  if (incCount === 0) {
    const insertEvent = db.prepare(`
      INSERT INTO incident_events (incident_id, from_status, to_status, actor_role, actor_name, message, payload_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insVictim = db.prepare(`
      INSERT INTO incident_victims (
        id, incident_id, victim_label, age_estimate, gender_estimate,
        avpu, bleeding, triage_priority, assigned_ambulance_id, assigned_hospital_id, admission_status, er_mrn,
        notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insAdm = db.prepare(`
      INSERT INTO admission_packets (
        id, incident_id, patient_temp_id, probable_age, probable_gender,
        blood_group_suspected, injuries_json, interventions_json,
        medicolegal_flag, pre_registered, er_mrn, created_at, admitted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)
    `);

    // ACTIVE INCIDENT 1: Critical multi-victim highway rollover near Mattuthavani Ring Rd (EN ROUTE)
    const r1 = new Date(now.getTime() - 4 * 60 * 1000);
    db.prepare(`
      INSERT INTO incidents (
        id, code, client_packet_id, status, severity, priority_tier, triage_score,
        crash_type, vehicle_category, victims_count, conscious_status, bleeding_status, trapped_status, airway_risk,
        location_lat, location_lng, location_label, landmark,
        reported_by, reporter_ref, reporter_phone, network_mode, sms_packet,
        reported_at, triaged_at, acknowledged_at, dispatched_at, accepted_at, en_route_at,
        golden_hour_deadline, platinum_hour_deadline,
        assigned_ambulance_id, notes, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'inc-demo-001', 'GH-2026-101', 'pkt-mdu-101', 'AMBULANCE_EN_ROUTE', 'CRITICAL', 'PLATINUM_CRITICAL', 94,
      'HIGHWAY_ROLLOVER', 'FOUR_WHEELER', 2, 'UNCONSCIOUS', 'SEVERE', 'TRAPPED', 1,
      9.9412, 78.1445, 'Mattuthavani — Melur Ring Road Merge (Demo)', 'Opposite Mattuthavani Bus Terminus Flyover',
      'Suresh Babu (Good Samaritan)', 'GS-2026-101', '+91-98421-30101', 'ONLINE', 'S112|MDU101|9.9412,78.1445|4W|2|C',
      r1.toISOString(), new Date(r1.getTime() + 18000).toISOString(), new Date(r1.getTime() + 25000).toISOString(),
      new Date(r1.getTime() + 45000).toISOString(), new Date(r1.getTime() + 62000).toISOString(), new Date(r1.getTime() + 75000).toISOString(),
      new Date(r1.getTime() + 3600000).toISOString(), new Date(r1.getTime() + 600000).toISOString(),
      'amb-mdu-101', 'Car rollover at Ring Road junction; primary victim unconscious & trapped.', iso
    );
    db.prepare("UPDATE ambulances SET status = 'EN_ROUTE', lat = 9.9428, lng = 78.1452, current_incident_id = 'inc-demo-001', eta_minutes = 1.4, updated_at = ? WHERE id = 'amb-mdu-101'").run(iso);
    insertEvent.run('inc-demo-001', null, 'CRASH_REPORTED', 'CITIZEN', 'Suresh Babu', 'Crash reported at Mattuthavani Ring Road (Demo).', null, r1.toISOString());
    insertEvent.run('inc-demo-001', 'DISPATCH', 'AMBULANCE_EN_ROUTE', 'AMBULANCE', 'Dr. Kavya Sundaram (SETU-ICU-101)', 'Unit rolling en route — ETA 1.4 min.', null, new Date(r1.getTime() + 75000).toISOString());
    insAdm.run('adm-mdu-101', 'inc-demo-001', 'TEMP-MDU-101A', '30-35 yrs', 'Male', 'O- Emergency Reserve Recommended', JSON.stringify(['Suspected TBI', 'Femoral Hemorrhage']), JSON.stringify(['Extrication Kit Dispatched']), null, iso, null);
    insVictim.run('vic-mdu-101a', 'inc-demo-001', 'Victim #1 (Driver)', '32 yrs', 'Male', 'U', 'SEVERE', 'RED_IMMEDIATE', 'amb-mdu-101', null, 'AT_SCENE', null, 'Unconscious, trapped in cabin.', iso, iso);
    insVictim.run('vic-mdu-101b', 'inc-demo-001', 'Victim #2 (Passenger)', '27 yrs', 'Female', 'A', 'MINOR', 'YELLOW_URGENT', null, null, 'AT_SCENE', null, 'Alert with forearm fracture; needs secondary transport.', iso, iso);

    // ACTIVE INCIDENT 2: Fresh Two-Wheeler Crash at Arapalayam (TRIAGE — ready for dispatch!)
    const r2 = new Date(now.getTime() - 2 * 60 * 1000);
    db.prepare(`
      INSERT INTO incidents (
        id, code, client_packet_id, status, severity, priority_tier, triage_score,
        crash_type, vehicle_category, victims_count, conscious_status, bleeding_status, trapped_status, airway_risk,
        location_lat, location_lng, location_label, landmark,
        reported_by, reporter_ref, network_mode, sms_packet,
        reported_at, triaged_at, acknowledged_at, golden_hour_deadline, platinum_hour_deadline, notes, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'inc-demo-102', 'GH-2026-102', 'pkt-mdu-102', 'TRIAGE', 'HIGH', 'GOLD_URGENT', 72,
      'TWO_WHEELER', 'TWO_WHEELER', 1, 'UNCERTAIN', 'MODERATE', 'NOT_TRAPPED', 0,
      9.9242, 78.1018, 'Arapalayam Bus Stand Junction, Madurai (Demo)', 'Near Vaigai South Bank Bridge',
      'Meena Kumari (Bystander)', 'GS-2026-102', 'ONLINE', 'S112|MDU102|9.9242,78.1018|2W|1|H',
      r2.toISOString(), new Date(r2.getTime() + 14000).toISOString(), new Date(r2.getTime() + 20000).toISOString(),
      new Date(r2.getTime() + 3600000).toISOString(), new Date(r2.getTime() + 600000).toISOString(),
      'Two-wheeler skid at bridge approach; rider disoriented.', iso
    );
    insertEvent.run('inc-demo-102', null, 'TRIAGE', 'ORCHESTRATOR', 'SETU 112 Triage', 'Two-wheeler crash triaged (Score 72/100) awaiting dispatch.', null, r2.toISOString());
    insAdm.run('adm-mdu-102', 'inc-demo-102', 'TEMP-MDU-102A', '24 yrs', 'Male', 'Pending Crossmatch', JSON.stringify(['Clavicle / Limb Trauma']), JSON.stringify(['First Aid Advised']), null, iso, null);
    insVictim.run('vic-mdu-102a', 'inc-demo-102', 'Victim #1 (Rider)', '24 yrs', 'Male', 'V', 'MODERATE', 'YELLOW_URGENT', null, null, 'AT_SCENE', null, 'Disoriented, moderate extremity bleeding.', iso, iso);

    // ACTIVE INCIDENT 3: Pedestrian Strike at Goripalayam (ER_PRE_ALERT to MDU-GRH, transporting!)
    const r3 = new Date(now.getTime() - 9 * 60 * 1000);
    db.prepare(`
      INSERT INTO incidents (
        id, code, client_packet_id, status, severity, priority_tier, triage_score,
        crash_type, vehicle_category, victims_count, conscious_status, bleeding_status, trapped_status, airway_risk,
        location_lat, location_lng, location_label, landmark,
        reported_by, reporter_ref, network_mode, sms_packet,
        reported_at, triaged_at, acknowledged_at, dispatched_at, accepted_at, en_route_at, on_scene_at, transporting_at, hospital_matched_at, pre_alert_sent_at,
        golden_hour_deadline, platinum_hour_deadline, assigned_ambulance_id, assigned_hospital_id, notes, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'inc-demo-103', 'GH-2026-103', 'pkt-mdu-103', 'ER_PRE_ALERT', 'CRITICAL', 'PLATINUM_CRITICAL', 88,
      'PEDESTRIAN', 'PEDESTRIAN', 1, 'UNCONSCIOUS', 'SEVERE', 'NOT_TRAPPED', 1,
      9.9315, 78.1248, 'Goripalayam Junction, Madurai (Demo)', 'Near Albert Victor Bridge North',
      'Traffic Constable 412', 'GS-2026-103', 'ONLINE', 'S112|MDU103|9.9315,78.1248|PD|1|C',
      r3.toISOString(), new Date(r3.getTime() + 15000).toISOString(), new Date(r3.getTime() + 22000).toISOString(),
      new Date(r3.getTime() + 42000).toISOString(), new Date(r3.getTime() + 58000).toISOString(), new Date(r3.getTime() + 70000).toISOString(),
      new Date(r3.getTime() + 240000).toISOString(), new Date(r3.getTime() + 420000).toISOString(), new Date(r3.getTime() + 360000).toISOString(), new Date(r3.getTime() + 370000).toISOString(),
      new Date(r3.getTime() + 3600000).toISOString(), new Date(r3.getTime() + 600000).toISOString(),
      'amb-mdu-102', 'hosp-mdu-grh', 'Pedestrian hit by speeding van; GCS 7, Shock Index 1.38, pre-alert sent to MDU-GRH.', iso
    );
    db.prepare("UPDATE ambulances SET status = 'TRANSPORTING', lat = 9.9278, lng = 78.1255, current_incident_id = 'inc-demo-103', eta_minutes = 1.1, updated_at = ? WHERE id = 'amb-mdu-102'").run(iso);
    db.prepare("INSERT INTO hospital_pre_alerts (id, incident_id, hospital_id, ambulance_id, status, blood_reserved_units, eta_minutes, notes, created_at) VALUES ('pa-mdu-103', 'inc-demo-103', 'hosp-mdu-grh', 'amb-mdu-102', 'SENT', 2, 1.1, 'Critical Pedestrian TBI + Hemorrhage', ?)").run(iso);
    db.prepare("INSERT INTO vitals_telemetry (incident_id, ambulance_id, hr, spo2, bp_sys, bp_dia, gcs, resp_rate, temperature_c, shock_index, triage_alert, interventions_json, recorded_at) VALUES ('inc-demo-103', 'amb-mdu-102', 124, 88, 90, 56, 7, 24, 36.4, 1.38, 'CRITICAL SHOCK INDEX ALERT (SI >= 1.2) | HYPOXIA WARNING (SpO2 < 90%)', ?, ?)").run(JSON.stringify(['C-Spine Collar', 'O2 Non-Rebreather 15L/m', 'IV Crystalloid 500ml']), iso);
    insertEvent.run('inc-demo-103', 'HOSPITAL_MATCHING', 'ER_PRE_ALERT', 'ORCHESTRATOR', 'SETU 112 Matcher', 'Matched Madurai Rajaji Trauma Wing (MDU-GRH) & transmitted ER Pre-Alert.', null, new Date(r3.getTime() + 370000).toISOString());
    insAdm.run('adm-mdu-103', 'inc-demo-103', 'TEMP-MDU-103A', '42 yrs', 'Male', 'O- Crossmatch Requested', JSON.stringify(['Severe TBI', 'Thoracic Contusion']), JSON.stringify(['C-Spine Collar', 'O2 15L/m', 'IV Crystalloid']), null, iso, null);
    insVictim.run('vic-mdu-103a', 'inc-demo-103', 'Victim #1 (Pedestrian)', '42 yrs', 'Male', 'P', 'SEVERE', 'RED_IMMEDIATE', 'amb-mdu-102', 'hosp-mdu-grh', 'EN_ROUTE', null, 'Transporting to MDU-GRH; SI 1.38.', iso, iso);

    // HISTORICAL CLOSED RESPONSE RECORDS (for realistic Bottleneck Analytics & Compliance metrics)
    const h1 = new Date(now.getTime() - 180 * 60 * 1000); // 3 hours ago
    db.prepare(`
      INSERT INTO incidents (
        id, code, client_packet_id, status, severity, priority_tier, triage_score,
        crash_type, vehicle_category, victims_count, conscious_status, bleeding_status, trapped_status, airway_risk,
        location_lat, location_lng, location_label, reported_by, reporter_ref, network_mode,
        reported_at, triaged_at, acknowledged_at, dispatched_at, accepted_at, en_route_at, on_scene_at, transporting_at, hospital_matched_at, pre_alert_sent_at, pre_alert_ack_at, arrived_at, admitted_at, closed_at,
        golden_hour_deadline, platinum_hour_deadline, assigned_hospital_id, closure_outcome, updated_at
      ) VALUES (?, ?, ?, 'CASE_CLOSURE', 'HIGH', 'GOLD_URGENT', 74, 'FOUR_WHEELER', 'FOUR_WHEELER', 1, 'CONSCIOUS', 'MODERATE', 'NOT_TRAPPED', 0, 9.9080, 78.1380, 'Anuppanadi Ring Road (Historical Demo)', 'Bystander', 'GS-HIST-098', 'ONLINE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'hosp-mdu-vel', 'STABILIZED_IN_TRAUMA_ICU', ?)
    `).run(
      'inc-hist-098', 'GH-2026-098', 'pkt-hist-098',
      h1.toISOString(),
      new Date(h1.getTime() + 18000).toISOString(),
      new Date(h1.getTime() + 25000).toISOString(),
      new Date(h1.getTime() + 55000).toISOString(),
      new Date(h1.getTime() + 75000).toISOString(),
      new Date(h1.getTime() + 85000).toISOString(),
      new Date(h1.getTime() + 420000).toISOString(),
      new Date(h1.getTime() + 660000).toISOString(),
      new Date(h1.getTime() + 540000).toISOString(),
      new Date(h1.getTime() + 550000).toISOString(),
      new Date(h1.getTime() + 610000).toISOString(),
      new Date(h1.getTime() + 1320000).toISOString(),
      new Date(h1.getTime() + 1440000).toISOString(),
      new Date(h1.getTime() + 1620000).toISOString(),
      new Date(h1.getTime() + 3600000).toISOString(),
      new Date(h1.getTime() + 600000).toISOString(),
      iso
    );
    insAdm.run('adm-hist-098', 'inc-hist-098', 'TEMP-MDU-098A', '36 yrs', 'Male', 'B+ (Confirmed)', JSON.stringify(['Lower Limb Fracture']), JSON.stringify(['Splint', 'IV Fluids']), 'ER-MDUVEL-44102', h1.toISOString(), new Date(h1.getTime() + 1440000).toISOString());
    insVictim.run('vic-hist-098a', 'inc-hist-098', 'Victim #1', '36 yrs', 'Male', 'A', 'MODERATE', 'YELLOW_URGENT', null, 'hosp-mdu-vel', 'ADMITTED', 'ER-MDUVEL-44102', 'Admitted within 24 min (Golden Hour compliant).', iso, iso);

    const h2 = new Date(now.getTime() - 300 * 60 * 1000); // 5 hours ago
    db.prepare(`
      INSERT INTO incidents (
        id, code, client_packet_id, status, severity, priority_tier, triage_score,
        crash_type, vehicle_category, victims_count, conscious_status, bleeding_status, trapped_status, airway_risk,
        location_lat, location_lng, location_label, reported_by, reporter_ref, network_mode,
        reported_at, triaged_at, acknowledged_at, dispatched_at, accepted_at, en_route_at, on_scene_at, transporting_at, hospital_matched_at, pre_alert_sent_at, pre_alert_ack_at, arrived_at, admitted_at, closed_at,
        golden_hour_deadline, platinum_hour_deadline, assigned_hospital_id, reroute_count, closure_outcome, updated_at
      ) VALUES (?, ?, ?, 'CASE_CLOSURE', 'CRITICAL', 'PLATINUM_CRITICAL', 90, 'HEAVY_VEHICLE', 'HEAVY_VEHICLE', 2, 'UNCONSCIOUS', 'SEVERE', 'TRAPPED', 1, 9.8920, 78.0810, 'Kappalur NH-44 Bypass (Historical Demo)', 'Highway Patrol', 'GS-HIST-099', 'OFFLINE_SMS', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'hosp-mdu-apex', 1, 'TRANSFERRED_TO_EMERGENCY_OT', ?)
    `).run(
      'inc-hist-099', 'GH-2026-099', 'pkt-hist-099',
      h2.toISOString(),
      new Date(h2.getTime() + 20000).toISOString(),
      new Date(h2.getTime() + 30000).toISOString(),
      new Date(h2.getTime() + 68000).toISOString(),
      new Date(h2.getTime() + 92000).toISOString(),
      new Date(h2.getTime() + 100000).toISOString(),
      new Date(h2.getTime() + 510000).toISOString(),
      new Date(h2.getTime() + 840000).toISOString(),
      new Date(h2.getTime() + 720000).toISOString(),
      new Date(h2.getTime() + 730000).toISOString(),
      new Date(h2.getTime() + 805000).toISOString(),
      new Date(h2.getTime() + 1740000).toISOString(),
      new Date(h2.getTime() + 1860000).toISOString(),
      new Date(h2.getTime() + 2100000).toISOString(),
      new Date(h2.getTime() + 3600000).toISOString(),
      new Date(h2.getTime() + 600000).toISOString(),
      iso
    );
    insAdm.run('adm-hist-099', 'inc-hist-099', 'TEMP-MDU-099A', '45 yrs', 'Male', 'O- (Confirmed)', JSON.stringify(['Polytrauma', 'Hemothorax']), JSON.stringify(['Intubation', 'O- Blood']), 'ER-MDUMMH-78219', h2.toISOString(), new Date(h2.getTime() + 1860000).toISOString());
    insVictim.run('vic-hist-099a', 'inc-hist-099', 'Victim #1', '45 yrs', 'Male', 'U', 'SEVERE', 'RED_IMMEDIATE', null, 'hosp-mdu-apex', 'ADMITTED', 'ER-MDUMMH-78219', 'Synced via 2G SMS; admitted in 31 min.', iso, iso);
    insVictim.run('vic-hist-099b', 'inc-hist-099', 'Victim #2', '38 yrs', 'Male', 'A', 'MODERATE', 'YELLOW_URGENT', null, 'hosp-mdu-grh', 'ADMITTED', 'ER-MDUGRH-78220', 'Secondary unit transport.', iso, iso);
  }

  // Backfill victim rows for any existing incident from prior schema versions
  const orphanIncidents = db.prepare('SELECT * FROM incidents').all();
  for (const inc of orphanIncidents) {
    const vc = db.prepare('SELECT COUNT(*) as c FROM incident_victims WHERE incident_id = ?').get(inc.id).c;
    if (vc === 0) {
      const ins = db.prepare(`
        INSERT INTO incident_victims (
          id, incident_id, victim_label, avpu, bleeding, triage_priority,
          assigned_ambulance_id, admission_status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (let i = 1; i <= Math.max(1, inc.victims_count || 1); i++) {
        ins.run(
          `vic-bf-${inc.id}-${i}`,
          inc.id,
          `Victim #${i}`,
          i === 1 && inc.conscious_status === 'UNCONSCIOUS' ? 'U' : 'V',
          i === 1 ? (inc.bleeding_status || 'MODERATE') : 'MINOR',
          i === 1 && inc.severity === 'CRITICAL' ? 'RED_IMMEDIATE' : 'YELLOW_URGENT',
          i === 1 ? inc.assigned_ambulance_id : null,
          'AT_SCENE',
          iso,
          iso
        );
      }
    }
  }
}

initSchema();
seedInitialData(false);
