import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  Ambulance,
  ArrowLeft,
  Building2,
  ClipboardList,
  QrCode,
  Radio,
} from 'lucide-react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import LifecyclePipeline from './LifecyclePipeline.jsx';
import TacticalMap from './TacticalMap.jsx';
import TraumaPassportModal from './TraumaPassportModal.jsx';
import VictimRosterPanel from './VictimRosterPanel.jsx';

export default function IncidentDetailPage({
  snapshot,
  onSelectIncident,
  onAddVictim,
  onUpdateVictim,
  networkMode,
}) {
  const { id } = useParams();
  const [qrOpen, setQrOpen] = useState(false);

  const incident = (snapshot?.incidents || []).find((i) => i.id === id || i.code === id);

  useEffect(() => {
    if (incident?.id) onSelectIncident?.(incident.id);
  }, [incident?.id, onSelectIncident]);

  if (!snapshot) {
    return (
      <div className="panel" style={{ padding: 28, textAlign: 'center', color: '#475569' }}>
        Loading incident dossier...
      </div>
    );
  }

  if (!incident) {
    return (
      <div className="panel" style={{ padding: 28, textAlign: 'center' }}>
        <h2 style={{ margin: '0 0 8px', fontSize: 20 }}>Incident Not Found</h2>
        <p style={{ margin: '0 0 16px', color: '#475569' }}>
          The requested incident ({id}) does not exist or the demo state was reset.
        </p>
        <Link to="/control" className="btn btn-primary" style={{ textDecoration: 'none' }}>
          <ArrowLeft size={16} /> Return to Control Room
        </Link>
      </div>
    );
  }

  const adm = incident.admission_packet;
  const activePA = incident.pre_alerts?.find(
    (p) => p.hospital_id === incident.assigned_hospital_id && p.status !== 'REROUTED'
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Link to="/control" className="btn btn-ghost" style={{ textDecoration: 'none' }}>
            <ArrowLeft size={15} /> Back to Control
          </Link>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>
            Incident Dossier: <span className="mono">{incident.code}</span>
          </h1>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary" onClick={() => setQrOpen(true)}>
            <QrCode size={15} /> View QR Trauma Passport
          </button>
          <Link to="/ambulance" className="btn btn-ghost" style={{ textDecoration: 'none' }}>
            <Ambulance size={15} /> EMT Console
          </Link>
          <Link to="/hospital" className="btn btn-ghost" style={{ textDecoration: 'none' }}>
            <Building2 size={15} /> Hospital Desk
          </Link>
        </div>
      </div>

      <LifecyclePipeline incident={incident} />

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <TacticalMap
          hospitals={snapshot.hospitals || []}
          ambulances={snapshot.ambulances || []}
          incidents={snapshot.incidents || []}
          selectedIncident={incident}
          onSelectIncident={onSelectIncident}
          networkMode={networkMode}
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Clinical & Operational Summary */}
          <div className="panel" style={{ padding: 16 }}>
            <h2 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
              <ClipboardList size={17} color="#0f1e36" /> Clinical &amp; Dispatch Summary
            </h2>
            <div className="grid-2" style={{ gap: 10, fontSize: 14 }}>
              <div className="card" style={{ padding: 10 }}>
                <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>CRASH MECHANISM</div>
                <div style={{ fontWeight: 700, marginTop: 2 }}>{incident.crash_type.replaceAll('_', ' ')}</div>
                <div style={{ fontSize: 13, color: '#475569' }}>
                  Victims: {incident.victims_count} · {incident.conscious_status} · Bleeding: {incident.bleeding_status}
                </div>
              </div>
              <div className="card" style={{ padding: 10 }}>
                <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>ASSIGNED UNIT &amp; ER</div>
                <div style={{ fontWeight: 700, marginTop: 2 }}>
                  {incident.assigned_ambulance?.call_sign || 'Pending Dispatch'}
                </div>
                <div style={{ fontSize: 13, color: '#0d9488', fontWeight: 600 }}>
                  {incident.assigned_hospital?.name || 'Matching Hospital'}
                </div>
              </div>
              <div className="card" style={{ padding: 10 }}>
                <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>PRE-ALERT &amp; BAY</div>
                <div style={{ fontWeight: 700, marginTop: 2 }}>{activePA?.assigned_bay || 'Awaiting Lock'}</div>
                <div style={{ fontSize: 13, color: '#475569' }}>{activePA?.status || 'No Pre-Alert Sent'}</div>
              </div>
              <div className="card" style={{ padding: 10 }}>
                <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>ZERO-DELAY ADMISSION</div>
                <div className="mono" style={{ fontWeight: 800, marginTop: 2, color: '#0d9488' }}>
                  {adm?.er_mrn || adm?.patient_temp_id || 'Pending'}
                </div>
                <div style={{ fontSize: 13, color: '#475569' }}>
                  {incident.closure_outcome || 'Active Care'}
                </div>
              </div>
            </div>
          </div>

          {/* Vitals Trend */}
          <div className="panel" style={{ padding: 16 }}>
            <h2 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Activity size={17} color="#dc2626" /> En-Route Vitals Telemetry ({incident.vitals?.length || 0})
            </h2>
            {incident.vitals?.length > 0 ? (
              <div style={{ width: '100%', height: 180 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={incident.vitals
                      .slice()
                      .reverse()
                      .map((v, idx) => ({ t: `T${idx + 1}`, hr: v.hr, spo2: v.spo2, bp: v.bp_sys }))}
                  >
                    <XAxis dataKey="t" stroke="#64748b" fontSize={11} />
                    <YAxis stroke="#64748b" fontSize={11} width={32} />
                    <Tooltip />
                    <Line type="monotone" dataKey="hr" name="HR" stroke="#dc2626" strokeWidth={2} />
                    <Line type="monotone" dataKey="spo2" name="SpO2" stroke="#0d9488" strokeWidth={2} />
                    <Line type="monotone" dataKey="bp" name="SBP" stroke="#0f1e36" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div style={{ fontSize: 14, color: '#64748b' }}>No telemetry packets logged for this incident yet.</div>
            )}
          </div>
        </div>
      </div>

      {/* Multi-Victim Roster */}
      <VictimRosterPanel
        incident={incident}
        ambulances={snapshot.ambulances || []}
        hospitals={snapshot.hospitals || []}
        busy={false}
        onAddVictim={onAddVictim}
        onUpdateVictim={onUpdateVictim}
      />

      {/* Audit Trail */}
      <div className="panel" style={{ padding: 16 }}>
        <h2 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Radio size={17} color="#0f1e36" /> Complete Lifecycle Audit Trail
        </h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {(incident.events || []).map((ev) => (
            <div
              key={ev.id}
              className="card"
              style={{ padding: '10px 12px', borderLeft: '4px solid #0f1e36', display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}
            >
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#0f1e36' }}>
                  {ev.actor_role} · {ev.to_status.replaceAll('_', ' ')} ({ev.actor_name})
                </div>
                <div style={{ fontSize: 14, color: '#0f172a', marginTop: 2 }}>{ev.message}</div>
              </div>
              <div className="mono" style={{ fontSize: 12, color: '#64748b' }}>
                {new Date(ev.created_at).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </div>

      <TraumaPassportModal open={qrOpen} mode="DISPLAY" incident={incident} onClose={() => setQrOpen(false)} />
    </div>
  );
}
