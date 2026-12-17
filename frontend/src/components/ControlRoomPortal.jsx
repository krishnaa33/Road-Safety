import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Ambulance,
  Building2,
  Clock,
  ExternalLink,
  Flame,
  Info,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Users,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import TacticalMap from './TacticalMap.jsx';
import DeadZoneSmsTab from './control/DeadZoneSmsTab.jsx';
import GoldenHourTimelineTab from './control/GoldenHourTimelineTab.jsx';
import VictimRosterPanel from './VictimRosterPanel.jsx';

function formatSinceReport(reportedIso, nowMs) {
  if (!reportedIso) return '0m';
  const min = Math.max(0, Math.floor((nowMs - new Date(reportedIso).getTime()) / 60000));
  return `${min}m ago`;
}

export default function ControlRoomPortal({
  snapshot,
  selectedIncident,
  onSelectIncident,
  onDispatchAmbulance,
  onMatchHospital,
  onNotifyEmergencyUnit,
  onAckOrEscalate,
  onRelaySmsPacket,
  onAddVictim,
  onUpdateVictim,
  onEscalateResource,
  networkMode = 'ONLINE',
}) {
  const [activeTab, setActiveTab] = useState('BOARD'); // 'BOARD' | 'DISPATCH' | 'SMS' | 'TIMELINE'
  const [inspectedEntity, setInspectedEntity] = useState(null);
  const [overrideMode, setOverrideMode] = useState(false);
  const [overrideAmbId, setOverrideAmbId] = useState('');
  const [overrideReason, setOverrideReason] = useState('Operator proximity / traffic override');
  const [includeSupportBls, setIncludeSupportBls] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);

  const kpis = snapshot?.kpis || {};
  const incidents = snapshot?.incidents || [];
  const emergencyUnits = snapshot?.emergency_units || [];

  const runAction = async (fn, okText) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (okText) setMsg({ ok: true, text: okText });
    } catch (err) {
      setMsg({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const dispatchPlan = selectedIncident?.dispatch_plan;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 1. MAIN DISASTER & COMMAND KPI STRIP */}
      <div className="grid-4" style={{ gap: 12 }}>
        <div className="panel" style={{ padding: '13px 16px' }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b' }}>CRASHES &amp; ACTIVE EMERGENCIES</div>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 4 }}>
            <span className="mono" style={{ fontSize: 24, fontWeight: 800, color: '#dc2626' }}>
              {kpis.active_incidents ?? 0} Active
            </span>
            <span style={{ fontSize: 12.5, color: '#475569', fontWeight: 700 }}>
              {kpis.total_incidents ?? 0} Total · {kpis.platinum_critical_active ?? 0} Critical
            </span>
          </div>
        </div>

        <div className="panel" style={{ padding: '13px 16px' }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b' }}>AMBULANCE FLEET STATUS</div>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 4 }}>
            <span className="mono" style={{ fontSize: 24, fontWeight: 800, color: '#0f1e36' }}>
              {kpis.available_ambulances ?? 0} Avail
            </span>
            <span style={{ fontSize: 12.5, color: '#0d9488', fontWeight: 700 }}>
              {kpis.dispatched_ambulances ?? 0} Dispatched / Active
            </span>
          </div>
        </div>

        <div className="panel" style={{ padding: '13px 16px' }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b' }}>HOSPITALS ACCEPTING &amp; BEDS</div>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 4 }}>
            <span className="mono" style={{ fontSize: 24, fontWeight: 800, color: '#0d9488' }}>
              {kpis.hospitals_accepting ?? 0}/{kpis.total_hospitals ?? 0}
            </span>
            <span style={{ fontSize: 12.5, color: '#475569', fontWeight: 700 }}>
              {kpis.total_er_bays_avail ?? 0} ER · {kpis.total_icu_beds_avail ?? 0} ICU
            </span>
          </div>
        </div>

        <div className="panel" style={{ padding: '13px 16px', borderColor: (kpis.approaching_60m_count ?? 0) > 0 ? '#fca5a5' : '#e2e8f0' }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b' }}>RESPONSE &amp; GOLDEN HOUR SLA</div>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 4 }}>
            <span className="mono" style={{ fontSize: 22, fontWeight: 800, color: '#0f1e36' }}>
              {kpis.avg_response_minutes !== null && kpis.avg_response_minutes !== undefined
                ? `${kpis.avg_response_minutes}m`
                : 'No Arrivals'}
            </span>
            <span style={{ fontSize: 12, fontWeight: 700, color: (kpis.approaching_60m_count ?? 0) > 0 ? '#dc2626' : '#0d9488' }}>
              {kpis.golden_hour_compliance_pct !== null && kpis.golden_hour_compliance_pct !== undefined
                ? `${kpis.golden_hour_compliance_pct}% GH`
                : 'GH Live'} · {kpis.approaching_60m_count ?? 0} ≥45m
            </span>
          </div>
        </div>
      </div>

      {/* 2. LIVE GEOGRAPHIC MAP + CLICKED MARKER DETAIL PANEL */}
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <TacticalMap
          hospitals={snapshot?.hospitals || []}
          ambulances={snapshot?.ambulances || []}
          emergencyUnits={emergencyUnits}
          incidents={incidents}
          selectedIncident={selectedIncident}
          onSelectIncident={onSelectIncident}
          onInspectEntity={setInspectedEntity}
          networkMode={networkMode}
        />

        {/* Entity Inspector OR Real-Time Orchestration Feed */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {inspectedEntity && (
            <div className="panel" style={{ padding: 16, borderColor: '#0f1e36', background: '#eff6ff' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong style={{ fontSize: 15, color: '#0f1e36' }}>
                  MAP MARKER INSPECTOR — {inspectedEntity.kind.replace('_', ' ')}
                </strong>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ minHeight: 30, padding: '2px 8px' }}
                  onClick={() => setInspectedEntity(null)}
                >
                  <X size={14} />
                </button>
              </div>
              {inspectedEntity.kind === 'INCIDENT' && (
                <div style={{ fontSize: 13.5, color: '#0f172a' }}>
                  <div><strong>{inspectedEntity.data.code}</strong> · {inspectedEntity.data.severity} ({inspectedEntity.data.triage_score}/100)</div>
                  <div>{inspectedEntity.data.location_label}</div>
                  <div style={{ marginTop: 6 }}>
                    <Link to={`/incident/${inspectedEntity.data.id}`} className="btn btn-primary" style={{ textDecoration: 'none', minHeight: 34, fontSize: 12 }}>
                      Open Incident Dossier <ExternalLink size={12} />
                    </Link>
                  </div>
                </div>
              )}
              {inspectedEntity.kind === 'AMBULANCE' && (
                <div style={{ fontSize: 13.5, color: '#0f172a' }}>
                  <div><strong>{inspectedEntity.data.call_sign}</strong> ({inspectedEntity.data.unit_type})</div>
                  <div>Status: {inspectedEntity.data.status} · Crew: {inspectedEntity.data.emt_name}</div>
                  <div>Station: {inspectedEntity.data.station_name}</div>
                </div>
              )}
              {inspectedEntity.kind === 'HOSPITAL' && (
                <div style={{ fontSize: 13.5, color: '#0f172a' }}>
                  <div><strong>{inspectedEntity.data.name}</strong> ({inspectedEntity.data.trauma_level.replace('_', ' ')})</div>
                  <div>ER Bays: {inspectedEntity.data.er_bays_avail}/{inspectedEntity.data.er_bays_total} · ICU: {inspectedEntity.data.icu_beds_avail} · O-: {inspectedEntity.data.blood_o_neg}u</div>
                  <div>CT: {inspectedEntity.data.ct_ready ? 'Ready' : 'Off'} · OT: {inspectedEntity.data.ot_ready ? 'Ready' : 'Off'}</div>
                </div>
              )}
              {inspectedEntity.kind === 'SUPPORT_UNIT' && (
                <div style={{ fontSize: 13.5, color: '#0f172a' }}>
                  <div><strong>{inspectedEntity.data.call_sign}</strong> ({inspectedEntity.data.unit_role.replace('_', ' ')})</div>
                  <div>Status: {inspectedEntity.data.status} · {inspectedEntity.data.station_name}</div>
                </div>
              )}
            </div>
          )}

          {/* Real-Time Orchestration Log */}
          <div className="panel" style={{ padding: 16, maxHeight: inspectedEntity ? 330 : 492, overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <span style={{ fontWeight: 800, fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 7, color: '#0f172a' }}>
                <Radio size={17} color="#0f1e36" /> Real-Time Command Log ({selectedIncident?.code || 'None'})
              </span>
              <span className="mono" style={{ fontSize: 11.5, color: '#64748b' }}>Live Stream</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {(selectedIncident?.events || []).map((ev) => (
                <div key={ev.id} className="card" style={{ padding: '8px 11px', borderLeft: '3px solid #0f1e36' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: '#475569' }}>
                    <span style={{ fontWeight: 700, color: '#0f1e36' }}>
                      {ev.actor_role} · {ev.to_status.replaceAll('_', ' ')}
                    </span>
                    <span className="mono">{new Date(ev.created_at).toLocaleTimeString()}</span>
                  </div>
                  <div style={{ fontSize: 13, color: '#0f172a', marginTop: 2 }}>{ev.message}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 3. COMMAND WORKSPACE TABS */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {[
          { id: 'BOARD', label: `1. Emergency Incident Board (${incidents.length})`, icon: Siren },
          { id: 'DISPATCH', label: '2. Intelligent Dispatch Engine', icon: Zap },
          { id: 'SMS', label: '3. Dead-Zone SMS Decoder', icon: WifiOff },
          { id: 'TIMELINE', label: '4. 10-Stage Golden Hour Timeline', icon: Clock },
          { id: 'VICTIMS', label: `5. Multi-Victim & Escalation (${selectedIncident?.victims?.length || 0})`, icon: Users },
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

      {msg && (
        <div
          role="status"
          style={{
            padding: '10px 14px',
            borderRadius: 9,
            fontSize: 13.5,
            fontWeight: 600,
            background: msg.ok ? '#f0fdfa' : '#fef2f2',
            border: `1px solid ${msg.ok ? '#99f6e4' : '#fecaca'}`,
            color: msg.ok ? '#0f766e' : '#b91c1c',
          }}
        >
          {msg.text}
        </div>
      )}

      {/* TAB 1: EMERGENCY INCIDENT BOARD */}
      {activeTab === 'BOARD' && (
        <div className="panel" style={{ padding: 16, overflowX: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#0f172a' }}>
              Real-Time Emergency Incident Board
            </h2>
            {selectedIncident && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ minHeight: 34, fontSize: 12 }}
                  disabled={busy}
                  onClick={() => runAction(() => onAckOrEscalate(selectedIncident.id, 'ACKNOWLEDGE', 'Control Room 112'), `Acknowledged ${selectedIncident.code}`)}
                >
                  Acknowledge Selected
                </button>
                <button
                  type="button"
                  className="btn btn-amber"
                  style={{ minHeight: 34, fontSize: 12 }}
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => onAckOrEscalate(selectedIncident.id, 'ESCALATE', 'Control Room 112', 'Manual / Ack timeout escalation'),
                      `Escalated ${selectedIncident.code} for supervisor review`
                    )
                  }
                >
                  <AlertTriangle size={13} /> Escalate Ack Timeout
                </button>
              </div>
            )}
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 880 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '2px solid #e2e8f0', color: '#475569' }}>
                <th style={{ padding: '8px 10px' }}>Incident ID</th>
                <th style={{ padding: '8px 10px' }}>Location</th>
                <th style={{ padding: '8px 10px' }}>Vehicle / Victims</th>
                <th style={{ padding: '8px 10px' }}>Elapsed</th>
                <th style={{ padding: '8px 10px' }}>Response Stage</th>
                <th style={{ padding: '8px 10px' }}>Ambulance</th>
                <th style={{ padding: '8px 10px' }}>Hospital</th>
                <th style={{ padding: '8px 10px' }}>Escalation</th>
              </tr>
            </thead>
            <tbody>
              {incidents.map((inc) => {
                const isSel = selectedIncident?.id === inc.id;
                const elapsedMin = Math.max(0, Math.floor((nowMs - new Date(inc.reported_at).getTime()) / 60000));
                const near60 = inc.status !== 'CASE_CLOSURE' && elapsedMin >= 45;
                return (
                  <tr
                    key={inc.id}
                    onClick={() => onSelectIncident(inc.id)}
                    style={{
                      borderBottom: '1px solid #e2e8f0',
                      background: isSel ? '#eff6ff' : '#ffffff',
                      cursor: 'pointer',
                    }}
                  >
                    <td style={{ padding: '10px', fontWeight: 800 }} className="mono">
                      <Link to={`/incident/${inc.id}`} onClick={(e) => e.stopPropagation()} style={{ color: '#0f1e36', textDecoration: 'none' }}>
                        {inc.code} <ExternalLink size={11} style={{ display: 'inline' }} />
                      </Link>
                    </td>
                    <td style={{ padding: '10px' }}>
                      <div style={{ fontWeight: 600 }}>{inc.location_label}</div>
                      {inc.location_verified === 0 && (
                        <span className="badge" style={{ background: '#fffbeb', color: '#b45309', fontSize: 10 }}>UNVERIFIED</span>
                      )}
                    </td>
                    <td style={{ padding: '10px' }}>
                      {(inc.vehicle_category || inc.crash_type).replaceAll('_', ' ')} ({inc.victims_count}v)
                    </td>
                    <td style={{ padding: '10px', fontWeight: 700, color: near60 ? '#dc2626' : '#0f172a' }} className="mono">
                      {formatSinceReport(inc.reported_at, nowMs)}
                    </td>
                    <td style={{ padding: '10px' }}>
                      <span className="badge" style={{ background: '#f1f5f9', color: '#0f1e36', borderColor: '#cbd5e1' }}>
                        {inc.status.replaceAll('_', ' ')}
                      </span>
                    </td>
                    <td style={{ padding: '10px' }}>{inc.assigned_ambulance?.call_sign?.replace('PRANA-', '') || 'Pending'}</td>
                    <td style={{ padding: '10px' }}>{inc.assigned_hospital?.code || 'Matching'}</td>
                    <td style={{ padding: '10px' }}>
                      {inc.escalated_at ? (
                        <span className="badge" style={{ background: '#fef2f2', color: '#dc2626', borderColor: '#fecaca' }}>
                          ESCALATED
                        </span>
                      ) : near60 ? (
                        <span className="badge" style={{ background: '#fffbeb', color: '#b45309', borderColor: '#fde68a' }}>
                          NEAR 60M
                        </span>
                      ) : (
                        <span style={{ color: '#0d9488', fontWeight: 600 }}>Normal</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2: INTELLIGENT DISPATCH ENGINE */}
      {activeTab === 'DISPATCH' && selectedIncident && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            style={{
              padding: '10px 14px',
              borderRadius: 8,
              background: '#eff6ff',
              border: '1px solid #bfdbfe',
              color: '#1e3a8a',
              fontSize: 13,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Info size={16} />
            DEMO SAFETY GUARDRAIL: Dispatch recommendations update the SETU 112 demonstration workspace only and never automatically trigger external real-world emergency services.
          </div>

          <div className="grid-2" style={{ alignItems: 'start' }}>
            {/* Left: Dispatch Plan & Rules */}
            <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontWeight: 800, fontSize: 16, color: '#0f1e36' }}>
                Explainable Dispatch Rule: {dispatchPlan?.rule_name}
              </div>
              <div style={{ fontSize: 13.5, color: '#475569' }}>{dispatchPlan?.explanation}</div>

              <div className="card" style={{ padding: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#64748b', marginBottom: 6 }}>
                  PRELIMINARY RESPONSE REQUIREMENTS
                </div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: '#0f172a' }}>
                  {(dispatchPlan?.requirements || []).map((req) => (
                    <li key={req}>{req}</li>
                  ))}
                </ul>
              </div>

              {dispatchPlan?.recommended_support_bls && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>
                  <input type="checkbox" checked={includeSupportBls} onChange={(e) => setIncludeSupportBls(e.target.checked)} style={{ width: 17, height: 17 }} />
                  Also dispatch Secondary Support Unit: {dispatchPlan.recommended_support_bls.call_sign} ({dispatchPlan.recommended_support_bls.eta_minutes}m)
                </label>
              )}

              {dispatchPlan?.recommended_primary && !selectedIncident.assigned_ambulance_id && (
                <button
                  type="button"
                  disabled={busy}
                  className="btn btn-lg btn-primary"
                  onClick={() =>
                    runAction(
                      () =>
                        onDispatchAmbulance(
                          selectedIncident.id,
                          dispatchPlan.recommended_primary.id,
                          null,
                          includeSupportBls ? dispatchPlan.recommended_support_bls?.id : null
                        ),
                      `Executed ${dispatchPlan.rule_name}: Dispatched ${dispatchPlan.recommended_primary.call_sign}`
                    )
                  }
                >
                  <Zap size={16} /> Execute Recommended Dispatch ({dispatchPlan.recommended_primary.call_sign})
                </button>
              )}

              {/* Fire / Extrication & Traffic Support Notifications */}
              <div className="card" style={{ padding: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#64748b', marginBottom: 8 }}>
                  EMERGENCY SUPPORT UNITS (FIRE / EXTRICATION / GREEN CORRIDOR)
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {emergencyUnits.map((u) => {
                    const notified = u.assigned_incident_id === selectedIncident.id;
                    return (
                      <div key={u.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 13 }}>
                        <div>
                          <strong>{u.call_sign}</strong> ({u.unit_role.replace('_', ' ')})
                        </div>
                        <button
                          type="button"
                          className={`btn ${notified ? 'btn-ghost' : 'btn-amber'}`}
                          style={{ minHeight: 34, padding: '4px 10px', fontSize: 12 }}
                          disabled={busy || notified}
                          onClick={() =>
                            runAction(
                              () => onNotifyEmergencyUnit(selectedIncident.id, u.id, 'Control Room 112'),
                              `Notified ${u.call_sign} (Simulated)`
                            )
                          }
                        >
                          <Flame size={13} /> {notified ? 'Notified' : 'Notify Unit'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right: Ranked Units + Human Override + Hospital Matcher */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="panel" style={{ padding: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <strong style={{ fontSize: 15, color: '#0f172a' }}>
                    <Ambulance size={16} style={{ display: 'inline', marginRight: 6 }} />
                    Ambulance Rankings &amp; Human Override
                  </strong>
                  <button type="button" className="btn btn-ghost" style={{ minHeight: 32, fontSize: 12 }} onClick={() => setOverrideMode((v) => !v)}>
                    {overrideMode ? 'Hide Override' : 'Human Override'}
                  </button>
                </div>

                {overrideMode && !selectedIncident.assigned_ambulance_id && (
                  <div className="card" style={{ padding: 11, marginBottom: 10, background: '#fffbeb', borderColor: '#fde68a', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <select className="select" value={overrideAmbId} onChange={(e) => setOverrideAmbId(e.target.value)}>
                      <option value="">Select unit to override...</option>
                      {selectedIncident.ambulance_rankings.filter((a) => a.eligible).map((a) => (
                        <option key={a.id} value={a.id}>{a.call_sign} ({a.unit_type} · {a.eta_minutes}m)</option>
                      ))}
                    </select>
                    <input className="input" placeholder="Authorized override reason" value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} />
                    <button
                      type="button"
                      className="btn btn-amber"
                      disabled={busy || !overrideAmbId}
                      onClick={() =>
                        runAction(
                          () => onDispatchAmbulance(selectedIncident.id, overrideAmbId, overrideReason),
                          'Human override dispatch executed & audited'
                        )
                      }
                    >
                      Confirm Override Dispatch
                    </button>
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {selectedIncident.ambulance_rankings.map((amb) => (
                    <div key={amb.id} className="card" style={{ padding: 10, opacity: amb.eligible ? 1 : 0.6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5 }}>
                        <strong>{amb.call_sign} ({amb.unit_type})</strong>
                        <span className="mono" style={{ fontWeight: 700, color: amb.eligible ? '#0d9488' : '#64748b' }}>
                          {amb.eligible ? `Score ${amb.match_score} · ${amb.eta_minutes}m` : amb.rejection_reason}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>{amb.reasons.join(' · ')}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="panel" style={{ padding: 16 }}>
                <strong style={{ fontSize: 15, color: '#0f172a', display: 'block', marginBottom: 10 }}>
                  <Building2 size={16} style={{ display: 'inline', marginRight: 6 }} color="#0d9488" />
                  Explainable Hospital Matching &amp; Pre-Alert
                </strong>
                {selectedIncident.nearest_vs_suitable && (
                  <div className="card" style={{ padding: 10, marginBottom: 10, background: '#f8fafc', fontSize: 12.5 }}>
                    <strong style={{ color: '#0f1e36' }}>Nearest vs. Suitable:</strong>{' '}
                    {selectedIncident.nearest_vs_suitable.comparison_explanation}
                  </div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {selectedIncident.hospital_rankings.slice(0, 4).map((h) => {
                    const matched = selectedIncident.assigned_hospital_id === h.id;
                    return (
                      <div key={h.id} className="card" style={{ padding: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <div>
                          <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                            {h.code} ({h.eligible ? `Score ${h.match_score}` : h.rejection_reason})
                            <span style={{ marginLeft: 6, fontSize: 11, color: h.readiness_stale ? '#b45309' : '#0d9488' }}>
                              [{h.readiness_stale ? 'Stale Heartbeat' : 'Verified'}]
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: '#475569' }}>{h.reasons.join(' · ')}</div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-emerald"
                          disabled={busy || !h.eligible || matched}
                          onClick={() =>
                            runAction(
                              () => onMatchHospital(selectedIncident.id, h.id, 'CONTROL_ROOM', 'Control Room 112'),
                              `Matched & Pre-Alerted ${h.code}`
                            )
                          }
                        >
                          <ShieldCheck size={14} /> {matched ? 'Locked' : 'Match'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: DEAD-ZONE SMS DECODER */}
      {activeTab === 'SMS' && (
        <DeadZoneSmsTab onRelaySmsPacket={onRelaySmsPacket} busy={busy} />
      )}

      {/* TAB 4: 10-STAGE GOLDEN HOUR TIMELINE */}
      {activeTab === 'TIMELINE' && (
        <GoldenHourTimelineTab incident={selectedIncident} />
      )}

      {/* TAB 5: MULTI-VICTIM MANAGEMENT & RESOURCE ESCALATION */}
      {activeTab === 'VICTIMS' && selectedIncident && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <VictimRosterPanel
            incident={selectedIncident}
            ambulances={snapshot?.ambulances || []}
            hospitals={snapshot?.hospitals || []}
            busy={busy}
            onAddVictim={onAddVictim}
            onUpdateVictim={onUpdateVictim}
          />

          <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#0f172a' }}>
                  Control Room Resource Escalation ({selectedIncident.code})
                </h3>
                <div style={{ fontSize: 12.5, color: '#475569' }}>
                  Request additional units when crash complexity or victim count exceeds initial dispatch.
                </div>
              </div>
              <span className="badge" style={{ background: '#fffbeb', color: '#92400e', borderColor: '#fde68a' }}>
                SIMULATED RESOURCE DISPATCH
              </span>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {[
                ['ADDITIONAL_AMBULANCE', 'Additional Ambulance'],
                ['ALS_SUPPORT', 'ALS Support Unit'],
                ['FIRE_RESCUE', 'Fire & Rescue Tender'],
                ['EXTRICATION_ASSISTANCE', 'Extrication Assistance'],
                ['MEDICAL_SUPPORT', 'Additional Medical Support'],
              ].map(([cat, label]) => (
                <button
                  key={cat}
                  type="button"
                  disabled={busy}
                  className="btn btn-amber"
                  onClick={() =>
                    runAction(
                      () => onEscalateResource(selectedIncident.id, cat, 'Control Room 112', `Requested ${label}`),
                      `Resource escalation logged [SIMULATED]: ${label}`
                    )
                  }
                >
                  <ShieldAlert size={14} /> Request {label}
                </button>
              ))}
            </div>

            {(selectedIncident.resource_escalations || []).length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {selectedIncident.resource_escalations.map((esc) => (
                  <div key={esc.id} className="card" style={{ padding: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 13 }}>
                    <div>
                      <strong>{esc.resource_label}</strong> ·{' '}
                      <span className="mono" style={{ color: '#0f1e36', fontWeight: 700 }}>{esc.status}</span>
                    </div>
                    <span className="badge" style={{ background: '#eff6ff', color: '#1e3a8a', borderColor: '#bfdbfe' }}>
                      {esc.delivery_mode}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
