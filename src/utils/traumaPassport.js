import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { cacheTraumaPassport } from './offlineQueue.js';

// Deterministic integrity digest (SHA-256 via Web Crypto with synchronous FNV-1a fallback)
async function computeIntegrityHash(canonicalString) {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const encoded = new TextEncoder().encode(`SETU112-QR-V2:${canonicalString}`);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .slice(0, 12)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // fall through
    }
  }
  let h = 2166136261;
  for (let i = 0; i < canonicalString.length; i++) {
    h ^= canonicalString.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv-${(h >>> 0).toString(16).padStart(8, '0')}`;
}

async function encryptProtectedRecord(jsonText) {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const keyMaterial = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode('SETU112-LOCAL-PROTECTED-STORE-KEY')
      );
      const cryptoKey = await crypto.subtle.importKey('raw', keyMaterial, { name: 'AES-GCM' }, false, ['encrypt']);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const cipher = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        cryptoKey,
        new TextEncoder().encode(jsonText)
      );
      return {
        alg: 'AES-GCM-256',
        iv: Array.from(iv),
        ct: Array.from(new Uint8Array(cipher)),
      };
    } catch {
      // fallback
    }
  }
  return { alg: 'B64-OBFUSCATED', data: btoa(unescape(encodeURIComponent(jsonText))) };
}

export async function buildTraumaPassportPayload(incident) {
  if (!incident) return null;
  const v = incident.latest_vitals;
  const emt = incident.emt_triage;

  // Strictly PHI-free de-identified clinical summary (no patient name, phone, or ID numbers)
  const core = {
    schema_version: '2.0',
    proto: 'SETU112-TRAUMA-PASSPORT',
    incident_id: incident.id,
    code: incident.code,
    crash_timestamp: incident.reported_at,
    location: {
      lat: Number(Number(incident.location_lat).toFixed(4)),
      lng: Number(Number(incident.location_lng).toFixed(4)),
      label: incident.location_label,
    },
    vehicle_type: incident.vehicle_category || incident.crash_type,
    victim_count: incident.victims_count || 1,
    avpu: emt?.avpu || (incident.conscious_status === 'UNCONSCIOUS' ? 'U' : 'V'),
    airway_breathing: {
      airway: emt?.airway || (incident.airway_risk ? 'COMPROMISED' : 'UNKNOWN'),
      breathing: emt?.breathing || 'UNKNOWN',
    },
    bleeding: emt?.bleeding || incident.bleeding_status || 'UNKNOWN',
    vitals: v
      ? {
          hr: v.hr,
          bp: `${v.bp_sys}/${v.bp_dia}`,
          spo2: v.spo2,
          rr: v.resp_rate,
          temp_c: v.temperature_c ?? null,
          shock_index: v.shock_index,
        }
      : null,
    mist: incident.mist_report
      ? {
          M: incident.mist_report.M,
          I: incident.mist_report.I,
          S: incident.mist_report.S,
          T: incident.mist_report.T,
        }
      : null,
    ambulance_id: incident.assigned_ambulance?.call_sign || incident.assigned_ambulance_id || 'UNASSIGNED',
    nonce: Math.random().toString(36).slice(2, 8),
  };

  const integrity_hash = await computeIntegrityHash(JSON.stringify(core));
  const payload = { ...core, integrity_hash };

  // Store encrypted protected record in IndexedDB
  const encrypted = await encryptProtectedRecord(JSON.stringify(payload));
  await cacheTraumaPassport({
    incident_id: incident.id,
    code: incident.code,
    integrity_hash,
    protected_blob: encrypted,
    cached_at: new Date().toISOString(),
  });

  return payload;
}

export async function generateTraumaPassportQr(incident) {
  const payload = await buildTraumaPassportPayload(incident);
  if (!payload) return null;
  const serialized = JSON.stringify(payload);
  const dataUrl = await QRCode.toDataURL(serialized, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#0f1e36', light: '#ffffff' },
  });
  return { payload, serialized, dataUrl };
}

export async function parseAndVerifyTraumaPassport(rawText) {
  const parsed = JSON.parse(rawText);
  if (parsed.proto !== 'SETU112-TRAUMA-PASSPORT' && parsed.proto !== 'PRANA-TRAUMA-PASSPORT') {
    throw new Error('QR code is not a valid SETU 112 Trauma Passport');
  }

  let integrityVerified = false;
  if (parsed.schema_version === '2.0' && parsed.integrity_hash) {
    const { integrity_hash, ...core } = parsed;
    const recomputed = await computeIntegrityHash(JSON.stringify(core));
    integrityVerified = recomputed === integrity_hash;
    if (!integrityVerified) {
      throw new Error('Integrity verification failed: QR Trauma Passport may be corrupted or tampered.');
    }
  }

  return { ...parsed, integrity_verified: integrityVerified };
}

export async function decodeQrFromImageData(imageData) {
  const code = jsQR(imageData.data, imageData.width, imageData.height);
  if (!code?.data) return null;
  return parseAndVerifyTraumaPassport(code.data);
}
