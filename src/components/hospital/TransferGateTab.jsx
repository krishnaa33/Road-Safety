import React, { useState } from 'react';
import { AlertTriangle, ArrowRightLeft, CheckCircle2, ShieldAlert } from 'lucide-react';

const STABILIZATION_ITEMS = [
  'Airway Secured / Patent Verified',
  'Oxygen / Ventilation Attached',
  '2 Large-Bore IV Access & Crystalloids',
  'External Hemorrhage Controlled',
  'C-Spine / Fracture Immobilized',
  'MIST & Vitals Documentation Handover Ready',
];

export default function TransferGateTab({
  hospital,
  hospitals = [],
  incident,
  busy,
  onCreateTransfer,
}) {
  const receivingCandidates = hospitals.filter((h) => h.id !== hospital?.id && h.accepting_status !== 'DIVERTED');
  const [receivingId, setReceivingId] = useState(receivingCandidates[0]?.id || hospitals[0]?.id || '');
  const [transferReason, setTransferReason] = useState('Tertiary Neurosurgical / Level-1 Trauma Intervention');
  const [clinicalObs, setClinicalObs] = useState('');
  const [checklist, setChecklist] = useState([
    'Airway Secured / Patent Verified',
    '2 Large-Bore IV Access & Crystalloids',
    'C-Spine / Fracture Immobilized',
  ]);
  const [transportReady, setTransportReady] = useState(true);
  const [clinicianName, setClinicianName] = useState('Dr. Meenakshi Iyer (EM Attending)');
  const [clinicianApproved, setClinicianApproved] = useState(false);
  const [unstableAck, setUnstableAck] = useState(false);
  const [errMsg, setErrMsg] = useState(null);

  if (!incident) {
    return (
      <div className="panel" style={{ padding: 24, color: '#475569', fontSize: 15 }}>
        Select an active incident to evaluate PHC-to-tertiary transfer readiness.
      </div>
    );
  }

  const latestV = incident.latest_vitals;
  const isUnstable =
    incident.severity === 'CRITICAL' ||
    (latestV && (latestV.shock_index >= 1.0 || latestV.gcs <= 8 || latestV.spo2 < 90));

  const toggleCheck = (item) => {
    setChecklist((prev) => (prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrMsg(null);
    if (isUnstable && !unstableAck) {
      setErrMsg('Clinical Safety Warning: You must explicitly review and acknowledge unstable patient transfer risk.');
      return;
    }
    if (!clinicianApproved || !clinicianName.trim()) {
      setErrMsg('Authorized clinician name and approval are required.');
      return;
    }
    try {
      await onCreateTransfer(incident.id, {
        current_facility_id: hospital.id,
        receiving_facility_id: receivingId,
        clinical_observations: clinicalObs || `Triage ${incident.triage_score}/100, ${incident.crash_type}`,
        transfer_reason: transferReason,
        stabilization_checklist: checklist,
        transport_ready: transportReady,
        unstable_safety_acknowledged: unstableAck,
        clinician_name: clinicianName,
        clinician_approved: clinicianApproved,
      });
    } catch (err) {
      setErrMsg(err.message);
    }
  };

  return (
    <div className="panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
          <ArrowRightLeft size={18} color="#0f1e36" /> PHC-to-Tertiary Transfer Assessment Gate ({incident.code})
        </h2>
        <div style={{ fontSize: 13, color: '#475569' }}>
          Pre-transfer clinical stabilization checklist and clinician authorization
        </div>
      </div>

      {isUnstable && (
        <div
          role="alert"
          style={{
            padding: 14,
            borderRadius: 10,
            background: '#fef2f2',
            border: '2px solid #dc2626',
            color: '#991b1b',
          }}
        >
          <div style={{ fontWeight: 800, fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldAlert size={19} color="#dc2626" /> CLINICAL SAFETY WARNING: UNSTABLE PATIENT
          </div>
          <div style={{ fontSize: 13.5, marginTop: 4 }}>
            Patient exhibits critical severity or unstable vitals
            {latestV ? ` (SI ${latestV.shock_index}, SpO2 ${latestV.spo2}%, GCS ${latestV.gcs})` : ''}.
            Transferring an unstabilized patient carries high mortality risk. Authorized clinician review is mandatory.
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="grid-2" style={{ gap: 12 }}>
          <div className="card" style={{ padding: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#64748b' }}>CURRENT FACILITY</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#0f172a', marginTop: 2 }}>{hospital.name}</div>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>
              Receiving Tertiary Facility
            </label>
            <select className="select" value={receivingId} onChange={(e) => setReceivingId(e.target.value)}>
              {receivingCandidates.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} ({h.trauma_level.replace('_', ' ')} · ER:{h.er_bays_avail})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid-2" style={{ gap: 12 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>Transfer Reason</label>
            <input className="input" value={transferReason} onChange={(e) => setTransferReason(e.target.value)} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>Clinical Observations</label>
            <input
              className="input"
              placeholder="Airway, hemodynamics, imaging findings..."
              value={clinicalObs}
              onChange={(e) => setClinicalObs(e.target.value)}
            />
          </div>
        </div>

        <div>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>Stabilization Checklist</div>
          <div className="grid-2" style={{ gap: 8 }}>
            {STABILIZATION_ITEMS.map((item) => {
              const checked = checklist.includes(item);
              return (
                <label
                  key={item}
                  className="card"
                  style={{
                    padding: '9px 11px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    cursor: 'pointer',
                    background: checked ? '#f0fdfa' : '#ffffff',
                    borderColor: checked ? '#5eead4' : '#cbd5e1',
                    fontSize: 13.5,
                    fontWeight: 600,
                  }}
                >
                  <input type="checkbox" checked={checked} onChange={() => toggleCheck(item)} style={{ width: 17, height: 17 }} />
                  {item}
                </label>
              );
            })}
          </div>
        </div>

        <div className="grid-2" style={{ gap: 12, alignItems: 'center' }}>
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>
              Authorizing Clinician Name
            </label>
            <input className="input" value={clinicianName} onChange={(e) => setClinicianName(e.target.value)} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 18 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>
              <input type="checkbox" checked={transportReady} onChange={(e) => setTransportReady(e.target.checked)} style={{ width: 17, height: 17 }} />
              ALS Transport &amp; Escort Ready
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>
              <input type="checkbox" checked={clinicianApproved} onChange={(e) => setClinicianApproved(e.target.checked)} style={{ width: 17, height: 17 }} />
              Authorized Clinician Approves Transfer
            </label>
          </div>
        </div>

        {isUnstable && (
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: 10,
              borderRadius: 8,
              background: '#fffbeb',
              border: '1px solid #fde68a',
              fontSize: 13.5,
              fontWeight: 700,
              color: '#92400e',
              cursor: 'pointer',
            }}
          >
            <input type="checkbox" checked={unstableAck} onChange={(e) => setUnstableAck(e.target.checked)} style={{ width: 18, height: 18 }} />
            I confirm authorized clinical review of this UNSTABLE patient transfer risk.
          </label>
        )}

        {errMsg && (
          <div role="alert" style={{ padding: 10, borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: 13.5, fontWeight: 600 }}>
            {errMsg}
          </div>
        )}

        <button type="submit" disabled={busy} className="btn btn-lg btn-primary">
          <CheckCircle2 size={17} /> Confirm Clinician-Approved Transfer
        </button>
      </form>

      {incident.transfers?.length > 0 && (
        <div style={{ marginTop: 6 }}>
          <div style={{ fontSize: 12.5, fontWeight: 800, color: '#475569', marginBottom: 6 }}>RECORDED TRANSFER LOG</div>
          {incident.transfers.map((tr) => (
            <div key={tr.id} className="card" style={{ padding: 10, fontSize: 13, marginBottom: 6 }}>
              <strong>{tr.clinician_name}</strong> approved transfer ({tr.transfer_reason}) ·{' '}
              <span className="mono">{new Date(tr.created_at).toLocaleTimeString()}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
