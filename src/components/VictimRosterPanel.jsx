import React, { useState } from 'react';
import { Plus, Users } from 'lucide-react';

const PRIORITIES = [
  { id: 'RED_IMMEDIATE', label: 'RED — Immediate', color: '#dc2626', bg: '#fef2f2' },
  { id: 'YELLOW_URGENT', label: 'YELLOW — Urgent', color: '#d97706', bg: '#fffbeb' },
  { id: 'GREEN_DELAYED', label: 'GREEN — Delayed', color: '#0d9488', bg: '#f0fdfa' },
  { id: 'BLACK_DECEASED', label: 'EXPECTANT / DECEASED', color: '#334155', bg: '#f1f5f9' },
];

export default function VictimRosterPanel({
  incident,
  ambulances = [],
  hospitals = [],
  busy,
  onAddVictim,
  onUpdateVictim,
}) {
  const [showAdd, setShowAdd] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newPrio, setNewPrio] = useState('YELLOW_URGENT');
  const [newNotes, setNewNotes] = useState('');

  if (!incident) return null;
  const victims = incident.victims || [];

  const handleAdd = async (e) => {
    e.preventDefault();
    await onAddVictim(incident.id, {
      victim_label: newLabel.trim() || `Victim #${victims.length + 1}`,
      triage_priority: newPrio,
      notes: newNotes.trim(),
    });
    setNewLabel('');
    setNewNotes('');
    setShowAdd(false);
  };

  return (
    <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Users size={18} color="#0f1e36" /> Multi-Victim Triage &amp; Transport Roster ({victims.length})
          </h3>
          <div style={{ fontSize: 12.5, color: '#475569' }}>
            Each victim tracks an independent triage priority, ambulance assignment, hospital destination, and admission status.
          </div>
        </div>
        <button type="button" className="btn btn-primary" style={{ minHeight: 36, fontSize: 12.5 }} onClick={() => setShowAdd((v) => !v)}>
          <Plus size={14} /> Add Victim
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="card" style={{ padding: 12, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: 8, alignItems: 'center' }}>
          <input className="input" placeholder="Victim Label (e.g., Victim #3)" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} />
          <select className="select" value={newPrio} onChange={(e) => setNewPrio(e.target.value)}>
            {PRIORITIES.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
          <input className="input" placeholder="Clinical observation notes" value={newNotes} onChange={(e) => setNewNotes(e.target.value)} />
          <button type="submit" disabled={busy} className="btn btn-emerald">Save</button>
        </form>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {victims.map((v) => {
          const prioMeta = PRIORITIES.find((p) => p.id === v.triage_priority) || PRIORITIES[1];
          return (
            <div key={v.id} className="card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8, background: '#ffffff' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: 14.5, color: '#0f172a' }}>{v.victim_label}</strong>
                  <span className="badge" style={{ background: prioMeta.bg, color: prioMeta.color, borderColor: `${prioMeta.color}44` }}>
                    {prioMeta.label}
                  </span>
                  {v.er_mrn && (
                    <span className="mono badge" style={{ background: '#f0fdfa', color: '#0f766e', borderColor: '#99f6e4' }}>
                      {v.er_mrn}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 12, color: '#475569' }}>
                  AVPU: <strong>{v.avpu}</strong> · Bleeding: <strong>{v.bleeding}</strong>
                </div>
              </div>

              {v.notes && <div style={{ fontSize: 12.5, color: '#475569' }}>{v.notes}</div>}

              <div className="grid-4" style={{ gap: 8 }}>
                <select
                  aria-label={`${v.victim_label} triage priority`}
                  className="select"
                  style={{ minHeight: 36, fontSize: 12.5, padding: '4px 8px' }}
                  value={v.triage_priority}
                  disabled={busy}
                  onChange={(e) => onUpdateVictim(incident.id, v.id, { triage_priority: e.target.value })}
                >
                  {PRIORITIES.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>

                <select
                  aria-label={`${v.victim_label} assigned ambulance`}
                  className="select"
                  style={{ minHeight: 36, fontSize: 12.5, padding: '4px 8px' }}
                  value={v.assigned_ambulance_id || ''}
                  disabled={busy}
                  onChange={(e) => onUpdateVictim(incident.id, v.id, { assigned_ambulance_id: e.target.value })}
                >
                  <option value="">Assign Ambulance...</option>
                  {ambulances.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.call_sign.replace('PRANA-', '')} ({a.status})
                    </option>
                  ))}
                </select>

                <select
                  aria-label={`${v.victim_label} assigned hospital`}
                  className="select"
                  style={{ minHeight: 36, fontSize: 12.5, padding: '4px 8px' }}
                  value={v.assigned_hospital_id || ''}
                  disabled={busy}
                  onChange={(e) => onUpdateVictim(incident.id, v.id, { assigned_hospital_id: e.target.value })}
                >
                  <option value="">Assign Hospital...</option>
                  {hospitals.filter((h) => h.accepting_status !== 'DIVERTED').map((h) => (
                    <option key={h.id} value={h.id}>{h.code} (ER:{h.er_bays_avail})</option>
                  ))}
                </select>

                <select
                  aria-label={`${v.victim_label} admission status`}
                  className="select"
                  style={{ minHeight: 36, fontSize: 12.5, padding: '4px 8px' }}
                  value={v.admission_status}
                  disabled={busy}
                  onChange={(e) => onUpdateVictim(incident.id, v.id, { admission_status: e.target.value })}
                >
                  <option value="AT_SCENE">At Scene</option>
                  <option value="EN_ROUTE">En Route to ER</option>
                  <option value="ARRIVED">Arrived at ER</option>
                  <option value="ADMITTED">Admitted (Issue MRN)</option>
                  <option value="DISCHARGED">Discharged</option>
                </select>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
