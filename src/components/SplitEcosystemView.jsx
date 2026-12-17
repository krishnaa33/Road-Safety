import React, { useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Ambulance,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Radio,
  Send,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import TacticalMap from './TacticalMap.jsx';

export default function SplitEcosystemView({
  snapshot,
  selectedIncident,
  onSelectIncident,
  onSubmitReport,
  onDispatchAmbulance,
  onUpdateAmbulanceStatus,
  onRecordVitals,
  onMatchHospital,
  onAckPreAlert,
  onConfirmArrival,
  onAdmitPatient,
  onCloseCase,
  onUpdateCapacity,
  networkMode = 'ONLINE',
}) {
  const [busy, setBusy] = useState(false);

  const run = async (fn) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const bestAmb = selectedIncident?.ambulance_rankings?.find((a) => a.eligible);
  const bestHosp = selectedIncident?.hospital_rankings?.find((h) => h.eligible);
  const assignedAmb = selectedIncident?.assigned_ambulance;
  const assignedHosp = selectedIncident?.assigned_hospital;
  const activePA = selectedIncident?.pre_alerts?.find(
    (p) => p.hospital_id === selectedIncident?.assigned_hospital_id && p.status !== 'REROUTED'
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="grid-2" style={{ gap: 14 }}>
        {/* 1. Citizen Quadrant */}
        <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontWeight: 800, fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 7, color: '#dc2626' }}>
              <AlertOctagon size={17} color="#dc2626" /> 1. Citizen / Good Samaritan
            </span>
            <span className="badge" style={{ background: '#fef2f2', color: '#dc2626', borderColor: '#fecaca' }}>SOS Portal</span>
          </div>
          <div style={{ fontSize: 13, color: '#475569' }}>
            Report crash in 1 tap or track live ambulance ETA at the scene.
          </div>
          <div>
            <button
              className="btn btn-danger"
              disabled={busy}
              onClick={() =>
                run(() =>
                  onSubmitReport({
                    crash_type: 'HIGHWAY_ROLLOVER',
                    victims_count: 2,
                    conscious_status: 'UNCONSCIOUS',
                    bleeding_status: 'SEVERE',
                    trapped_status: 'TRAPPED',
                    airway_risk: true,
                    location_lat: 9.9412,
                    location_lng: 78.1445,
                    location_label: 'Mattuthavani Ring Road Flyover, Madurai (Demo)',
                    landmark: 'Near Ring Rd Toll Approach',
                    reported_by: 'Quick SOS Witness',
                    network_mode: 'ONLINE',
                  })
                )
              }
            >
              <Send size={14} /> 1-Tap Critical Crash SOS (Madurai)
            </button>
          </div>
          {selectedIncident && (
            <div className="card" style={{ padding: 10, fontSize: 13 }}>
              <div><strong>Reported:</strong> {selectedIncident.location_label}</div>
              <div style={{ color: '#0f1e36', fontWeight: 600, marginTop: 4 }}>
                Responder: {assignedAmb ? `${assignedAmb.call_sign} (ETA ${assignedAmb.eta_minutes ?? 0}m)` : 'Awaiting Dispatch'}
              </div>
            </div>
          )}
        </div>

        {/* 2. Control Room Quadrant */}
        <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontWeight: 800, fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 7, color: '#0f1e36' }}>
              <Radio size={17} color="#0f1e36" /> 2. Central Control Room 112
            </span>
            <span className="badge" style={{ background: '#eff6ff', color: '#0f1e36', borderColor: '#bfdbfe' }}>Orchestrator</span>
          </div>
          {selectedIncident ? (
            <>
              <div style={{ fontSize: 13, color: '#475569' }}>
                Triage Score: <strong style={{ color: '#dc2626' }}>{selectedIncident.triage_score}/100</strong> ·{' '}
                {selectedIncident.priority_tier.replace('_', ' ')}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  className="btn btn-primary"
                  disabled={busy || Boolean(selectedIncident.assigned_ambulance_id) || !bestAmb}
                  onClick={() => run(() => onDispatchAmbulance(selectedIncident.id, bestAmb.id))}
                >
                  <Zap size={14} />
                  {selectedIncident.assigned_ambulance_id
                    ? `Dispatched ${assignedAmb?.call_sign?.replace('PRANA-', '')}`
                    : bestAmb
                      ? `Dispatch Best (${bestAmb.call_sign.replace('PRANA-', '')} · ${bestAmb.eta_minutes}m)`
                      : 'No Free Unit'}
                </button>
                <button
                  className="btn btn-emerald"
                  disabled={busy || Boolean(selectedIncident.assigned_hospital_id) || !bestHosp}
                  onClick={() => run(() => onMatchHospital(selectedIncident.id, bestHosp.id, 'CONTROL_ROOM', 'Control Room AI'))}
                >
                  <Building2 size={14} />
                  {selectedIncident.assigned_hospital_id
                    ? `Matched ${assignedHosp?.code}`
                    : bestHosp
                      ? `Match Best ER (${bestHosp.code} · Score ${bestHosp.match_score})`
                      : 'No Eligible ER'}
                </button>
              </div>
            </>
          ) : (
            <div style={{ fontSize: 13, color: '#475569' }}>No incident selected.</div>
          )}
        </div>

        {/* 3. Ambulance / EMT Quadrant */}
        <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontWeight: 800, fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 7, color: '#b45309' }}>
              <Ambulance size={17} color="#d97706" /> 3. Ambulance / EMT Crew
            </span>
            <span className="badge" style={{ background: '#fffbeb', color: '#b45309', borderColor: '#fde68a' }}>
              {assignedAmb?.status || 'IDLE'}
            </span>
          </div>
          {selectedIncident && assignedAmb ? (
            <>
              <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                <button
                  className="btn btn-amber"
                  disabled={busy || ['ON_SCENE', 'TRANSPORTING', 'AT_HOSPITAL'].includes(assignedAmb.status)}
                  onClick={() => run(() => onUpdateAmbulanceStatus(selectedIncident.id, 'ON_SCENE', assignedAmb.emt_name))}
                >
                  <CheckCircle2 size={14} /> Arrive Scene
                </button>
                <button
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() =>
                    run(() =>
                      onRecordVitals(selectedIncident.id, {
                        ambulance_id: assignedAmb.id,
                        actor_name: assignedAmb.emt_name,
                        hr: 132,
                        spo2: 88,
                        bp_sys: 86,
                        bp_dia: 54,
                        gcs: 7,
                        resp_rate: 26,
                        interventions: ['C-Spine Collar', 'O2 Non-Rebreather 15L/m', 'IV Crystalloid'],
                      })
                    )
                  }
                >
                  <Activity size={14} /> Stream Critical Vitals
                </button>
                <button
                  className="btn btn-emerald"
                  disabled={busy || ['TRANSPORTING', 'AT_HOSPITAL'].includes(assignedAmb.status)}
                  onClick={() => run(() => onUpdateAmbulanceStatus(selectedIncident.id, 'TRANSPORTING', assignedAmb.emt_name))}
                >
                  <ArrowRight size={14} /> Transport to ER
                </button>
                <button
                  className="btn btn-violet"
                  disabled={busy || !selectedIncident.assigned_hospital_id || assignedAmb.status === 'AT_HOSPITAL'}
                  onClick={() => run(() => onUpdateAmbulanceStatus(selectedIncident.id, 'AT_HOSPITAL', assignedAmb.emt_name))}
                >
                  At ER Gate
                </button>
              </div>
              {selectedIncident.latest_vitals && (
                <div className="mono" style={{ fontSize: 12, color: '#dc2626', fontWeight: 700 }}>
                  Latest Vitals: HR {selectedIncident.latest_vitals.hr} | BP {selectedIncident.latest_vitals.bp_sys}/{selectedIncident.latest_vitals.bp_dia} | SpO2 {selectedIncident.latest_vitals.spo2}% | GCS {selectedIncident.latest_vitals.gcs} | SI {selectedIncident.latest_vitals.shock_index}
                </div>
              )}
            </>
          ) : (
            <div style={{ fontSize: 13, color: '#475569' }}>Dispatch an ambulance from Control Room to activate crew controls.</div>
          )}
        </div>

        {/* 4. Hospital ER Quadrant */}
        <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontWeight: 800, fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 7, color: '#0d9488' }}>
              <Building2 size={17} color="#0d9488" /> 4. Hospital Emergency Dept
            </span>
            <span className="badge" style={{ background: '#f0fdfa', color: '#0f766e', borderColor: '#99f6e4' }}>
              {assignedHosp?.code || 'STANDBY'}
            </span>
          </div>
          {selectedIncident && assignedHosp ? (
            <>
              <div style={{ fontSize: 13, color: '#475569' }}>
                {assignedHosp.name} · ER Free: <strong>{assignedHosp.er_bays_avail}</strong> · ICU Free: <strong>{assignedHosp.icu_beds_avail}</strong>
              </div>
              <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                <button
                  className="btn btn-primary"
                  disabled={busy || activePA?.status === 'BAY_ASSIGNED'}
                  onClick={() => run(() => onAckPreAlert(selectedIncident.id, 'Red Resus Bay 1', 2))}
                >
                  <ClipboardCheck size={14} /> {activePA?.status === 'BAY_ASSIGNED' ? `Locked (${activePA.assigned_bay})` : 'Lock Trauma Bay'}
                </button>
                <button
                  className="btn btn-amber"
                  disabled={busy || ['PATIENT_ARRIVAL', 'ADMISSION', 'CASE_CLOSURE'].includes(selectedIncident.status)}
                  onClick={() => run(() => onConfirmArrival(selectedIncident.id))}
                >
                  Gate Arrival
                </button>
                <button
                  className="btn btn-emerald"
                  disabled={busy || ['ADMISSION', 'CASE_CLOSURE'].includes(selectedIncident.status)}
                  onClick={() => run(() => onAdmitPatient(selectedIncident.id))}
                >
                  Zero-Delay Admit
                </button>
                <button
                  className="btn btn-violet"
                  disabled={busy || selectedIncident.status === 'CASE_CLOSURE'}
                  onClick={() => run(() => onCloseCase(selectedIncident.id, 'STABILIZED_IN_TRAUMA_ICU'))}
                >
                  Close Case
                </button>
                {['HOSPITAL_MATCHING', 'ER_PRE_ALERT'].includes(selectedIncident.status) && (
                  <button
                    className="btn btn-danger"
                    disabled={busy}
                    onClick={() => run(() => onUpdateCapacity(assignedHosp.id, { accepting_status: 'DIVERTED' }))}
                  >
                    <ShieldAlert size={14} /> Simulate Diversion (Auto-Reroute!)
                  </button>
                )}
              </div>
            </>
          ) : (
            <div style={{ fontSize: 13, color: '#475569' }}>Match a hospital to unlock ER Pre-Alert &amp; Bay Lock actions.</div>
          )}
        </div>
      </div>

      <TacticalMap
        hospitals={snapshot?.hospitals || []}
        ambulances={snapshot?.ambulances || []}
        incidents={snapshot?.incidents || []}
        selectedIncident={selectedIncident}
        onSelectIncident={onSelectIncident}
        networkMode={networkMode}
        compact={true}
      />
    </div>
  );
}
