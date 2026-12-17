import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Ambulance,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Cpu,
  FileCheck2,
  Info,
  MapPin,
  Play,
  QrCode,
  Radio,
  RotateCcw,
  ScanLine,
  ShieldAlert,
  SlidersHorizontal,
  Wifi,
  WifiOff,
} from 'lucide-react';
import TacticalMap from './TacticalMap.jsx';
import GoldenHourTimelineTab from './control/GoldenHourTimelineTab.jsx';
import DemoControlPanel from './DemoControlPanel.jsx';
import ConfirmDialog from './ConfirmDialog.jsx';
import { generateTraumaPassportQr, parseAndVerifyTraumaPassport } from '../utils/traumaPassport.js';

function formatTimer(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export default function GuidedDemoPage({
  snapshot,
  selectedIncident,
  onSelectIncident,
  onSubmitReport,
  onDispatchAmbulance,
  onUpdateAmbulanceStatus,
  onRespondToDispatch,
  onSaveEmtTriage,
  onTransmitMist,
  onImportPassport,
  onRecordVitals,
  onMatchHospital,
  onAckPreAlert,
  onConfirmArrival,
  onAdmitPatient,
  onCloseCase,
  onUpdateCapacity,
  onTriggerScenario,
  onResetDemo,
  onSetNetworkMode,
  onToggleNetworkLoss,
  networkMode = 'ONLINE',
}) {
  const [busyKey, setBusyKey] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [demoStarted, setDemoStarted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Walkthrough local state for Scenario 1-8 visual proof & reproducibility
  const [demoIncidentId, setDemoIncidentId] = useState(null);
  const [gpsFix, setGpsFix] = useState(null);
  const [qrBundle, setQrBundle] = useState(null);
  const [qrScanConfirmed, setQrScanConfirmed] = useState(null);
  const [ctFailureTriggered, setCtFailureTriggered] = useState(false);
  const [showSandboxControls, setShowSandboxControls] = useState(false);

  useEffect(() => {
    if (!demoStarted) return;
    const t = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [demoStarted]);

  const demoIncident =
    (demoIncidentId && snapshot?.incidents?.find((i) => i.id === demoIncidentId)) || selectedIncident || null;

  const hospitals = snapshot?.hospitals || [];
  const ambulances = snapshot?.ambulances || [];
  const mduGrh = hospitals.find((h) => h.id === 'hosp-mdu-grh') || hospitals[0];

  const rankings = demoIncident?.hospital_rankings || [];
  const bestAmb = demoIncident?.ambulance_rankings?.find((a) => a.eligible);
  const bestHosp = rankings.find((h) => h.eligible);
  const assignedAmb = demoIncident?.assigned_ambulance;
  const assignedHosp = demoIncident?.assigned_hospital;
  const activePA = demoIncident?.pre_alerts?.find(
    (p) => p.hospital_id === demoIncident?.assigned_hospital_id && p.status !== 'REROUTED'
  );

  const runStep = async (key, fn) => {
    setErrorMsg(null);
    setDemoStarted(true);
    setBusyKey(key);
    try {
      await fn();
    } catch (err) {
      setErrorMsg(err?.message || 'Action failed during walkthrough');
    } finally {
      setBusyKey(null);
    }
  };

  // Scenario completion flags (derived from live authoritative state + explicit step artifacts)
  const s1Done = Boolean(demoIncident && (demoIncidentId || gpsFix));
  const s2Done = Boolean(s1Done && demoIncident?.assigned_ambulance_id);
  const s3Done = Boolean(s2Done && demoIncident?.emt_triage && demoIncident?.latest_vitals);
  const s4Done = Boolean(s3Done && (demoIncident?.assigned_hospital_id || rankings.length > 0));
  const s5Done = Boolean(
    ctFailureTriggered || (mduGrh && Number(mduGrh.ct_ready) === 0 && demoIncident?.assigned_hospital_id !== 'hosp-mdu-grh')
  );
  const s6Done = Boolean(demoIncident?.mist_report && demoIncident?.assigned_hospital_id);
  const s7Done = Boolean(qrScanConfirmed || (demoIncident?.imported_passport_hashes?.length || 0) > 0);
  const s8Done = Boolean(demoIncident?.status === 'CASE_CLOSURE' && demoIncident?.admitted_at);

  const completedCount = [s1Done, s2Done, s3Done, s4Done, s5Done, s6Done, s7Done, s8Done].filter(Boolean).length;

  // Scenario handlers
  const handleScenario1Report = () =>
    runStep('s1', async () => {
      if (networkMode === 'OFFLINE' && onSetNetworkMode) {
        onSetNetworkMode('ONLINE');
      }
      const fix = { lat: 9.9258, lng: 78.1010, accuracy: 8, capturedAt: new Date().toISOString() };
      setGpsFix(fix);
      setQrBundle(null);
      setQrScanConfirmed(null);
      setCtFailureTriggered(false);
      const res = await onSubmitReport({
        crash_type: 'TWO_WHEELER',
        vehicle_category: 'TWO_WHEELER',
        victims_count: 1,
        conscious_status: 'UNCONSCIOUS',
        bleeding_status: 'SEVERE',
        trapped_status: 'NOT_TRAPPED',
        airway_risk: true,
        location_lat: fix.lat,
        location_lng: fix.lng,
        location_verified: true,
        location_label: 'Arapalayam Cross Junction — West Madurai Corridor (Demo)',
        landmark: 'Opposite Arapalayam Bus Terminus',
        reported_by: 'Citizen Good Samaritan (Live Demo)',
        network_mode: 'ONLINE',
        notes: 'Two-wheeler high-speed collision; helmet displaced, suspected head injury.',
      });
      if (res?.incident?.id) {
        setDemoIncidentId(res.incident.id);
        onSelectIncident?.(res.incident.id);
      }
    });

  const handleScenario2Dispatch = () =>
    runStep('s2', async () => {
      if (!demoIncident) throw new Error('Complete Scenario 1 first.');
      const unit = bestAmb || ambulances.find((a) => a.status === 'AVAILABLE');
      if (!unit) throw new Error('No available ambulance unit; click Reset Demo.');
      await onDispatchAmbulance(demoIncident.id, unit.id, 'CONTROL_ROOM', 'Madurai 112 Control Room');
    });

  const handleScenario3Triage = () =>
    runStep('s3', async () => {
      if (!demoIncident || !assignedAmb) throw new Error('Assign an ambulance in Scenario 2 first.');
      if (demoIncident.status === 'DISPATCH' && onRespondToDispatch) {
        await onRespondToDispatch(demoIncident.id, 'ACCEPT', null, assignedAmb.emt_name);
      }
      if (!['ON_SCENE', 'TRANSPORTING', 'AT_HOSPITAL'].includes(assignedAmb.status)) {
        await onUpdateAmbulanceStatus(demoIncident.id, 'ON_SCENE', assignedAmb.emt_name);
      }
      if (onSaveEmtTriage) {
        await onSaveEmtTriage(demoIncident.id, {
          avpu: 'P',
          airway: 'COMPROMISED',
          breathing: 'ABNORMAL',
          bleeding: 'SEVERE',
          mechanism: 'TWO_WHEELER_FALL',
          suspected_injuries: ['Head / TBI', 'Chest / Thoracic'],
          clinical_note: 'EMT tap triage observation recorded at scene; airway suctioned.',
          actor_name: assignedAmb.emt_name,
        });
      }
      await onRecordVitals(demoIncident.id, {
        ambulance_id: assignedAmb.id,
        actor_name: assignedAmb.emt_name,
        hr: 128,
        spo2: 89,
        bp_sys: 88,
        bp_dia: 56,
        gcs: 9,
        resp_rate: 25,
        temperature_c: 36.4,
        interventions: ['C-Spine Collar', 'O2 Non-Rebreather 12L/m', 'IV Crystalloid NS'],
      });
    });

  const handleScenario4Match = () =>
    runStep('s4', async () => {
      if (!demoIncident) throw new Error('Run Scenarios 1–3 first.');
      const target = bestHosp || rankings.find((h) => h.eligible);
      if (!target) throw new Error('No clinically eligible hospital available.');
      await onMatchHospital(demoIncident.id, target.id, 'AMBULANCE', 'SETU 112 Explainable Matcher');
    });

  const handleScenario5ToggleCtFailure = () =>
    runStep('s5', async () => {
      if (!mduGrh) throw new Error('MDU-GRH hospital record not found.');
      const nextCt = Number(mduGrh.ct_ready) === 1 ? false : true;
      const res = await onUpdateCapacity(mduGrh.id, { ct_ready: nextCt });
      if (!nextCt) {
        setCtFailureTriggered(true);
        const alreadyRerouted = res?.reroutes?.some((r) => r.incident_id === demoIncident?.id);
        if (!alreadyRerouted && demoIncident && demoIncident.assigned_hospital_id === mduGrh.id) {
          const fallback = rankings.find((h) => h.eligible && h.id !== mduGrh.id);
          if (fallback) {
            await onMatchHospital(demoIncident.id, fallback.id, 'ORCHESTRATOR', 'Real-Time CT Failure Recalculation');
          }
        }
      }
    });

  const handleScenario6PreAlert = () =>
    runStep('s6', async () => {
      if (!demoIncident) throw new Error('Run previous scenarios first.');
      if (!demoIncident.assigned_hospital_id && bestHosp) {
        await onMatchHospital(demoIncident.id, bestHosp.id, 'AMBULANCE', 'SETU 112 Matcher');
      }
      if (assignedAmb && !['TRANSPORTING', 'AT_HOSPITAL'].includes(assignedAmb.status)) {
        await onUpdateAmbulanceStatus(demoIncident.id, 'TRANSPORTING', assignedAmb.emt_name);
      }
      const v = demoIncident.latest_vitals;
      if (onTransmitMist) {
        await onTransmitMist(demoIncident.id, {
          M: 'Two-wheeler collision at Arapalayam Cross Junction, Madurai',
          I: 'Suspected Head / TBI, Thoracic contusion, Severe hemorrhage',
          S: v
            ? `HR ${v.hr} bpm, BP ${v.bp_sys}/${v.bp_dia} mmHg (SI ${v.shock_index}), SpO2 ${v.spo2}%, GCS ${v.gcs}`
            : 'HR 128, BP 88/56 (SI 1.45), SpO2 89%, GCS 9',
          T: 'C-Spine Collar, O2 Non-Rebreather 12L/m, Large-bore IV NS',
          actor_name: assignedAmb?.emt_name || 'EMT Crew',
        });
      }
    });

  const handleScenario7Disconnect = () =>
    runStep('s7a', async () => {
      onSetNetworkMode?.('OFFLINE');
    });

  const handleScenario7GenerateQr = () =>
    runStep('s7b', async () => {
      if (!demoIncident) throw new Error('Create & triage an incident first.');
      const res = await generateTraumaPassportQr(demoIncident);
      setQrBundle(res);
    });

  const handleScenario7ScanAtHospital = () =>
    runStep('s7c', async () => {
      if (!demoIncident) throw new Error('No incident active.');
      let bundle = qrBundle;
      if (!bundle) {
        bundle = await generateTraumaPassportQr(demoIncident);
        setQrBundle(bundle);
      }
      const verified = await parseAndVerifyTraumaPassport(bundle.serialized);
      const hospName = `${assignedHosp?.code || 'ER'} Triage Scanner`;
      if (onImportPassport) {
        await onImportPassport(demoIncident.id, verified, hospName);
      }
      setQrScanConfirmed({
        scannedAt: new Date().toISOString(),
        hospital: hospName,
        hash: verified.integrity_hash,
        schema: verified.schema_version,
      });
    });

  const handleScenario8Close = () =>
    runStep('s8', async () => {
      if (!demoIncident) throw new Error('Run earlier scenarios first.');
      if (networkMode === 'OFFLINE' && onSetNetworkMode) {
        onSetNetworkMode('ONLINE');
      }
      if (!demoIncident.assigned_hospital_id && bestHosp) {
        await onMatchHospital(demoIncident.id, bestHosp.id, 'CONTROL_ROOM', 'Walkthrough Final Match');
      }
      if (activePA?.status !== 'BAY_ASSIGNED') {
        await onAckPreAlert(demoIncident.id, 'Red Resuscitation Bay 1', 2);
      }
      if (!['PATIENT_ARRIVAL', 'ADMISSION', 'CASE_CLOSURE'].includes(demoIncident.status)) {
        await onConfirmArrival(demoIncident.id);
      }
      if (!['ADMISSION', 'CASE_CLOSURE'].includes(demoIncident.status)) {
        await onAdmitPatient(demoIncident.id);
      }
      if (demoIncident.status !== 'CASE_CLOSURE') {
        await onCloseCase(demoIncident.id, 'STABILIZED_IN_TRAUMA_ICU');
      }
    });

  const handleFullReset = async () => {
    setConfirmReset(false);
    setBusyKey('reset');
    setErrorMsg(null);
    try {
      await onResetDemo();
      setDemoIncidentId(null);
      setGpsFix(null);
      setQrBundle(null);
      setQrScanConfirmed(null);
      setCtFailureTriggered(false);
      setDemoStarted(false);
      setElapsedSec(0);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Walkthrough Command Header */}
      <div className="panel" style={{ padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 14 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
              <span className="badge" style={{ background: '#0f1e36', color: '#ffffff', borderColor: '#0f1e36' }}>
                LIVE 5-MINUTE GUIDED DEMO (/demo)
              </span>
              <span className="badge" style={{ background: '#fef3c7', color: '#92400e', borderColor: '#fcd34d', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Info size={12} /> Fictional Madurai Demonstration Data
              </span>
              {demoIncident && (
                <span className="badge mono" style={{ background: '#f0fdfa', color: '#0f766e', borderColor: '#99f6e4' }}>
                  Active Demo Case: {demoIncident.code} ({demoIncident.status.replaceAll('_', ' ')})
                </span>
              )}
            </div>
            <h1 style={{ margin: '4px 0', fontSize: 22, fontWeight: 800, color: '#0f172a' }}>
              End-to-End Post-Crash Golden Hour Walkthrough
            </h1>
            <p style={{ margin: 0, fontSize: 14, color: '#475569' }}>
              Execute Scenarios 1–8 sequentially (~5 minutes total) across Citizen, Control Room, Ambulance, and Hospital ER portals—every button mutates real platform state.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div
              className="card"
              style={{
                padding: '8px 14px',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                background: '#f8fafc',
              }}
            >
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b' }}>ELAPSED / TARGET</div>
                <div className="mono" style={{ fontSize: 16, fontWeight: 800, color: '#0f1e36' }}>
                  {formatTimer(elapsedSec)} <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>/ 05:00</span>
                </div>
              </div>
              <div style={{ width: 1, height: 28, background: '#cbd5e1' }} />
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b' }}>PROGRESS</div>
                <div className="mono" style={{ fontSize: 16, fontWeight: 800, color: completedCount === 8 ? '#0d9488' : '#0f1e36' }}>
                  {completedCount} / 8 Scenarios
                </div>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setShowSandboxControls((v) => !v)}
            >
              <SlidersHorizontal size={15} /> {showSandboxControls ? 'Hide Chaos Panel' : '11-Control Chaos Panel'}
            </button>

            <button
              type="button"
              disabled={Boolean(busyKey)}
              className="btn btn-danger"
              onClick={() => setConfirmReset(true)}
            >
              <RotateCcw size={15} /> Reset Demo
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div style={{ marginTop: 14, height: 8, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden' }}>
          <div
            style={{
              width: `${(completedCount / 8) * 100}%`,
              height: '100%',
              background: completedCount === 8 ? '#0d9488' : '#0f1e36',
              transition: 'width 0.25s ease',
            }}
          />
        </div>

        {errorMsg && (
          <div
            role="alert"
            style={{
              marginTop: 12,
              padding: '10px 14px',
              borderRadius: 8,
              background: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#b91c1c',
              fontSize: 13.5,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <AlertTriangle size={16} /> {errorMsg}
          </div>
        )}
      </div>

      {showSandboxControls && (
        <DemoControlPanel
          onTriggerScenario={onTriggerScenario}
          onResetDemo={handleFullReset}
          onToggleNetworkLoss={onToggleNetworkLoss}
          networkMode={networkMode}
        />
      )}

      {/* 8 Guided Scenarios */}
      <div className="grid-2" style={{ gap: 14, alignItems: 'stretch' }}>
        {/* SCENARIO 1: CRASH REPORTING */}
        <div
          className="panel"
          style={{
            padding: 18,
            borderColor: s1Done ? '#0d9488' : '#cbd5e1',
            background: s1Done ? '#f0fdfa' : '#ffffff',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span className="mono" style={{ fontSize: 12, fontWeight: 800, color: '#dc2626' }}>
                SCENARIO 1 · CITIZEN (/sos)
              </span>
              <span className="badge" style={{ background: s1Done ? '#ccfbf1' : '#f1f5f9', color: s1Done ? '#0f766e' : '#475569' }}>
                {s1Done ? 'DONE' : '~30 sec'}
              </span>
            </div>
            <h2 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 800 }}>Crash Reporting (Two-Wheeler + GPS)</h2>
            <p style={{ margin: '0 0 10px', fontSize: 13.5, color: '#475569' }}>
              Citizen captures live GPS coordinates at Arapalayam Cross Junction and registers a two-wheeler crash incident.
            </p>
            {s1Done && demoIncident && (
              <div className="card" style={{ padding: 10, fontSize: 12.5, background: '#ffffff', borderColor: '#99f6e4' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                  <span style={{ color: '#0f766e' }}>GPS Captured &amp; Verified (±{gpsFix?.accuracy || 8}m)</span>
                  <span className="mono">{demoIncident.code}</span>
                </div>
                <div className="mono" style={{ marginTop: 4, color: '#334155' }}>
                  Lat {Number(demoIncident.location_lat).toFixed(4)}, Lng {Number(demoIncident.location_lng).toFixed(4)} · {demoIncident.severity} (Score {demoIncident.triage_score})
                </div>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" disabled={Boolean(busyKey)} className="btn btn-danger" style={{ flex: 1 }} onClick={handleScenario1Report}>
              <MapPin size={15} /> {busyKey === 's1' ? 'Capturing GPS...' : 'Report Two-Wheeler Crash'}
            </button>
            <Link to="/sos" className="btn btn-ghost">
              Open /sos <ArrowUpRight size={14} />
            </Link>
          </div>
        </div>

        {/* SCENARIO 2: CONTROL ROOM DISPATCH */}
        <div
          className="panel"
          style={{
            padding: 18,
            borderColor: s2Done ? '#0d9488' : '#cbd5e1',
            background: s2Done ? '#f0fdfa' : '#ffffff',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span className="mono" style={{ fontSize: 12, fontWeight: 800, color: '#0f1e36' }}>
                SCENARIO 2 · CONTROL ROOM (/control)
              </span>
              <span className="badge" style={{ background: s2Done ? '#ccfbf1' : '#f1f5f9', color: s2Done ? '#0f766e' : '#475569' }}>
                {s2Done ? 'DONE' : '~30 sec'}
              </span>
            </div>
            <h2 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 800 }}>Control Room Map &amp; Ambulance Dispatch</h2>
            <p style={{ margin: '0 0 10px', fontSize: 13.5, color: '#475569' }}>
              New crash appears live on the Madurai Tactical Map below; Control Room assigns the highest-scoring ambulance unit.
            </p>
            {s2Done && assignedAmb && (
              <div className="card" style={{ padding: 10, fontSize: 12.5, background: '#ffffff', borderColor: '#99f6e4' }}>
                <div style={{ fontWeight: 700, color: '#0f766e' }}>
                  Dispatched: {assignedAmb.call_sign} ({assignedAmb.unit_type})
                </div>
                <div style={{ marginTop: 3, color: '#334155' }}>
                  Crew: {assignedAmb.emt_name} · ETA {assignedAmb.eta_minutes ?? 5} min
                </div>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={Boolean(busyKey) || !s1Done || Boolean(demoIncident?.assigned_ambulance_id)}
              className="btn btn-primary"
              style={{ flex: 1 }}
              onClick={handleScenario2Dispatch}
            >
              <Radio size={15} />{' '}
              {demoIncident?.assigned_ambulance_id
                ? `Assigned ${assignedAmb?.call_sign}`
                : bestAmb
                  ? `Dispatch ${bestAmb.call_sign} (${bestAmb.eta_minutes}m)`
                  : 'Assign Best Ambulance'}
            </button>
            <Link to="/control" className="btn btn-ghost">
              Open /control <ArrowUpRight size={14} />
            </Link>
          </div>
        </div>

        {/* SCENARIO 3: AMBULANCE TRIAGE */}
        <div
          className="panel"
          style={{
            padding: 18,
            borderColor: s3Done ? '#0d9488' : '#cbd5e1',
            background: s3Done ? '#f0fdfa' : '#ffffff',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span className="mono" style={{ fontSize: 12, fontWeight: 800, color: '#b45309' }}>
                SCENARIO 3 · AMBULANCE (/ambulance)
              </span>
              <span className="badge" style={{ background: s3Done ? '#ccfbf1' : '#f1f5f9', color: s3Done ? '#0f766e' : '#475569' }}>
                {s3Done ? 'DONE' : '~45 sec'}
              </span>
            </div>
            <h2 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 800 }}>Dispatch Acceptance, Visual Triage &amp; Vitals</h2>
            <p style={{ margin: '0 0 10px', fontSize: 13.5, color: '#475569' }}>
              Ambulance crew accepts dispatch, completes tap-driven AVPU/ABC triage, and records vitals with Shock Index calculation.
            </p>
            {s3Done && demoIncident?.latest_vitals && (
              <div className="card" style={{ padding: 10, fontSize: 12.5, background: '#ffffff', borderColor: '#99f6e4' }}>
                <div style={{ fontWeight: 700, color: '#0f172a' }}>
                  AVPU: {demoIncident.emt_triage?.avpu} · Airway: {demoIncident.emt_triage?.airway} · Bleeding: {demoIncident.emt_triage?.bleeding}
                </div>
                <div className="mono" style={{ marginTop: 4, color: '#dc2626', fontWeight: 700 }}>
                  HR {demoIncident.latest_vitals.hr} · BP {demoIncident.latest_vitals.bp_sys}/{demoIncident.latest_vitals.bp_dia} · SpO2 {demoIncident.latest_vitals.spo2}% · Shock Index {demoIncident.latest_vitals.shock_index}
                </div>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={Boolean(busyKey) || !s2Done}
              className="btn btn-amber"
              style={{ flex: 1 }}
              onClick={handleScenario3Triage}
            >
              <Ambulance size={15} /> {busyKey === 's3' ? 'Recording Triage...' : 'Accept Case, Visual Triage & Vitals'}
            </button>
            <Link to="/ambulance" className="btn btn-ghost">
              Open /ambulance <ArrowUpRight size={14} />
            </Link>
          </div>
        </div>

        {/* SCENARIO 4: HOSPITAL INTELLIGENCE */}
        <div
          className="panel"
          style={{
            padding: 18,
            borderColor: demoIncident?.assigned_hospital_id ? '#0d9488' : '#cbd5e1',
            background: demoIncident?.assigned_hospital_id ? '#f0fdfa' : '#ffffff',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span className="mono" style={{ fontSize: 12, fontWeight: 800, color: '#0d9488' }}>
                SCENARIO 4 · HOSPITAL INTELLIGENCE
              </span>
              <span className="badge" style={{ background: demoIncident?.assigned_hospital_id ? '#ccfbf1' : '#f1f5f9', color: demoIncident?.assigned_hospital_id ? '#0f766e' : '#475569' }}>
                {demoIncident?.assigned_hospital_id ? 'MATCHED' : '~45 sec'}
              </span>
            </div>
            <h2 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 800 }}>Nearest vs. Clinically Suitable Hospital</h2>
            <p style={{ margin: '0 0 8px', fontSize: 13.5, color: '#475569' }}>
              Explainable scoring engine filters out the nearest facility if it lacks CT/Neuro/OT readiness for Head/TBI trauma.
            </p>
            {demoIncident?.nearest_vs_suitable && (
              <div className="card" style={{ padding: 10, fontSize: 12, background: '#ffffff', borderColor: '#cbd5e1', marginBottom: 8 }}>
                <div style={{ fontWeight: 700, color: '#0f1e36', marginBottom: 4 }}>
                  {demoIncident.nearest_vs_suitable.comparison_explanation}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {rankings.slice(0, 3).map((h) => (
                    <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 6, color: h.eligible ? '#0f766e' : '#b91c1c' }}>
                      <span>
                        <strong>{h.code}</strong> ({h.trauma_level.replace('_', ' ')}, {h.eta_minutes}m)
                      </span>
                      <span className="mono" style={{ fontWeight: 700 }}>
                        {h.eligible ? `ELIGIBLE · Score ${h.match_score}` : `REJECTED (${h.rejection_reason})`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={Boolean(busyKey) || !s3Done || !bestHosp}
              className="btn btn-teal"
              style={{ flex: 1 }}
              onClick={handleScenario4Match}
            >
              <Building2 size={15} />{' '}
              {demoIncident?.assigned_hospital_id
                ? `Locked: ${assignedHosp?.code}`
                : bestHosp
                  ? `Lock Recommended (${bestHosp.code} · ${bestHosp.match_score}pts)`
                  : 'Evaluate Hospitals'}
            </button>
          </div>
        </div>

        {/* SCENARIO 5: LIVE HOSPITAL FAILURE */}
        <div
          className="panel"
          style={{
            padding: 18,
            borderColor: s5Done ? '#d97706' : '#cbd5e1',
            background: s5Done ? '#fffbeb' : '#ffffff',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span className="mono" style={{ fontSize: 12, fontWeight: 800, color: '#b45309' }}>
                SCENARIO 5 · LIVE FAILURE (/hospital)
              </span>
              <span className="badge" style={{ background: s5Done ? '#fef3c7' : '#f1f5f9', color: s5Done ? '#92400e' : '#475569' }}>
                {s5Done ? 'CT FAULT ACTIVE' : '~45 sec'}
              </span>
            </div>
            <h2 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 800 }}>Live Hospital CT Failure &amp; Recalculation</h2>
            <p style={{ margin: '0 0 10px', fontSize: 13.5, color: '#475569' }}>
              Switch <strong>{mduGrh?.code || 'MDU-GRH'}</strong> CT readiness from AVAILABLE to UNAVAILABLE; Ambulance &amp; Control Room update live and recalculate Rank #1.
            </p>
            {mduGrh && (
              <div className="card" style={{ padding: 10, fontSize: 12.5, background: '#ffffff', borderColor: '#fde68a' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>
                    <strong>{mduGrh.code}</strong> CT Scanner Status:
                  </span>
                  <span className="mono" style={{ fontWeight: 800, color: Number(mduGrh.ct_ready) === 1 ? '#0f766e' : '#dc2626' }}>
                    {Number(mduGrh.ct_ready) === 1 ? 'AVAILABLE' : 'UNAVAILABLE (OFFLINE)'}
                  </span>
                </div>
                {Number(mduGrh.ct_ready) === 0 && bestHosp && (
                  <div style={{ marginTop: 4, color: '#0f766e', fontWeight: 700 }}>
                    Recalculated Rank #1: {bestHosp.name} ({bestHosp.eta_minutes}m · Score {bestHosp.match_score})
                  </div>
                )}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={Boolean(busyKey) || !mduGrh}
              className={`btn ${Number(mduGrh?.ct_ready) === 1 ? 'btn-danger' : 'btn-teal'}`}
              style={{ flex: 1 }}
              onClick={handleScenario5ToggleCtFailure}
            >
              <Cpu size={15} />{' '}
              {Number(mduGrh?.ct_ready) === 1
                ? `Switch ${mduGrh?.code} CT -> UNAVAILABLE`
                : `Restore ${mduGrh?.code} CT -> AVAILABLE`}
            </button>
            <Link to="/hospital" className="btn btn-ghost">
              Open /hospital <ArrowUpRight size={14} />
            </Link>
          </div>
        </div>

        {/* SCENARIO 6: HOSPITAL PRE-ALERT (MIST) */}
        <div
          className="panel"
          style={{
            padding: 18,
            borderColor: s6Done ? '#0d9488' : '#cbd5e1',
            background: s6Done ? '#f0fdfa' : '#ffffff',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span className="mono" style={{ fontSize: 12, fontWeight: 800, color: '#0f1e36' }}>
                SCENARIO 6 · ER PRE-ALERT (MIST)
              </span>
              <span className="badge" style={{ background: s6Done ? '#ccfbf1' : '#f1f5f9', color: s6Done ? '#0f766e' : '#475569' }}>
                {s6Done ? 'ER BOARD LIVE' : '~30 sec'}
              </span>
            </div>
            <h2 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 800 }}>Send MIST Summary to Incoming ER Board</h2>
            <p style={{ margin: '0 0 10px', fontSize: 13.5, color: '#475569' }}>
              Transmits structured Mechanism, Injuries, Signs, and Treatment summary to <strong>{assignedHosp?.code || 'Receiving ER'}</strong>.
            </p>
            {demoIncident?.mist_report && (
              <div className="card" style={{ padding: 10, fontSize: 12, background: '#ffffff', borderColor: '#99f6e4' }}>
                <div style={{ fontWeight: 800, color: '#0f766e', marginBottom: 3 }}>
                  Incoming ER Board · {assignedHosp?.code} ({assignedAmb?.call_sign})
                </div>
                <div><strong>M:</strong> {demoIncident.mist_report.M}</div>
                <div><strong>I:</strong> {demoIncident.mist_report.I}</div>
                <div><strong>S:</strong> {demoIncident.mist_report.S}</div>
                <div><strong>T:</strong> {demoIncident.mist_report.T}</div>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={Boolean(busyKey) || !s3Done}
              className="btn btn-primary"
              style={{ flex: 1 }}
              onClick={handleScenario6PreAlert}
            >
              <Play size={15} /> {busyKey === 's6' ? 'Sending MIST...' : 'Transmit MIST & Update ER Board'}
            </button>
          </div>
        </div>

        {/* SCENARIO 7: OFFLINE QR TRAUMA PASSPORT */}
        <div
          className="panel"
          style={{
            padding: 18,
            borderColor: s7Done ? '#0d9488' : networkMode === 'OFFLINE' ? '#6d28d9' : '#cbd5e1',
            background: s7Done ? '#f0fdfa' : networkMode === 'OFFLINE' ? '#f5f3ff' : '#ffffff',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span className="mono" style={{ fontSize: 12, fontWeight: 800, color: '#6d28d9' }}>
                SCENARIO 7 · ZERO-NETWORK QR PASSPORT
              </span>
              <span className="badge" style={{ background: networkMode === 'OFFLINE' ? '#fee2e2' : '#f1f5f9', color: networkMode === 'OFFLINE' ? '#b91c1c' : '#475569' }}>
                Net: {networkMode}
              </span>
            </div>
            <h2 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 800 }}>Disconnect Link, Generate QR &amp; Scan at ER</h2>
            <p style={{ margin: '0 0 10px', fontSize: 13.5, color: '#475569' }}>
              Simulate dead-zone loss, generate an offline SHA-256 verifiable QR Trauma Passport, and scan/import it into the Hospital Portal.
            </p>

            {(qrBundle || qrScanConfirmed) && (
              <div className="card" style={{ padding: 10, background: '#ffffff', borderColor: '#ddd6fe', display: 'flex', gap: 12, alignItems: 'center' }}>
                {qrBundle?.dataUrl && (
                  <img
                    src={qrBundle.dataUrl}
                    alt="Offline Trauma Passport QR"
                    style={{ width: 84, height: 84, border: '1px solid #cbd5e1', borderRadius: 6, flexShrink: 0 }}
                  />
                )}
                <div style={{ fontSize: 12, minWidth: 0 }}>
                  {qrBundle?.payload && (
                    <div>
                      <strong>QR Schema v{qrBundle.payload.schema_version}</strong> ·{' '}
                      <span className="mono">SHA: {String(qrBundle.payload.integrity_hash).slice(0, 12)}...</span>
                      <div style={{ color: '#475569', marginTop: 2 }}>Cached encrypted in IndexedDB (PHI-free).</div>
                    </div>
                  )}
                  {qrScanConfirmed && (
                    <div style={{ marginTop: 5, color: '#0f766e', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                      <CheckCircle2 size={14} /> Scanned &amp; Imported by {qrScanConfirmed.hospital}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={Boolean(busyKey)}
              className={`btn ${networkMode === 'OFFLINE' ? 'btn-danger' : 'btn-violet'}`}
              onClick={handleScenario7Disconnect}
            >
              <WifiOff size={14} /> 7A. Disconnect Link
            </button>
            <button
              type="button"
              disabled={Boolean(busyKey) || !demoIncident}
              className="btn btn-primary"
              onClick={handleScenario7GenerateQr}
            >
              <QrCode size={14} /> 7B. Generate QR
            </button>
            <button
              type="button"
              disabled={Boolean(busyKey) || !demoIncident || s7Done}
              className="btn btn-teal"
              onClick={handleScenario7ScanAtHospital}
            >
              <ScanLine size={14} /> {s7Done ? '7C. Scanned & Verified' : '7C. Scan at Hospital'}
            </button>
          </div>
        </div>

        {/* SCENARIO 8: CASE CLOSURE */}
        <div
          className="panel"
          style={{
            padding: 18,
            borderColor: s8Done ? '#0d9488' : '#cbd5e1',
            background: s8Done ? '#f0fdfa' : '#ffffff',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span className="mono" style={{ fontSize: 12, fontWeight: 800, color: '#0f766e' }}>
                SCENARIO 8 · ADMISSION &amp; CASE CLOSURE
              </span>
              <span className="badge" style={{ background: s8Done ? '#ccfbf1' : '#f1f5f9', color: s8Done ? '#0f766e' : '#475569' }}>
                {s8Done ? 'CLOSED IN GOLDEN HOUR' : '~30 sec'}
              </span>
            </div>
            <h2 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 800 }}>Admit Patient &amp; Inspect Golden Hour Timeline</h2>
            <p style={{ margin: '0 0 10px', fontSize: 13.5, color: '#475569' }}>
              Restores online sync, locks Trauma Bay, admits patient with zero-delay ER MRN, closes case, and displays the full 10-stage timeline.
            </p>
            {s8Done && demoIncident && (
              <div className="card" style={{ padding: 10, fontSize: 12.5, background: '#ffffff', borderColor: '#99f6e4' }}>
                <div style={{ fontWeight: 700, color: '#0f766e', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <FileCheck2 size={15} /> Admitted &amp; Closed · ER MRN: {demoIncident.admission_packet?.er_mrn || 'Issued'}
                </div>
                <div style={{ marginTop: 3, color: '#334155' }}>
                  Outcome: {demoIncident.closure_outcome} · Ambulance returned to fleet
                </div>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={Boolean(busyKey) || !demoIncident || s8Done}
              className="btn btn-teal"
              style={{ flex: 1 }}
              onClick={handleScenario8Close}
            >
              {networkMode === 'OFFLINE' ? <Wifi size={15} /> : <ClipboardCheck size={15} />}{' '}
              {s8Done ? 'Patient Admitted & Case Closed' : 'Admit Patient & Close Case'}
            </button>
          </div>
        </div>
      </div>

      {/* Live Timeline Output (prominent when admitted/closed or inspecting active case) */}
      <GoldenHourTimelineTab incident={demoIncident} />

      {/* Live Synchronized Tactical Map */}
      <TacticalMap
        hospitals={hospitals}
        ambulances={ambulances}
        emergencyUnits={snapshot?.emergency_units || []}
        incidents={snapshot?.incidents || []}
        selectedIncident={demoIncident}
        onSelectIncident={onSelectIncident}
        networkMode={networkMode}
        compact={false}
      />

      <ConfirmDialog
        open={confirmReset}
        title="Reset Complete Demo Walkthrough?"
        message="This clears simulated demo incidents, restores MDU-GRH CT scanner readiness, restores online sync, and resets all 8 walkthrough scenarios cleanly."
        confirmLabel="Reset Demo"
        tone="warning"
        onConfirm={handleFullReset}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
}
