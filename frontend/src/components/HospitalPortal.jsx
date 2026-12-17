import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Droplets,
  FileSpreadsheet,
  HeartPulse,
  HelpCircle,
  Radio,
  ScanLine,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react';
import TraumaPassportModal from './TraumaPassportModal.jsx';
import ConfirmDialog from './ConfirmDialog.jsx';
import TransferGateTab from './hospital/TransferGateTab.jsx';
import SchemeAutomationTab from './hospital/SchemeAutomationTab.jsx';

export default function HospitalPortal({
  snapshot,
  selectedIncident,
  onSelectIncident,
  onUpdateCapacity,
  onConfirmHeartbeat,
  onAckPreAlert,
  onRequestInfo,
  onConfirmBloodGroup,
  onImportPassport,
  onConfirmArrival,
  onAdmitPatient,
  onCloseCase,
  onCreateTransfer,
  onPrepareScheme,
}) {
  const hospitals = snapshot?.hospitals || [];
  const [selectedHospId, setSelectedHospId] = useState(
    selectedIncident?.assigned_hospital_id || hospitals[0]?.id || 'hosp-mdu-grh'
  );

  useEffect(() => {
    if (selectedIncident?.assigned_hospital_id) {
      setSelectedHospId(selectedIncident.assigned_hospital_id);
    }
  }, [selectedIncident?.assigned_hospital_id]);

  const hospital = hospitals.find((h) => h.id === selectedHospId) || hospitals[0];
  const [activeTab, setActiveTab] = useState('INCOMING'); // 'INCOMING' | 'READINESS' | 'TRANSFER' | 'SCHEMES'
  const [operatorName, setOperatorName] = useState('Dr. Meenakshi Iyer (ER In-Charge)');
  const [bayChoice, setBayChoice] = useState('Red Resus Bay 1');
  const [closureOutcome, setClosureOutcome] = useState('STABILIZED_IN_TRAUMA_ICU');
  const [bloodConfirmChoice, setBloodConfirmChoice] = useState('O-');
  const [infoQuestion, setInfoQuestion] = useState('Confirm airway patency and active hemorrhage control?');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (!hospital) return null;

  const incomingForHospital = (snapshot?.incidents || []).filter(
    (inc) => inc.assigned_hospital_id === hospital.id && inc.status !== 'CASE_CLOSURE'
  );
  const allPreAlerted = (snapshot?.incidents || []).filter(
    (inc) => inc.assigned_hospital_id && inc.status !== 'CASE_CLOSURE'
  );

  const isDiverted = hospital.accepting_status === 'DIVERTED' || hospital.er_bays_avail <= 0;
  const lastHbMs = hospital.last_heartbeat_at ? new Date(hospital.last_heartbeat_at).getTime() : 0;
  const hbAgeSec = lastHbMs ? Math.max(0, Math.floor((nowMs - lastHbMs) / 1000)) : 9999;
  const hbStale = hbAgeSec > (hospital.heartbeat_interval_sec || 60);

  const criticalBloodStandby = incomingForHospital.filter(
    (i) =>
      i.severity === 'CRITICAL' ||
      i.bleeding_status === 'SEVERE' ||
      (i.latest_vitals && i.latest_vitals.shock_index >= 1.0)
  );

  const runCapUpdate = async (patch) => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await onUpdateCapacity(hospital.id, { ...patch, updated_by: operatorName });
      if (res?.reroutes?.length > 0) {
        setBanner({
          type: 'reroute',
          text: `ANTI-REJECTION ENGINE TRIGGERED: Rerouted ${res.reroutes.map((r) => `${r.from_hospital} → ${r.to_hospital}`).join(', ')}`,
        });
      } else {
        setBanner({ type: 'ok', text: `Readiness updated for ${hospital.code} and broadcast to network.` });
      }
    } catch (err) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const runSimple = async (fn, okText) => {
    setBusy(true);
    setBanner(null);
    try {
      await fn();
      if (okText) setBanner({ type: 'ok', text: okText });
    } catch (err) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const toggleBtnStyle = (ready) => ({
    minHeight: 52,
    padding: '10px 12px',
    fontSize: 13.5,
    fontWeight: 700,
    background: ready ? '#f0fdfa' : '#fef2f2',
    borderColor: ready ? '#0d9488' : '#dc2626',
    color: ready ? '#0f766e' : '#b91c1c',
    justifyContent: 'space-between',
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 1. HOSPITAL OPERATIONS COMMAND HEADER */}
      <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Building2 size={21} color="#0d9488" />
            <span style={{ fontWeight: 800, fontSize: 16, color: '#0f172a' }}>Hospital Portal:</span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {hospitals.map((h) => {
                const count = (snapshot?.incidents || []).filter(
                  (i) => i.assigned_hospital_id === h.id && i.status !== 'CASE_CLOSURE'
                ).length;
                const div = h.accepting_status === 'DIVERTED' || h.er_bays_avail <= 0;
                const active = h.id === hospital.id;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setSelectedHospId(h.id)}
                    className="btn"
                    style={{
                      minHeight: 36,
                      fontSize: 13,
                      padding: '4px 10px',
                      background: active ? '#0f1e36' : '#ffffff',
                      borderColor: active ? '#0f1e36' : div ? '#fca5a5' : '#cbd5e1',
                      color: active ? '#ffffff' : '#0f172a',
                    }}
                  >
                    <span>{h.code}</span>
                    {count > 0 && (
                      <span style={{ background: '#dc2626', color: '#fff', borderRadius: 99, padding: '1px 6px', fontSize: 11 }}>
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              className="badge"
              style={{
                background: hbStale ? '#fffbeb' : '#f0fdfa',
                color: hbStale ? '#b45309' : '#0f766e',
                borderColor: hbStale ? '#fde68a' : '#99f6e4',
              }}
            >
              <Radio size={12} /> {hbStale ? `UNVERIFIED / STALE (${hbAgeSec}s)` : `HEARTBEAT VERIFIED (${hbAgeSec}s ago)`}
            </span>
            <button
              type="button"
              className="btn btn-emerald"
              style={{ minHeight: 36, padding: '5px 11px', fontSize: 12.5 }}
              disabled={busy}
              onClick={() =>
                runSimple(
                  () => onConfirmHeartbeat(hospital.id, { updated_by: operatorName }),
                  `Readiness heartbeat verified for ${hospital.code}`
                )
              }
            >
              Confirm Heartbeat
            </button>
            <button type="button" className="btn btn-primary" style={{ minHeight: 36, padding: '5px 11px', fontSize: 12.5 }} onClick={() => setScanOpen(true)}>
              <ScanLine size={14} /> Scan QR Passport
            </button>
          </div>
        </div>

        {/* Hospital Dashboard Metrics */}
        <div className="grid-4" style={{ gap: 10 }}>
          <div className="card" style={{ padding: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b' }}>FACILITY &amp; TRAUMA LEVEL</div>
            <div style={{ fontSize: 14.5, fontWeight: 800, color: '#0f172a', marginTop: 2 }}>{hospital.name}</div>
            <div style={{ fontSize: 12, color: isDiverted ? '#dc2626' : '#0d9488', fontWeight: 700, marginTop: 2 }}>
              {hospital.trauma_level.replace('_', ' ')} · {isDiverted ? 'DIVERTED' : hospital.accepting_status}
            </div>
          </div>

          <div className="card" style={{ padding: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b' }}>INCOMING &amp; CAPACITY</div>
            <div className="mono" style={{ fontSize: 15, fontWeight: 800, color: '#0f1e36', marginTop: 2 }}>
              {incomingForHospital.length} Incoming · {hospital.er_bays_avail} ER · {hospital.icu_beds_avail} ICU
            </div>
            <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
              Ventilators: {hospital.ventilators_avail} · O2: {hospital.oxygen_avail ? 'Ready' : 'Low'}
            </div>
          </div>

          <div className="card" style={{ padding: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b' }}>DIAGNOSTICS &amp; SURGERY</div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0f172a', marginTop: 2 }}>
              CT: <span style={{ color: hospital.ct_ready ? '#0d9488' : '#dc2626' }}>{hospital.ct_ready ? 'READY' : 'OFF'}</span> · OT:{' '}
              <span style={{ color: hospital.ot_ready ? '#0d9488' : '#dc2626' }}>{hospital.ot_ready ? 'READY' : 'OFF'}</span>
            </div>
            <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
              Trauma Surg: {hospital.trauma_surgeon_avail ? 'On-Duty' : 'Off'} · ER Phys: {hospital.er_physician_avail ? 'On-Duty' : 'Off'}
            </div>
          </div>

          <div className="card" style={{ padding: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b' }}>BLOOD BANK (e-RAKTKOSH SANDBOX)</div>
            <div style={{ fontSize: 14, fontWeight: 800, color: hospital.blood_bank_status === 'DEPLETED' ? '#dc2626' : '#0d9488', marginTop: 2 }}>
              {hospital.blood_bank_status || 'AVAILABLE'} (O-: {hospital.blood_o_neg}u)
            </div>
            <div className="mono" style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
              Updated: {new Date(hospital.updated_at).toLocaleTimeString()}
            </div>
          </div>
        </div>

        {/* Workspace Tabs */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {[
            { id: 'INCOMING', label: `1. Incoming ER Board (${incomingForHospital.length})`, icon: Stethoscope },
            { id: 'READINESS', label: '2. Live Readiness & Audit', icon: Activity },
            { id: 'TRANSFER', label: '3. PHC-to-Tertiary Transfer Gate', icon: ArrowRightLeft },
            { id: 'SCHEMES', label: '4. Scheme & e-DAR Prep (Sandbox)', icon: FileSpreadsheet },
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
                  minHeight: 42,
                  background: active ? '#0f1e36' : '#ffffff',
                  borderColor: active ? '#0f1e36' : '#cbd5e1',
                  color: active ? '#ffffff' : '#0f172a',
                }}
              >
                <Icon size={15} /> {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {banner && (
        <div
          role="status"
          style={{
            padding: '11px 14px',
            borderRadius: 10,
            fontSize: 14,
            fontWeight: 600,
            background: banner.type === 'reroute' ? '#fffbeb' : banner.type === 'err' ? '#fef2f2' : '#f0fdfa',
            border: `1px solid ${banner.type === 'reroute' ? '#fcd34d' : banner.type === 'err' ? '#fecaca' : '#99f6e4'}`,
            color: banner.type === 'reroute' ? '#92400e' : banner.type === 'err' ? '#b91c1c' : '#0f766e',
          }}
        >
          {banner.text}
        </div>
      )}

      {/* TAB 1: INCOMING ER BOARD + BLOOD STANDBY ALERTS */}
      {activeTab === 'INCOMING' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Blood Standby Alert Banner */}
          {criticalBloodStandby.length > 0 && (
            <div className="panel" style={{ padding: 16, background: '#fef2f2', border: '2px solid #dc2626' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 15, color: '#991b1b' }}>
                  <Droplets size={19} color="#dc2626" />
                  BLOOD STANDBY ALERT ({criticalBloodStandby.length} Critical / Hemorrhaging Case Approaching)
                </div>
                <span className="badge" style={{ background: '#fffbeb', color: '#92400e', borderColor: '#fde68a' }}>
                  e-RaktKosh Sandbox Adapter (Simulated)
                </span>
              </div>
              <div style={{ fontSize: 13.5, color: '#7f1d1d', marginTop: 6 }}>
                Inventory at {hospital.code}: <strong>O-: {hospital.blood_o_neg} units</strong> · <strong>O+: {hospital.blood_o_pos} units</strong> · Status:{' '}
                <strong>{hospital.blood_bank_status || 'AVAILABLE'}</strong> (As of {new Date(hospital.updated_at).toLocaleTimeString()}).
                Patient blood group is displayed only after clinical lab confirmation.
              </div>
            </div>
          )}

          {incomingForHospital.length === 0 ? (
            <div className="panel" style={{ padding: 24, color: '#475569', fontSize: 15 }}>
              No active patients currently routed to <strong>{hospital.code}</strong>.
              {allPreAlerted.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0f1e36', marginBottom: 6 }}>
                    ACTIVE PRE-ALERTS AT OTHER NETWORK HOSPITALS:
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {allPreAlerted.map((inc) => (
                      <button
                        key={inc.id}
                        className="btn btn-ghost"
                        onClick={() => {
                          setSelectedHospId(inc.assigned_hospital_id);
                          onSelectIncident?.(inc.id);
                        }}
                      >
                        {inc.code} → {inc.assigned_hospital?.code} ({inc.status.replaceAll('_', ' ')})
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            incomingForHospital.map((inc) => {
              const latestV = inc.latest_vitals;
              const activePA = inc.pre_alerts?.find((p) => p.hospital_id === hospital.id && p.status !== 'REROUTED');
              const adm = inc.admission_packet;
              const bayLocked = activePA?.status === 'BAY_ASSIGNED';

              return (
                <div
                  key={inc.id}
                  className="panel"
                  style={{
                    padding: 18,
                    borderColor: inc.severity === 'CRITICAL' ? '#fca5a5' : '#99f6e4',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className="mono" style={{ fontWeight: 800, fontSize: 16, color: '#0f1e36' }}>{inc.code}</span>
                        <span className="badge" style={{ background: '#fef2f2', color: '#dc2626', borderColor: '#fecaca' }}>
                          {inc.severity} ({inc.triage_score}/100)
                        </span>
                        <span className="badge" style={{ background: '#f0fdfa', color: '#0f766e', borderColor: '#99f6e4' }}>
                          {activePA?.status || 'PRE-ALERT SENT'}
                        </span>
                      </div>
                      <div style={{ fontSize: 13.5, color: '#475569', marginTop: 4 }}>
                        Ambulance: <strong>{inc.assigned_ambulance?.call_sign || 'Pending'}</strong> · Vehicle Class:{' '}
                        <strong>{(inc.vehicle_category || inc.crash_type).replaceAll('_', ' ')}</strong> · Victims:{' '}
                        <strong>{inc.victims_count}</strong> · ETA:{' '}
                        <strong className="mono" style={{ color: '#0d9488' }}>
                          {inc.assigned_ambulance?.eta_minutes ? `${inc.assigned_ambulance.eta_minutes} min` : 'At Gate'}
                        </strong>
                      </div>
                      <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                        Required Facilities:{' '}
                        {inc.conscious_status === 'UNCONSCIOUS' ? 'CT + Neurosurgeon + ICU' : 'ER Trauma Bay + Ortho'}
                        {inc.bleeding_status === 'SEVERE' ? ' + Emergency OT + O- Blood' : ''}
                      </div>
                    </div>

                    {/* Confirmed Blood Group Indicator */}
                    <div className="card" style={{ padding: '8px 12px', minWidth: 210 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b' }}>CONFIRMED BLOOD GROUP</div>
                      {inc.confirmed_blood_group ? (
                        <div className="mono" style={{ fontSize: 16, fontWeight: 800, color: '#dc2626' }}>
                          {inc.confirmed_blood_group} (Clinically Confirmed)
                        </div>
                      ) : (
                        <div style={{ display: 'flex', gap: 6, marginTop: 4, alignItems: 'center' }}>
                          <select
                            aria-label="Confirm lab blood group"
                            className="select"
                            style={{ minHeight: 32, padding: '2px 6px', fontSize: 12 }}
                            value={bloodConfirmChoice}
                            onChange={(e) => setBloodConfirmChoice(e.target.value)}
                          >
                            {['O-', 'O+', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bg) => (
                              <option key={bg} value={bg}>{bg}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ minHeight: 32, padding: '3px 8px', fontSize: 11.5 }}
                            disabled={busy}
                            onClick={() =>
                              runSimple(
                                () => onConfirmBloodGroup(inc.id, bloodConfirmChoice, operatorName),
                                `Blood group ${bloodConfirmChoice} clinically confirmed`
                              )
                            }
                          >
                            Confirm Lab
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Vitals + Shock Index + MIST */}
                  <div className="grid-2" style={{ gap: 10 }}>
                    <div className="card" style={{ padding: 11, background: latestV?.shock_index >= 1 ? '#fef2f2' : '#f8fafc' }}>
                      <div style={{ fontSize: 11.5, fontWeight: 800, color: '#0f1e36', marginBottom: 4 }}>
                        <HeartPulse size={13} style={{ display: 'inline', marginRight: 4 }} color="#dc2626" />
                        VITALS &amp; SHOCK INDEX
                      </div>
                      {latestV ? (
                        <div className="mono" style={{ fontSize: 13, fontWeight: 700 }}>
                          HR {latestV.hr} · BP {latestV.bp_sys}/{latestV.bp_dia} · SpO2 {latestV.spo2}% · GCS {latestV.gcs} ·{' '}
                          <span style={{ color: latestV.shock_index >= 1 ? '#dc2626' : '#0d9488' }}>
                            SI {latestV.shock_index}
                          </span>
                        </div>
                      ) : (
                        <div style={{ fontSize: 13, color: '#64748b' }}>Awaiting EMT vitals transmission.</div>
                      )}
                    </div>

                    <div className="card" style={{ padding: 11, background: '#eff6ff', borderColor: '#bfdbfe' }}>
                      <div style={{ fontSize: 11.5, fontWeight: 800, color: '#0f1e36', marginBottom: 4 }}>MIST SUMMARY</div>
                      {inc.mist_report ? (
                        <div style={{ fontSize: 12.5, color: '#0f172a' }}>
                          <strong>M:</strong> {inc.mist_report.M} · <strong>I:</strong> {inc.mist_report.I} · <strong>T:</strong> {inc.mist_report.T}
                        </div>
                      ) : (
                        <div style={{ fontSize: 12.5, color: '#475569' }}>
                          Preliminary: {inc.crash_type.replaceAll('_', ' ')} ({inc.admission_packet?.injuries?.join(', ')})
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Request Info + Bay Assignment + Admission Controls */}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <select
                      className="select"
                      style={{ flex: 1, minWidth: 180 }}
                      value={bayChoice}
                      onChange={(e) => setBayChoice(e.target.value)}
                      disabled={bayLocked}
                    >
                      <option value="Red Resus Bay 1">Red Resus Bay 1 (Polytrauma)</option>
                      <option value="Neuro Trauma Bay 2">Neuro Trauma Bay 2 (Head/Spine)</option>
                      <option value="Ortho / Vascular Bay 3">Ortho / Vascular Bay 3</option>
                    </select>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy || bayLocked}
                      onClick={() =>
                        runSimple(
                          () => onAckPreAlert(inc.id, bayChoice, inc.bleeding_status === 'SEVERE' ? 2 : 0),
                          `Accepted case ${inc.code} & locked ${bayChoice}`
                        )
                      }
                    >
                      <ClipboardCheck size={15} /> {bayLocked ? `Accepted (${activePA.assigned_bay})` : 'Accept Case & Lock Bay'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={busy}
                      onClick={() =>
                        runSimple(
                          () => onRequestInfo(inc.id, infoQuestion, operatorName),
                          `Information request sent to ${inc.assigned_ambulance?.call_sign || 'EMT crew'}`
                        )
                      }
                    >
                      <HelpCircle size={15} /> Request Info
                    </button>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-amber"
                      disabled={busy || ['PATIENT_ARRIVAL', 'ADMISSION', 'CASE_CLOSURE'].includes(inc.status)}
                      onClick={() => runSimple(() => onConfirmArrival(inc.id), 'Ambulance marked as arrived at ER gate')}
                    >
                      Mark Arrived
                    </button>
                    <button
                      type="button"
                      className="btn btn-emerald"
                      disabled={busy || ['ADMISSION', 'CASE_CLOSURE'].includes(inc.status)}
                      onClick={() => onAdmitPatient(inc.id)}
                    >
                      Mark Admitted ({adm?.er_mrn || 'Issue MRN'})
                    </button>
                    <button
                      type="button"
                      className="btn btn-violet"
                      disabled={busy || inc.status === 'CASE_CLOSURE'}
                      onClick={() => setConfirmAction({ type: 'CLOSE', incidentId: inc.id, code: inc.code })}
                    >
                      Close Case
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: LIVE READINESS MANAGEMENT & AUDIT TRAIL */}
      {activeTab === 'READINESS' && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <div className="panel" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#0f172a' }}>
                Live Readiness Management ({hospital.code})
              </h2>
              <div style={{ fontSize: 13, color: '#475569' }}>
                Every toggle logs previous/new state, operator, and timestamp, and broadcasts to Ambulances &amp; Control Room.
              </div>
            </div>

            <div className="grid-2" style={{ gap: 10 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Authorized Operator</label>
                <input className="input" value={operatorName} onChange={(e) => setOperatorName(e.target.value)} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Heartbeat Interval</label>
                <select
                  className="select"
                  value={hospital.heartbeat_interval_sec || 60}
                  onChange={(e) => runCapUpdate({ heartbeat_interval_sec: Number(e.target.value) })}
                >
                  <option value={30}>Every 30 seconds</option>
                  <option value={60}>Every 60 seconds</option>
                  <option value={120}>Every 2 minutes</option>
                  <option value={300}>Every 5 minutes</option>
                </select>
              </div>
            </div>

            {/* One-Tap Facility Toggles */}
            <div className="grid-2" style={{ gap: 8 }}>
              {[
                { label: 'CT Scanner', key: 'ct_ready', val: Boolean(hospital.ct_ready) },
                { label: 'Emergency OT', key: 'ot_ready', val: Boolean(hospital.ot_ready) },
                { label: 'Trauma Surgeon', key: 'trauma_surgeon_avail', val: Boolean(hospital.trauma_surgeon_avail ?? 1) },
                { label: 'Emergency Physician', key: 'er_physician_avail', val: Boolean(hospital.er_physician_avail ?? 1) },
                { label: 'Oxygen Supply', key: 'oxygen_avail', val: Boolean(hospital.oxygen_avail ?? 1) },
                { label: 'Neurosurgeon', key: 'neuro_on_duty', val: Boolean(hospital.neuro_on_duty) },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  disabled={busy}
                  onClick={() => runCapUpdate({ [t.key]: !t.val })}
                  className="btn"
                  style={toggleBtnStyle(t.val)}
                >
                  <span>{t.label}</span>
                  <span>{t.val ? 'READY' : 'UNAVAILABLE'}</span>
                </button>
              ))}
            </div>

            {/* Capacity Counters */}
            <div className="grid-2" style={{ gap: 10 }}>
              {[
                { label: 'ICU Beds Free', key: 'icu_beds_avail', val: hospital.icu_beds_avail, max: hospital.icu_beds_total },
                { label: 'ER Bays Free', key: 'er_bays_avail', val: hospital.er_bays_avail, max: hospital.er_bays_total },
                { label: 'Ventilators Free', key: 'ventilators_avail', val: hospital.ventilators_avail, max: 16 },
                { label: 'O- Blood Units', key: 'blood_o_neg', val: hospital.blood_o_neg, max: 25 },
              ].map((c) => (
                <div key={c.key} className="card" style={{ padding: 11 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b' }}>{c.label.toUpperCase()}</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
                    <button type="button" className="btn btn-ghost" style={{ minHeight: 34 }} disabled={busy || c.val <= 0} onClick={() => runCapUpdate({ [c.key]: c.val - 1 })}>-</button>
                    <span className="mono" style={{ fontSize: 20, fontWeight: 800, color: c.val === 0 ? '#dc2626' : '#0d9488' }}>
                      {c.val}/{c.max}
                    </span>
                    <button type="button" className="btn btn-ghost" style={{ minHeight: 34 }} disabled={busy || c.val >= c.max} onClick={() => runCapUpdate({ [c.key]: c.val + 1 })}>+</button>
                  </div>
                </div>
              ))}
            </div>

            {/* Blood Bank Status & Diversion */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <select
                aria-label="Blood bank status"
                className="select"
                style={{ flex: 1 }}
                value={hospital.blood_bank_status || 'AVAILABLE'}
                onChange={(e) => runCapUpdate({ blood_bank_status: e.target.value })}
              >
                <option value="AVAILABLE">Blood Bank: AVAILABLE</option>
                <option value="CRITICAL">Blood Bank: CRITICAL LOW</option>
                <option value="DEPLETED">Blood Bank: DEPLETED</option>
              </select>
              <button
                type="button"
                className="btn btn-emerald"
                disabled={busy || hospital.accepting_status === 'ACCEPTING'}
                onClick={() => runCapUpdate({ accepting_status: 'ACCEPTING', er_bays_avail: Math.max(2, hospital.er_bays_avail) })}
              >
                Accepting
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={busy || hospital.accepting_status === 'DIVERTED'}
                onClick={() => setConfirmAction({ type: 'DIVERT' })}
              >
                Declare Diversion
              </button>
            </div>
          </div>

          {/* Readiness Change Audit Trail */}
          <div className="panel" style={{ padding: 18 }}>
            <h2 style={{ margin: '0 0 10px', fontSize: 17, fontWeight: 800, color: '#0f172a' }}>
              Readiness Audit Log ({hospital.readiness_logs?.length || 0})
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 480, overflowY: 'auto' }}>
              {(hospital.readiness_logs || []).length === 0 ? (
                <div style={{ fontSize: 14, color: '#64748b' }}>No readiness toggles recorded yet in this session.</div>
              ) : (
                hospital.readiness_logs.map((log) => (
                  <div key={log.id} className="card" style={{ padding: 10, fontSize: 13 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, color: '#0f1e36' }}>
                      <span>{log.field_name}</span>
                      <span className="mono" style={{ fontSize: 11.5, color: '#64748b' }}>
                        {new Date(log.created_at).toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="mono" style={{ fontSize: 12.5, marginTop: 2 }}>
                      {log.previous_state} → <strong style={{ color: '#0d9488' }}>{log.new_state}</strong>
                    </div>
                    <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>Updated by: {log.updated_by}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PHC-TO-TERTIARY TRANSFER GATE */}
      {activeTab === 'TRANSFER' && (
        <TransferGateTab
          hospital={hospital}
          hospitals={hospitals}
          incident={incomingForHospital[0] || selectedIncident}
          busy={busy}
          onCreateTransfer={(incId, payload) =>
            runSimple(
              () => onCreateTransfer(incId, payload),
              'PHC-to-Tertiary Transfer Approved & Receiving Facility Pre-Alerted!'
            )
          }
        />
      )}

      {/* TAB 4: SCHEME & e-DAR PREPARATION (SANDBOX) */}
      {activeTab === 'SCHEMES' && (
        <SchemeAutomationTab
          hospital={hospital}
          incident={incomingForHospital[0] || selectedIncident}
          busy={busy}
          onPrepareScheme={(incId, payload) =>
            runSimple(
              () => onPrepareScheme(incId, payload),
              `Saved ${payload.scheme_type} Sandbox preparation draft (clinical admission unaffected).`
            )
          }
        />
      )}

      <TraumaPassportModal
        open={scanOpen}
        mode="SCAN"
        incident={incomingForHospital[0] || selectedIncident}
        onClose={() => setScanOpen(false)}
        onScannedPassport={async (passport) => {
          await onImportPassport(passport.incident_id, passport, operatorName);
          setBanner({
            type: 'ok',
            text: `Verified Offline QR Trauma Passport imported for ${passport.code} (v${passport.schema_version}, Integrity OK).`,
          });
          if (passport.incident_id) onSelectIncident?.(passport.incident_id);
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmAction?.type === 'DIVERT' ? `Declare ER Diversion on ${hospital.code}?` : `Close Case ${confirmAction?.code}?`}
        message={
          confirmAction?.type === 'DIVERT'
            ? 'Declaring diversion immediately blocks new matches and automatically reroutes in-transit ambulances assigned to this hospital.'
            : 'Closing this case finalizes the lifecycle and releases the assigned ambulance back to AVAILABLE.'
        }
        confirmLabel={confirmAction?.type === 'DIVERT' ? 'Declare Diversion' : 'Close Case'}
        tone={confirmAction?.type === 'DIVERT' ? 'danger' : 'warning'}
        onConfirm={() => {
          const act = confirmAction;
          setConfirmAction(null);
          if (act.type === 'DIVERT') runCapUpdate({ accepting_status: 'DIVERTED' });
          else if (act.type === 'CLOSE') onCloseCase(act.incidentId, closureOutcome);
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
