// IndexedDB-backed offline store for critical incident & vitals outbox + Trauma Passports.
// Browser localStorage is used strictly for non-critical UI preferences.

const DB_NAME = 'prana_offline_db';
const DB_VERSION = 2;
const STORE_INCIDENTS = 'incident_outbox';
const STORE_VITALS = 'vitals_outbox';
const STORE_PASSPORTS = 'trauma_passports';
const STORE_UPDATES = 'pending_updates';
const PREF_KEY = 'prana_ui_preferences_v1';

export function buildCompressedSmsPacket(payload) {
  const sev =
    payload.conscious_status === 'UNCONSCIOUS' ||
    payload.bleeding_status === 'SEVERE' ||
    payload.trapped_status === 'TRAPPED'
      ? 'CRIT'
      : 'HIGH';
  const con =
    payload.conscious_status === 'UNCONSCIOUS'
      ? 'UNC'
      : payload.conscious_status === 'UNCERTAIN'
        ? 'UNK'
        : 'CON';
  const bld =
    payload.bleeding_status === 'SEVERE'
      ? 'SB'
      : payload.bleeding_status === 'MODERATE'
        ? 'MB'
        : 'NB';
  const trp = payload.trapped_status === 'TRAPPED' ? 'TRP' : 'CLR';
  const pktId = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `GH1|${Number(payload.location_lat).toFixed(4)}|${Number(payload.location_lng).toFixed(4)}|${sev}|V${payload.victims_count || 1}|${con}|${bld}|${trp}|${pktId}`;
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_INCIDENTS)) {
        db.createObjectStore(STORE_INCIDENTS, { keyPath: 'client_packet_id' });
      }
      if (!db.objectStoreNames.contains(STORE_VITALS)) {
        db.createObjectStore(STORE_VITALS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PASSPORTS)) {
        db.createObjectStore(STORE_PASSPORTS, { keyPath: 'incident_id' });
      }
      if (!db.objectStoreNames.contains(STORE_UPDATES)) {
        db.createObjectStore(STORE_UPDATES, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAll(storeName) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(storeName, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve(value);
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(storeName, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbClear(storeName) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getIncidentOutbox() {
  try {
    return await idbGetAll(STORE_INCIDENTS);
  } catch {
    return [];
  }
}

export async function queueOfflineIncident(payload) {
  const packet = {
    ...payload,
    client_packet_id: payload.client_packet_id || `pkt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sms_packet: payload.sms_packet || buildCompressedSmsPacket(payload),
    offline_queued_at: new Date().toISOString(),
    network_mode: 'OFFLINE_SMS',
  };
  await idbPut(STORE_INCIDENTS, packet);
  return packet;
}

export async function removeIncidentFromOutbox(clientPacketId) {
  await idbDelete(STORE_INCIDENTS, clientPacketId);
  return getIncidentOutbox();
}

export async function getVitalsOutbox() {
  try {
    return await idbGetAll(STORE_VITALS);
  } catch {
    return [];
  }
}

export async function queueOfflineVitals(incidentId, vitalsPayload) {
  const entry = {
    id: `vot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    incidentId,
    payload: { ...vitalsPayload, queued_offline_at: new Date().toISOString() },
  };
  await idbPut(STORE_VITALS, entry);
  return getVitalsOutbox();
}

export async function clearVitalsOutboxForIncident(incidentId) {
  const all = await getVitalsOutbox();
  for (const item of all) {
    if (item.incidentId === incidentId) {
      await idbDelete(STORE_VITALS, item.id);
    }
  }
  return getVitalsOutbox();
}

export async function cacheTraumaPassport(passport) {
  try {
    await idbPut(STORE_PASSPORTS, passport);
  } catch {
    // ignore storage errors
  }
}

export async function getPendingUpdates() {
  try {
    return await idbGetAll(STORE_UPDATES);
  } catch {
    return [];
  }
}

export async function queueOfflineUpdate(type, incidentId, payload) {
  const entry = {
    id: `upd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    incidentId,
    payload,
    queued_at: new Date().toISOString(),
  };
  await idbPut(STORE_UPDATES, entry);
  return getPendingUpdates();
}

export async function removePendingUpdate(id) {
  await idbDelete(STORE_UPDATES, id);
  return getPendingUpdates();
}

export async function clearOutboxes() {
  await Promise.all([
    idbClear(STORE_INCIDENTS),
    idbClear(STORE_VITALS),
    idbClear(STORE_PASSPORTS),
    idbClear(STORE_UPDATES),
  ]);
}

// Non-critical user preferences in localStorage
export function loadUiPreferences() {
  try {
    return JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
  } catch {
    return {};
  }
}

export function saveUiPreferences(patch) {
  try {
    const next = { ...loadUiPreferences(), ...patch };
    localStorage.setItem(PREF_KEY, JSON.stringify(next));
    return next;
  } catch {
    return {};
  }
}
