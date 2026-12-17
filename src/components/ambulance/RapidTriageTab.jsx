import React from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck } from 'lucide-react';

const AVPU_OPTIONS = [
  { id: 'A', title: 'Alert', sub: 'Awake & oriented' },
  { id: 'V', title: 'Voice', sub: 'Responds to verbal stimulus' },
  { id: 'P', title: 'Pain', sub: 'Responds only to pain' },
  { id: 'U', title: 'Unresponsive', sub: 'No verbal/pain response' },
];

const AIRWAY_OPTIONS = [
  { id: 'PATENT', label: 'Patent' },
  { id: 'COMPROMISED', label: 'Compromised' },
  { id: 'UNKNOWN', label: 'Unknown' },
];

const BREATHING_OPTIONS = [
  { id: 'NORMAL', label: 'Normal' },
  { id: 'ABNORMAL', label: 'Abnormal' },
  { id: 'ABSENT', label: 'Absent' },
  { id: 'UNKNOWN', label: 'Unknown' },
];

const BLEEDING_OPTIONS = [
  { id: 'NONE', label: 'None observed' },
  { id: 'MINOR', label: 'Minor' },
  { id: 'SEVERE', label: 'Severe' },
  { id: 'UNCONTROLLED', label: 'Uncontrolled' },
];

const MECHANISM_OPTIONS = [
  { id: 'Two-wheeler fall', label: 'Two-wheeler fall' },
  { id: 'Vehicle collision', label: 'Vehicle collision' },
  { id: 'Heavy vehicle crush', label: 'Heavy vehicle crush' },
  { id: 'Pedestrian impact', label: 'Pedestrian impact' },
  { id: 'Rollover', label: 'Rollover' },
  { id: 'Other', label: 'Other' },
];

const INJURY_CATEGORIES = [
  'Head / TBI',
  'Cervical Spine',
  'Chest / Thoracic',
  'Abdominal',
  'Pelvic',
  'Long Bone Fracture',
  'Soft Tissue / Burn',
];

export default function RapidTriageTab({ triage, setTriage, onSaveTriage, busy, isOffline }) {
  const toggleInjury = (cat) => {
    setTriage((prev) => ({
      ...prev,
      suspected_injuries: prev.suspected_injuries.includes(cat)
        ? prev.suspected_injuries.filter((i) => i !== cat)
        : [...prev.suspected_injuries, cat],
    }));
  };

  const tapStyle = (active, danger = false) => ({
    minHeight: 52,
    padding: '8px 12px',
    borderRadius: 9,
    border: `2px solid ${active ? (danger ? '#dc2626' : '#0f1e36') : '#cbd5e1'}`,
    background: active ? (danger ? '#dc2626' : '#0f1e36') : '#ffffff',
    color: active ? '#ffffff' : '#0f172a',
    fontWeight: 700,
    fontSize: 13.5,
    cursor: 'pointer',
    textAlign: 'left',
  });

  return (
    <div className="panel" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#0f172a' }}>
            25-Second Visual Rapid Triage
          </h2>
          <div style={{ fontSize: 13, color: '#475569' }}>
            Tap-driven field observations — synced to Control Room &amp; Hospital ER
          </div>
        </div>
        <span className="badge" style={{ background: '#fffbeb', color: '#92400e', borderColor: '#fde68a' }}>
          <AlertTriangle size={12} /> Recorded Observations Only (No Auto-Diagnosis)
        </span>
      </div>

      {/* AVPU */}
      <div>
        <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', marginBottom: 7 }}>
          AVPU Consciousness Level
        </div>
        <div className="grid-4" style={{ gap: 8 }}>
          {AVPU_OPTIONS.map((opt) => {
            const active = triage.avpu === opt.id;
            const isDanger = opt.id === 'P' || opt.id === 'U';
            return (
              <button
                type="button"
                key={opt.id}
                onClick={() => setTriage((p) => ({ ...p, avpu: opt.id }))}
                style={tapStyle(active, isDanger)}
              >
                <div style={{ fontSize: 15, fontWeight: 800 }}>{opt.id} — {opt.title}</div>
                <div style={{ fontSize: 11.5, opacity: active ? 0.9 : 0.7, fontWeight: 500 }}>{opt.sub}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Airway & Breathing */}
      <div className="grid-2" style={{ gap: 14 }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', marginBottom: 7 }}>Airway</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 7 }}>
            {AIRWAY_OPTIONS.map((opt) => (
              <button
                type="button"
                key={opt.id}
                onClick={() => setTriage((p) => ({ ...p, airway: opt.id }))}
                style={{ ...tapStyle(triage.airway === opt.id, opt.id === 'COMPROMISED'), textAlign: 'center' }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', marginBottom: 7 }}>Breathing</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 7 }}>
            {BREATHING_OPTIONS.map((opt) => (
              <button
                type="button"
                key={opt.id}
                onClick={() => setTriage((p) => ({ ...p, breathing: opt.id }))}
                style={{
                  ...tapStyle(triage.breathing === opt.id, opt.id === 'ABSENT' || opt.id === 'ABNORMAL'),
                  textAlign: 'center',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Active Bleeding */}
      <div>
        <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', marginBottom: 7 }}>Active Bleeding</div>
        <div className="grid-4" style={{ gap: 8 }}>
          {BLEEDING_OPTIONS.map((opt) => (
            <button
              type="button"
              key={opt.id}
              onClick={() => setTriage((p) => ({ ...p, bleeding: opt.id }))}
              style={{
                ...tapStyle(triage.bleeding === opt.id, opt.id === 'SEVERE' || opt.id === 'UNCONTROLLED'),
                textAlign: 'center',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Injury Mechanism */}
      <div>
        <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', marginBottom: 7 }}>Injury Mechanism</div>
        <div className="grid-3" style={{ gap: 8 }}>
          {MECHANISM_OPTIONS.map((opt) => (
            <button
              type="button"
              key={opt.id}
              onClick={() => setTriage((p) => ({ ...p, mechanism: opt.id }))}
              style={{ ...tapStyle(triage.mechanism === opt.id), textAlign: 'center' }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Suspected Injury Categories */}
      <div>
        <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', marginBottom: 7 }}>
          Suspected Injury Categories (Select all observed)
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {INJURY_CATEGORIES.map((cat) => {
            const active = triage.suspected_injuries.includes(cat);
            return (
              <button
                type="button"
                key={cat}
                onClick={() => toggleInjury(cat)}
                className="btn"
                style={{
                  minHeight: 42,
                  background: active ? '#0d9488' : '#ffffff',
                  borderColor: active ? '#0d9488' : '#cbd5e1',
                  color: active ? '#ffffff' : '#0f172a',
                }}
              >
                {active && <CheckCircle2 size={14} />}
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      <button type="button" className="btn btn-lg btn-primary" disabled={busy} onClick={onSaveTriage}>
        <ClipboardCheck size={17} />
        {isOffline ? 'Save Triage Observations Offline (IndexedDB)' : 'Save & Transmit Triage Observations'}
      </button>
    </div>
  );
}
