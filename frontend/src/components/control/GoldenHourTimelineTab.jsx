import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';

export default function GoldenHourTimelineTab({ incident }) {
  const [targetDispatchMin, setTargetDispatchMin] = useState(2);
  const [targetArrivalMin, setTargetArrivalMin] = useState(12);
  const [targetAdmitMin, setTargetAdmitMin] = useState(60);

  if (!incident) {
    return (
      <div className="panel" style={{ padding: 24, color: '#475569', fontSize: 15 }}>
        Select an active incident to inspect its 10-stage Golden Hour timeline.
      </div>
    );
  }

  const milestones = [
    { key: 'reported_at', label: '1. Crash Reported', ts: incident.reported_at, targetMin: null },
    { key: 'acknowledged_at', label: '2. Emergency Acknowledged', ts: incident.acknowledged_at || incident.triaged_at, targetMin: 1 },
    { key: 'dispatched_at', label: '3. Ambulance Dispatched', ts: incident.dispatched_at, targetMin: targetDispatchMin },
    { key: 'accepted_at', label: '4. Ambulance Accepted', ts: incident.accepted_at, targetMin: targetDispatchMin + 1 },
    { key: 'on_scene_at', label: '5. Ambulance Arrived at Scene', ts: incident.on_scene_at, targetMin: targetArrivalMin },
    { key: 'transporting_at', label: '6. Patient Picked Up', ts: incident.transporting_at, targetMin: targetArrivalMin + 8 },
    { key: 'hospital_matched_at', label: '7. Hospital Selected', ts: incident.hospital_matched_at, targetMin: targetArrivalMin + 5 },
    { key: 'pre_alert_ack_at', label: '8. Hospital Pre-Alert Received', ts: incident.pre_alert_ack_at || incident.pre_alert_sent_at, targetMin: targetArrivalMin + 7 },
    { key: 'arrived_at', label: '9. Hospital Arrival', ts: incident.arrived_at, targetMin: targetAdmitMin - 10 },
    { key: 'admitted_at', label: '10. Patient Admitted', ts: incident.admitted_at, targetMin: targetAdmitMin },
  ];

  const reportedMs = incident.reported_at ? new Date(incident.reported_at).getTime() : null;

  return (
    <div className="panel" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Clock size={18} color="#0f1e36" /> 10-Stage Golden Hour Timeline ({incident.code})
          </h2>
          <div style={{ fontSize: 13, color: '#475569' }}>
            Only genuine recorded timestamps are displayed (unreached stages remain Pending).
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', fontSize: 12.5 }}>
          <label style={{ fontWeight: 700, color: '#475569' }}>
            Dispatch Target (m):
            <input
              type="number"
              min="1"
              max="15"
              className="input mono"
              style={{ width: 64, minHeight: 32, marginLeft: 5, display: 'inline-block' }}
              value={targetDispatchMin}
              onChange={(e) => setTargetDispatchMin(Number(e.target.value) || 2)}
            />
          </label>
          <label style={{ fontWeight: 700, color: '#475569' }}>
            Scene Arrival (m):
            <input
              type="number"
              min="3"
              max="30"
              className="input mono"
              style={{ width: 64, minHeight: 32, marginLeft: 5, display: 'inline-block' }}
              value={targetArrivalMin}
              onChange={(e) => setTargetArrivalMin(Number(e.target.value) || 12)}
            />
          </label>
          <label style={{ fontWeight: 700, color: '#475569' }}>
            Golden Hour (m):
            <input
              type="number"
              min="15"
              max="90"
              className="input mono"
              style={{ width: 64, minHeight: 32, marginLeft: 5, display: 'inline-block' }}
              value={targetAdmitMin}
              onChange={(e) => setTargetAdmitMin(Number(e.target.value) || 60)}
            />
          </label>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {milestones.map((m, idx) => {
          const prevRecorded = milestones
            .slice(0, idx)
            .reverse()
            .find((p) => p.ts);

          const ms = m.ts ? new Date(m.ts).getTime() : null;
          const prevMs = prevRecorded?.ts ? new Date(prevRecorded.ts).getTime() : null;
          const deltaSec = ms && prevMs ? Math.max(0, Math.round((ms - prevMs) / 1000)) : null;
          const totalMinFromReport = ms && reportedMs ? Number(((ms - reportedMs) / 60000).toFixed(1)) : null;
          const exceeded = m.targetMin != null && totalMinFromReport != null && totalMinFromReport > m.targetMin;

          return (
            <div
              key={m.key}
              className="card"
              style={{
                padding: '10px 14px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 10,
                borderColor: exceeded ? '#fca5a5' : m.ts ? '#99f6e4' : '#e2e8f0',
                background: exceeded ? '#fef2f2' : m.ts ? '#f0fdfa' : '#ffffff',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {m.ts ? (
                  exceeded ? <AlertTriangle size={17} color="#dc2626" /> : <CheckCircle2 size={17} color="#0d9488" />
                ) : (
                  <Clock size={17} color="#94a3b8" />
                )}
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14, color: '#0f172a' }}>{m.label}</div>
                  {m.targetMin != null && (
                    <div style={{ fontSize: 12, color: '#64748b' }}>Target: &lt;= {m.targetMin} min from report</div>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                {deltaSec !== null && (
                  <span className="badge" style={{ background: '#ffffff', color: '#0f1e36', borderColor: '#cbd5e1' }}>
                    +{deltaSec}s stage delta
                  </span>
                )}
                {totalMinFromReport !== null && (
                  <span
                    className="badge"
                    style={{
                      background: exceeded ? '#fee2e2' : '#ffffff',
                      color: exceeded ? '#b91c1c' : '#0f766e',
                      borderColor: exceeded ? '#fecaca' : '#99f6e4',
                    }}
                  >
                    T+{totalMinFromReport}m {exceeded ? '(TARGET EXCEEDED)' : ''}
                  </span>
                )}
                <span className="mono" style={{ fontSize: 13, fontWeight: 700, color: m.ts ? '#0f172a' : '#94a3b8' }}>
                  {m.ts ? new Date(m.ts).toLocaleTimeString() : 'Pending'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
