import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ambulance,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  HeartPulse,
  Map as MapIcon,
  Navigation,
  QrCode,
  RefreshCw,
  Send,
  ShieldAlert,
  Siren,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import RapidTriageTab from './ambulance/RapidTriageTab.jsx';
import HospitalRoutingTab from './ambulance/HospitalRoutingTab.jsx';
import TacticalMap from './TacticalMap.jsx';
import TraumaPassportModal from './TraumaPassportModal.jsx';

const INTERVENTION_OPTIONS = [
  'C-Spine Collar',
  'O2 Non-Rebreather 15L/m',
  'IV Crystalloid 500ml',
  'Tourniquet / Direct Pressure',
  'Supraglottic Airway / Intubated',
  'Pelvic Binder',
  'Splinting / Immobilization',
];

const REJECT_REASONS = [
  'Mechanical / Fuel Issue',
  'Equipment Incomplete for Trauma Tier',
  'Already Assisting Another Crash',
  'Crew Shift Handover in Progress',
];

function formatElapsed(isoStart, nowMs) {
  if (!isoStart) return '00:00';
  const sec = Math.max(0, Math.floor((nowMs - new Date(isoStart).getTime()) / 1000));
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export default function AmbulancePortal({
  snapshot,
  selectedIncident,
  onSelectIncident,
  networkMode,
  vitalsOutbox = [],
  pendingUpdates = [],
  onUpdateAmbulanceStatus,
  onRespondToDispatch,
  onSaveEmtTriage,
  onTransmitMist,
  onUpdateAmbulanceUnit,
  onEscalateNoHospital,
  onRecordVitals,
  onMatchHospital,
  onSyncOfflineAll,
}) {
  const ambulances = snapshot?.ambulances || [];
  const [selectedAmbId, setSelectedAmbId] = useState(
    selectedIncident?.assigned_ambulance_id || ambulances[0]?.id || 'amb-101'
  );

  useEffect(() => {
    if (selectedIncident?.assigned_ambulance_id) {
      setSelectedAmbId(selectedIncident.assigned_ambulance_id);
    }
  }, [selectedIncident?.assigned_ambulance_id]);

  const activeAmb = ambulances.find((a) => a.id === selectedAmbId) || ambulances[0];
  const missionIncident =
    (activeAmb?.current_incident_id
      ? snapshot?.incidents?.find((i) => i.id === activeAmb.current_incident_id)
      : null) || selectedIncident;

  const [activeTab, setActiveTab] = useState('TRIAGE'); // 'TRIAGE' | 'VITALS' | 'MIST' | 'HOSPITAL' | 'MAP'
  const [nowMs, setNowMs] = useState(Date.now());
  const [rejectReason, setRejectReason] = useState(REJECT_REASONS[0]);
  const [showRejectBox, setShowRejectBox] = useState(false);

  // Rapid Visual Triage State
  const [triage, setTriage] = useState({
    avpu: 'V',
    airway: 'PATENT',
    breathing: 'NORMAL',
    bleeding: 'MINOR',
    mechanism: 'Two-wheeler fall',
    suspected_injuries: ['Long Bone Fracture'],
  });

  // Vital Signs State
  const [hr, setHr] = useState('118');
  const [bpSys, setBpSys] = useState('94');
  const [bpDia, setBpDia] = useState('60');
  const [spo2, setSpo2] = useState('92');
  const [respRate, setRespRate] = useState('22');
  const [tempC, setTempC] = useState('36.8');
  const [siThreshold, setSiThreshold] = useState(1.0);
  const [interventions, setInterventions] = useState(['C-Spine Collar', 'O2 Non-Rebreather 15L/m']);

  // MIST Editable State
  const [mist, setMist] = useState({
    M: '',
    I: '',
    S: '',
    T: '',
  });

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null);
  const [qrOpen, setQrOpen] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Sync MIST draft whenever triage/vitals/interventions change
  useEffect(() => {
    const hrVal = Number(hr);
    const sbpVal = Number(bpSys);
    const validSI = Number.isFinite(hrVal) && Number.isFinite(sbpVal) && sbpVal >= 30 && hrVal >= 20;
    const siStr = validSI ? (hrVal / sbpVal).toFixed(2) : 'N/A';

    setMist({
      M: `${triage.mechanism} (${missionIncident?.location_label || 'Crash scene'})`,
      I: triage.suspected_injuries.length ? triage.suspected_injuries.join(', ') : 'No specific focal injury tagged yet',
      S: `AVPU: ${triage.avpu} | Airway: ${triage.airway} | Breathing: ${triage.breathing} | Bleeding: ${triage.bleeding} | HR: ${hr || 'Missing'} bpm | BP: ${bpSys || '?'}/${bpDia || '?'} mmHg | SpO2: ${spo2 || '?'}% | RR: ${respRate || '?'}/min | Shock Index: ${siStr}`,
      T: interventions.length ? interventions.join(', ') : 'Scene assessment & monitoring ongoing',
    });
  }, [triage, hr, bpSys, bpDia, spo2, respRate, interventions, missionIncident?.location_label]);

  const isOffline = networkMode === 'OFFLINE' || activeAmb?.status === 'OFFLINE';

  // Shock Index validation
  const hrNum = Number(hr);
  const sbpNum = Number(bpSys);
  const spo2Num = Number(spo2);
  const hrValid = hr !== '' && Number.isFinite(hrNum) && hrNum >= 20 && hrNum <= 240;
  const sbpValid = bpSys !== '' && Number.isFinite(sbpNum) && sbpNum >= 30 && sbpNum <= 260;
  const spo2Valid = spo2 !== '' && Number.isFinite(spo2Num) && spo2Num >= 40 && spo2Num <= 100;
  const shockIndex = hrValid && sbpValid ? Number((hrNum / sbpNum).toFixed(2)) : null;
  const siElevated = shockIndex !== null && shockIndex >= siThreshold;

  const runAction = async (fn, successText) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      await fn();
      if (successText) setStatusMsg({ ok: true, text: successText });
    } catch (err) {
      setStatusMsg({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const toggleIntervention = (item) => {
    setInterventions((prev) => (prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]));
  };

  const pendingVitalsForMission = vitalsOutbox.filter((v) => v.incidentId === missionIncident?.id);
  const totalPendingSync = vitalsOutbox.length + pendingUpdates.length;

  const operationalStatuses = [
    'AVAILABLE',
    'DISPATCHED',
    'EN_ROUTE',
    'AT_SCENE',
    'TRANSPORTING',
    'AT_HOSPITAL',
    'OFFLINE',
  ];

  const displayAmbStatus = networkMode === 'OFFLINE' ? 'OFFLINE' : activeAmb?.status === 'ON_SCENE' ? 'AT_SCENE' : activeAmb?.status;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 1. FIELD OPERATIONS DASHBOARD HEADER */}
      <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Ambulance size={21} color="#0f1e36" />
            <span style={{ fontWeight: 800, fontSize: 16, color: '#0f172a' }}>Ambulance Unit:</span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {ambulances.map((a) => {
                const isSel = a.id === activeAmb?.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setSelectedAmbId(a.id);
                      if (a.current_incident_id) onSelectIncident?.(a.current_incident_id);
                    }}
                    className="btn"
                    style={{
                      minHeight: 36,
                      padding: '4px 10px',
                      fontSize: 13,
                      background: isSel ? '#0f1e36' : '#ffffff',
                      borderColor: isSel ? '#0f1e36' : '#cbd5e1',
                      color: isSel ? '#ffffff' : '#0f172a',
                    }}
                  >
                    {a.call_sign.replace('PRANA-', '')} ({a.unit_type})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Shift Status & Operational Status */}
          {activeAmb && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <select
                aria-label="Shift status"
                className="select"
                style={{ width: 'auto', minHeight: 36, fontSize: 12.5, padding: '4px 10px' }}
                value={activeAmb.shift_status || 'ON_DUTY'}
                onChange={(e) =>
                  runAction(
                    () => onUpdateAmbulanceUnit(activeAmb.id, { shift_status: e.target.value }),
                    `Shift status updated to ${e.target.value}`
                  )
                }
              >
                <option value="ON_DUTY">Shift: ON DUTY</option>
                <option value="ON_BREAK">Shift: ON BREAK</option>
                <option value="OFF_SHIFT">Shift: OFF SHIFT</option>
              </select>

              <span
                className="badge"
                style={{
                  background: isOffline ? '#fef2f2' : '#f0fdfa',
                  color: isOffline ? '#dc2626' : '#0f766e',
                  borderColor: isOffline ? '#fecaca' : '#99f6e4',
                }}
              >
                {isOffline ? 'OFFLINE MODE' : `STATUS: ${displayAmbStatus}`}
              </span>
            </div>
          )}
        </div>

        {/* Unit Telemetry Strip */}
        {activeAmb && (
          <div className="grid-4" style={{ gap: 10 }}>
            <div className="card" style={{ padding: 10 }}>
              <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700 }}>UNIT &amp; CLASSIFICATION</div>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#0f1e36', marginTop: 2 }}>
                {activeAmb.call_sign} · {activeAmb.unit_type}
              </div>
              <div style={{ fontSize: 12, color: '#475569' }}>Driver: {activeAmb.driver_name}</div>
              <div style={{ fontSize: 12, color: '#475569' }}>EMT: {activeAmb.emt_name}</div>
            </div>

            <div className="card" style={{ padding: 10 }}>
              <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700 }}>CURRENT GPS &amp; NETWORK</div>
              <div className="mono" style={{ fontSize: 13.5, fontWeight: 700, color: '#0f172a', marginTop: 2 }}>
                {activeAmb.lat.toFixed(4)}, {activeAmb.lng.toFixed(4)}
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, color: isOffline ? '#dc2626' : '#0d9488', marginTop: 3 }}>
                {isOffline ? 'OFFLINE (IndexedDB Active)' : `ONLINE (${networkMode})`}
              </div>
            </div>

            <div className="card" style={{ padding: 10 }}>
              <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700 }}>CURRENT ASSIGNMENT</div>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', marginTop: 2 }}>
                {missionIncident ? `${missionIncident.code} (${missionIncident.severity})` : 'Standby — No Assignment'}
              </div>
              <div style={{ fontSize: 12, color: '#475569' }}>
                {missionIncident ? missionIncident.location_label : activeAmb.station_name}
              </div>
            </div>

            <div className="card" style={{ padding: 10 }}>
              <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                <Clock size={12} /> RESPONSE TIMER
              </div>
              <div className="mono" style={{ fontSize: 22, fontWeight: 800, color: '#0f1e36', marginTop: 2 }}>
                {missionIncident ? formatElapsed(missionIncident.dispatched_at || missionIncident.reported_at, nowMs) : '00:00'}
              </div>
              <div style={{ fontSize: 12, color: '#0d9488', fontWeight: 700 }}>
                {activeAmb.eta_minutes ? `ETA: ${activeAmb.eta_minutes} min` : 'On Target / Ready'}
              </div>
            </div>
          </div>
        )}

        {/* Quick Operational Status Bar */}
        {activeAmb && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#64748b', marginRight: 4 }}>UNIT STATUS:</span>
            {operationalStatuses.map((st) => {
              const isCurrent = displayAmbStatus === st;
              return (
                <button
                  key={st}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (st === 'AVAILABLE' || st === 'OFFLINE') {
                      runAction(() => onUpdateAmbulanceUnit(activeAmb.id, { status: st }), `Unit set to ${st}`);
                    } else if (missionIncident && ['EN_ROUTE', 'AT_SCENE', 'TRANSPORTING', 'AT_HOSPITAL'].includes(st)) {
                      runAction(
                        () => onUpdateAmbulanceStatus(missionIncident.id, st, activeAmb.emt_name),
                        `Status updated to ${st}`
                      );
                    }
                  }}
                  className="btn"
                  style={{
                    minHeight: 34,
                    padding: '4px 10px',
                    fontSize: 12,
                    background: isCurrent ? (st === 'OFFLINE' ? '#dc2626' : '#0f1e36') : '#ffffff',
                    borderColor: isCurrent ? '#0f1e36' : '#cbd5e1',
                    color: isCurrent ? '#ffffff' : '#334155',
                  }}
                >
                  {st.replace('_', ' ')}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Offline Pending Synchronization Banner */}
      {(isOffline || totalPendingSync > 0) && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: 10,
            background: '#fef2f2',
            border: '1px solid #fecaca',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#991b1b', fontSize: 14, fontWeight: 700 }}>
            <WifiOff size={18} color="#dc2626" />
            <span>
              {isOffline
                ? 'OFFLINE MODE ACTIVE — Triage, Vitals & MIST updates are preserved in IndexedDB and QR Trauma Passport.'
                : `${totalPendingSync} queued field update(s) ready to synchronize.`}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-primary" onClick={() => setQrOpen(true)}>
              <QrCode size={15} /> Offline QR Passport
            </button>
            {!isOffline && totalPendingSync > 0 && (
              <button
                type="button"
                className="btn btn-emerald"
                onClick={() => runAction(() => onSyncOfflineAll(missionIncident?.id), 'Synchronized all offline field updates')}
              >
                <RefreshCw size={15} /> Sync {totalPendingSync} Pending
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2. PROMINENT INCOMING DISPATCH ALERT (ACCEPT / REJECT WITH REASON) */}
      {missionIncident && activeAmb?.status === 'DISPATCHED' && (
        <div
          className="panel"
          style={{
            padding: 18,
            background: '#fef2f2',
            border: '2px solid #dc2626',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Siren size={24} color="#dc2626" />
              <div>
                <div style={{ fontSize: 17, fontWeight: 800, color: '#991b1b' }}>
                  INCOMING EMERGENCY DISPATCH — {missionIncident.code}
                </div>
                <div style={{ fontSize: 13.5, color: '#7f1d1d' }}>
                  {missionIncident.location_label}
                </div>
              </div>
            </div>
            <span className="badge" style={{ background: '#dc2626', color: '#ffffff' }}>
              {missionIncident.severity} ({missionIncident.triage_score}/100)
            </span>
          </div>

          <div className="grid-4" style={{ gap: 10 }}>
            <div className="card" style={{ padding: 10, background: '#ffffff' }}>
              <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700 }}>CRASH COORDINATES</div>
              <div className="mono" style={{ fontSize: 13, fontWeight: 700 }}>
                {missionIncident.location_lat.toFixed(4)}, {missionIncident.location_lng.toFixed(4)}
              </div>
            </div>
            <div className="card" style={{ padding: 10, background: '#ffffff' }}>
              <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700 }}>VEHICLE / MECHANISM</div>
              <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                {(missionIncident.vehicle_category || missionIncident.crash_type).replaceAll('_', ' ')}
              </div>
            </div>
            <div className="card" style={{ padding: 10, background: '#ffffff' }}>
              <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700 }}>VICTIMS</div>
              <div style={{ fontSize: 14, fontWeight: 800 }}>{missionIncident.victims_count} Victim(s)</div>
            </div>
            <div className="card" style={{ padding: 10, background: '#ffffff' }}>
              <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700 }}>DISTANCE / ETA</div>
              <div className="mono" style={{ fontSize: 14, fontWeight: 800, color: '#0d9488' }}>
                {activeAmb.eta_minutes ? `${activeAmb.eta_minutes} min` : 'Calculating'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-lg btn-emerald"
              disabled={busy}
              onClick={() =>
                runAction(
                  () => onRespondToDispatch(missionIncident.id, 'ACCEPT', '', activeAmb.emt_name),
                  'Dispatch accepted — rolling En Route to scene!'
                )
              }
            >
              <CheckCircle2 size={18} /> ACCEPT DISPATCH &amp; ROLL EN ROUTE
            </button>

            <button
              type="button"
              className="btn btn-lg btn-ghost"
              disabled={busy}
              onClick={() => setShowRejectBox((v) => !v)}
            >
              <XCircle size={18} color="#dc2626" /> Reject with Reason
            </button>
          </div>

          {showRejectBox && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', paddingTop: 6 }}>
              <select
                className="select"
                style={{ flex: 1, minWidth: 220 }}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              >
                {REJECT_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-danger"
                disabled={busy}
                onClick={() =>
                  runAction(async () => {
                    await onRespondToDispatch(missionIncident.id, 'REJECT', rejectReason, activeAmb.emt_name);
                    setShowRejectBox(false);
                  }, `Dispatch rejected (${rejectReason}) — returned to Control Room`)
                }
              >
                Confirm Rejection
              </button>
            </div>
          )}
        </div>
      )}

      {statusMsg && (
        <div
          role="status"
          style={{
            padding: '10px 14px',
            borderRadius: 9,
            fontSize: 14,
            fontWeight: 600,
            background: statusMsg.ok ? '#f0fdfa' : '#fef2f2',
            border: `1px solid ${statusMsg.ok ? '#99f6e4' : '#fecaca'}`,
            color: statusMsg.ok ? '#0f766e' : '#b91c1c',
          }}
        >
          {statusMsg.text}
        </div>
      )}

      {!missionIncident ? (
        <div className="panel" style={{ padding: 28, textAlign: 'center', color: '#475569', fontSize: 15 }}>
          Unit <strong>{activeAmb?.call_sign}</strong> is currently <strong>AVAILABLE</strong> at {activeAmb?.station_name}. Dispatch an active incident from Control Room (/control) or Guided Demo (/demo).
        </div>
      ) : (
        <>
          {/* 5 Field Workspace Tabs */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {[
              { id: 'TRIAGE', label: '1. Visual Rapid Triage', icon: AlertTriangle },
              { id: 'VITALS', label: '2. Vitals & Shock Index', icon: HeartPulse },
              { id: 'MIST', label: '3. MIST Summary', icon: FileText },
              { id: 'HOSPITAL', label: '4. Hospital Routing', icon: Building2 },
              { id: 'MAP', label: '5. Live Map & QR', icon: MapIcon },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className="btn"
                  style={{
                    minHeight: 44,
                    background: active ? '#0f1e36' : '#ffffff',
                    borderColor: active ? '#0f1e36' : '#cbd5e1',
                    color: active ? '#ffffff' : '#0f172a',
                  }}
                >
                  <Icon size={16} /> {tab.label}
                </button>
              );
            })}
          </div>

          {/* TAB 1: VISUAL RAPID TRIAGE */}
          {activeTab === 'TRIAGE' && (
            <RapidTriageTab
              triage={triage}
              setTriage={setTriage}
              busy={busy}
              isOffline={isOffline}
              onSaveTriage={() =>
                runAction(
                  () => onSaveEmtTriage(missionIncident.id, { ...triage, actor_name: activeAmb?.emt_name }),
                  isOffline
                    ? 'Triage observations saved in IndexedDB (pending sync)'
                    : 'Rapid triage observations saved & synced to Control Room / ER'
                )
              }
            />
          )}

          {/* TAB 2: VITAL MONITORING & SHOCK INDEX */}
          {activeTab === 'VITALS' && (
            <div className="panel" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#0f172a' }}>
                    Vital Signs &amp; Shock Index Monitor
                  </h2>
                  <div style={{ fontSize: 13, color: '#475569' }}>
                    Shock Index = Heart Rate / Systolic BP — Warning indicator only (not a standalone diagnosis)
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <label htmlFor="si-thresh" style={{ fontSize: 12.5, fontWeight: 700, color: '#475569' }}>
                    SI Warning Threshold:
                  </label>
                  <input
                    id="si-thresh"
                    type="number"
                    step="0.1"
                    min="0.7"
                    max="1.5"
                    className="input mono"
                    style={{ width: 82, minHeight: 36 }}
                    value={siThreshold}
                    onChange={(e) => setSiThreshold(Number(e.target.value) || 1.0)}
                  />
                </div>
              </div>

              {/* Shock Index Computed Banner */}
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 10,
                  background: shockIndex === null ? '#fffbeb' : siElevated ? '#fef2f2' : '#f0fdfa',
                  border: `1px solid ${shockIndex === null ? '#fde68a' : siElevated ? '#fecaca' : '#99f6e4'}`,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#475569' }}>
                    COMPUTED SHOCK INDEX (HR / SBP)
                  </div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: shockIndex === null ? '#b45309' : siElevated ? '#b91c1c' : '#0f766e' }}>
                    {shockIndex === null
                      ? 'MISSING OR INVALID HR / SYSTOLIC BP — Enter valid numbers (HR 20–240, SBP 30–260)'
                      : siElevated
                        ? `WARNING: Shock Index >= ${siThreshold} — Possible hemodynamic instability (Clinical review required)`
                        : `Below configured warning threshold (${siThreshold})`}
                  </div>
                </div>
                <div className="mono" style={{ fontSize: 26, fontWeight: 800, color: shockIndex === null ? '#d97706' : siElevated ? '#dc2626' : '#0d9488' }}>
                  {shockIndex !== null ? shockIndex : 'INVALID'}
                </div>
              </div>

              {/* Numeric Vitals Inputs */}
              <div className="grid-3" style={{ gap: 12 }}>
                <div className="card" style={{ padding: 12 }}>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>Heart Rate (bpm)</label>
                  <input className="input mono" type="number" value={hr} onChange={(e) => setHr(e.target.value)} />
                  {!hrValid && <span style={{ fontSize: 11.5, color: '#dc2626', fontWeight: 600 }}>Missing/Invalid (20–240)</span>}
                </div>
                <div className="card" style={{ padding: 12 }}>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>Systolic BP (mmHg)</label>
                  <input className="input mono" type="number" value={bpSys} onChange={(e) => setBpSys(e.target.value)} />
                  {!sbpValid && <span style={{ fontSize: 11.5, color: '#dc2626', fontWeight: 600 }}>Missing/Invalid (30–260)</span>}
                </div>
                <div className="card" style={{ padding: 12 }}>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>Diastolic BP (mmHg)</label>
                  <input className="input mono" type="number" value={bpDia} onChange={(e) => setBpDia(e.target.value)} />
                </div>
                <div className="card" style={{ padding: 12 }}>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>SpO2 (%)</label>
                  <input className="input mono" type="number" value={spo2} onChange={(e) => setSpo2(e.target.value)} />
                  {!spo2Valid && <span style={{ fontSize: 11.5, color: '#dc2626', fontWeight: 600 }}>Missing/Invalid (40–100%)</span>}
                </div>
                <div className="card" style={{ padding: 12 }}>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>Respiratory Rate (/min)</label>
                  <input className="input mono" type="number" value={respRate} onChange={(e) => setRespRate(e.target.value)} />
                </div>
                <div className="card" style={{ padding: 12 }}>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>Temperature (°C, optional)</label>
                  <input className="input mono" type="number" step="0.1" placeholder="Optional" value={tempC} onChange={(e) => setTempC(e.target.value)} />
                </div>
              </div>

              {/* Interventions */}
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: '#475569', marginBottom: 6 }}>
                  Pre-Hospital Treatments Provided
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                  {INTERVENTION_OPTIONS.map((item) => {
                    const active = interventions.includes(item);
                    return (
                      <button
                        type="button"
                        key={item}
                        onClick={() => toggleIntervention(item)}
                        className="btn"
                        style={{
                          minHeight: 38,
                          fontSize: 12.5,
                          background: active ? '#0d9488' : '#ffffff',
                          borderColor: active ? '#0d9488' : '#cbd5e1',
                          color: active ? '#ffffff' : '#0f172a',
                        }}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                disabled={busy || !hrValid || !sbpValid || !spo2Valid}
                className={`btn btn-lg ${isOffline ? 'btn-violet' : 'btn-primary'}`}
                onClick={() =>
                  runAction(
                    () =>
                      onRecordVitals(missionIncident.id, {
                        ambulance_id: activeAmb?.id,
                        actor_name: activeAmb?.emt_name,
                        hr: hrNum,
                        bp_sys: sbpNum,
                        bp_dia: Number(bpDia) || 60,
                        spo2: spo2Num,
                        gcs: triage.avpu === 'U' ? 6 : triage.avpu === 'P' ? 8 : triage.avpu === 'V' ? 12 : 15,
                        resp_rate: Number(respRate) || 20,
                        temperature_c: tempC === '' ? null : Number(tempC),
                        si_threshold: siThreshold,
                        interventions,
                      }),
                    isOffline ? 'Vitals cached in IndexedDB' : 'Vitals transmitted to ER & Control Room'
                  )
                }
              >
                <Activity size={17} />
                {isOffline ? 'Queue Vitals in Offline IndexedDB' : 'Transmit Vitals Packet'}
              </button>

              {pendingVitalsForMission.length > 0 && (
                <div style={{ fontSize: 13, color: '#1e3a8a', fontWeight: 700 }}>
                  {pendingVitalsForMission.length} vitals packet(s) queued locally awaiting signal.
                </div>
              )}

              {missionIncident.vitals?.length > 0 && (
                <div style={{ width: '100%', height: 150 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={missionIncident.vitals
                        .slice()
                        .reverse()
                        .map((v, i) => ({ t: `T${i + 1}`, hr: v.hr, spo2: v.spo2, bp: v.bp_sys }))}
                    >
                      <XAxis dataKey="t" stroke="#64748b" fontSize={11} />
                      <YAxis stroke="#64748b" fontSize={11} width={30} />
                      <Tooltip />
                      <Line type="monotone" dataKey="hr" name="HR" stroke="#dc2626" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="spo2" name="SpO2" stroke="#0d9488" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="bp" name="SBP" stroke="#0f1e36" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: MIST STRUCTURED COMMUNICATION */}
          {activeTab === 'MIST' && (
            <div className="panel" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#0f172a' }}>
                  Structured MIST Handover Summary
                </h2>
                <div style={{ fontSize: 13, color: '#475569' }}>
                  Auto-populated from your Visual Triage &amp; Vitals. Review and edit before transmitting to the receiving Hospital ER.
                </div>
              </div>

              {[
                { key: 'M', title: 'M — Mechanism of Injury' },
                { key: 'I', title: 'I — Injuries Suspected or Identified' },
                { key: 'S', title: 'S — Signs & Vital Measurements' },
                { key: 'T', title: 'T — Treatment Provided' },
              ].map((row) => (
                <div key={row.key}>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 800, color: '#0f1e36', marginBottom: 4 }}>
                    {row.title}
                  </label>
                  <textarea
                    className="textarea"
                    rows={2}
                    value={mist[row.key]}
                    onChange={(e) => setMist((p) => ({ ...p, [row.key]: e.target.value }))}
                  />
                </div>
              ))}

              <button
                type="button"
                disabled={busy}
                className="btn btn-lg btn-emerald"
                onClick={() =>
                  runAction(
                    () => onTransmitMist(missionIncident.id, { ...mist, actor_name: activeAmb?.emt_name }),
                    isOffline ? 'MIST Handover queued in IndexedDB' : 'MIST Summary transmitted to receiving Hospital ER!'
                  )
                }
              >
                <Send size={17} /> {isOffline ? 'Queue MIST Offline' : 'Transmit MIST Summary to Receiving Hospital'}
              </button>

              {missionIncident.mist_report && (
                <div className="card" style={{ padding: 12, background: '#f0fdfa', borderColor: '#99f6e4', fontSize: 13 }}>
                  <strong style={{ color: '#0f766e' }}>
                    Last Transmitted MIST ({new Date(missionIncident.mist_report.transmitted_at).toLocaleTimeString()}):
                  </strong>
                  <div style={{ marginTop: 4, color: '#0f172a' }}>
                    M: {missionIncident.mist_report.M} | I: {missionIncident.mist_report.I}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: CAPABILITY-MATCHED HOSPITAL ROUTING */}
          {activeTab === 'HOSPITAL' && (
            <HospitalRoutingTab
              incident={missionIncident}
              busy={busy}
              onMatchHospital={(hospId) =>
                runAction(
                  () => onMatchHospital(missionIncident.id, hospId, 'AMBULANCE', activeAmb?.emt_name),
                  'Hospital matched & ER Pre-Alert transmitted'
                )
              }
              onEscalateControlRoom={() =>
                runAction(
                  () =>
                    onEscalateNoHospital(
                      missionIncident.id,
                      'No hospital meets all minimum clinical requirements for this patient; requesting human override.',
                      activeAmb?.emt_name
                    ),
                  'Escalated to Central Control Room 112 for human decision'
                )
              }
            />
          )}

          {/* TAB 5: LIVE FIELD MAP & OFFLINE QR PASSPORT */}
          {activeTab === 'MAP' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <TacticalMap
                hospitals={snapshot?.hospitals || []}
                ambulances={snapshot?.ambulances || []}
                incidents={snapshot?.incidents || []}
                selectedIncident={missionIncident}
                onSelectIncident={onSelectIncident}
                networkMode={networkMode}
              />

              <div className="panel" style={{ padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 15, color: '#0f172a' }}>
                    Offline QR Trauma Passport &amp; Gate Handoff
                  </div>
                  <div style={{ fontSize: 13, color: '#475569' }}>
                    Show this QR code at the Hospital ER Gate if cellular connectivity fails.
                  </div>
                </div>
                <button type="button" className="btn btn-primary" onClick={() => setQrOpen(true)}>
                  <QrCode size={16} /> Generate Offline QR Passport
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <TraumaPassportModal
        open={qrOpen}
        mode="DISPLAY"
        incident={missionIncident}
        onClose={() => setQrOpen(false)}
      />
    </div>
  );
}
