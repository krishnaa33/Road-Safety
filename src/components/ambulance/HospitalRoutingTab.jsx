import React from 'react';
import { AlertOctagon, Building2, CheckCircle2, Info, ShieldAlert } from 'lucide-react';

export default function HospitalRoutingTab({
  incident,
  busy,
  onMatchHospital,
  onEscalateControlRoom,
}) {
  const rankings = incident?.hospital_rankings || [];
  const noEligible = incident?.no_eligible_hospital || !rankings.some((h) => h.eligible);

  return (
    <div className="panel" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Building2 size={19} color="#0d9488" /> Capability-Matched Hospital Routing
          </h2>
          <div style={{ fontSize: 13, color: '#475569' }}>
            Transparent clinical suitability scoring (Trauma Level, CT, OT, ICU, Blood, Surgeons, Road ETA, Workload)
          </div>
        </div>
      </div>

      {/* Transparent Nearest vs Clinically Suitable Comparison */}
      {incident?.nearest_vs_suitable && (
        <div className="card" style={{ padding: 13, background: '#f8fafc', borderColor: '#cbd5e1' }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#0f1e36', marginBottom: 4 }}>
            EXPLAINABLE COMPARISON: NEAREST HOSPITAL vs. CLINICALLY SUITABLE HOSPITAL
          </div>
          <div style={{ fontSize: 13.5, color: '#0f172a', fontWeight: 600 }}>
            {incident.nearest_vs_suitable.comparison_explanation}
          </div>
          <div className="grid-2" style={{ gap: 8, marginTop: 8, fontSize: 12.5 }}>
            <div style={{ padding: 8, borderRadius: 7, background: '#ffffff', border: '1px solid #e2e8f0' }}>
              <span style={{ color: '#64748b', fontWeight: 700 }}>NEAREST BY ETA:</span>{' '}
              <strong>{incident.nearest_vs_suitable.nearest_hospital?.name}</strong> (
              {incident.nearest_vs_suitable.nearest_hospital?.eta_minutes}m ·{' '}
              {incident.nearest_vs_suitable.nearest_hospital?.eligible ? 'Eligible' : incident.nearest_vs_suitable.nearest_hospital?.rejection_reason})
            </div>
            <div style={{ padding: 8, borderRadius: 7, background: '#f0fdfa', border: '1px solid #99f6e4' }}>
              <span style={{ color: '#0f766e', fontWeight: 700 }}>CLINICALLY SUITABLE:</span>{' '}
              <strong>{incident.nearest_vs_suitable.suitable_hospital?.name || 'None (Escalate)'}</strong>{' '}
              {incident.nearest_vs_suitable.suitable_hospital &&
                `(${incident.nearest_vs_suitable.suitable_hospital.eta_minutes}m · Score ${incident.nearest_vs_suitable.suitable_hospital.match_score}/100)`}
            </div>
          </div>
        </div>
      )}

      {/* Critical Safety Rule Notice */}
      <div
        style={{
          padding: '10px 12px',
          borderRadius: 8,
          background: '#eff6ff',
          border: '1px solid #bfdbfe',
          fontSize: 13,
          color: '#1e3a8a',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <Info size={16} />
        <span>
          <strong>Clinical Safety Rule:</strong> Hospitals failing minimum clinical requirements are filtered out automatically. PM-RAHAT coverage is shown for billing awareness only and never overrides clinical suitability.
        </span>
      </div>

      {/* Escalation Banner when 0 hospitals pass clinical filter */}
      {noEligible && (
        <div
          style={{
            padding: 14,
            borderRadius: 10,
            background: '#fef2f2',
            border: '2px solid #dc2626',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontWeight: 800, fontSize: 15, color: '#b91c1c', display: 'flex', alignItems: 'center', gap: 7 }}>
              <AlertOctagon size={18} /> No Hospital Meets All Minimum Clinical Requirements
            </div>
            <div style={{ fontSize: 13, color: '#7f1d1d', marginTop: 3 }}>
              Escalate to Central Control Room 112 for human decision and inspect nearest fallback alternatives below.
            </div>
          </div>
          <button type="button" className="btn btn-danger" disabled={busy} onClick={onEscalateControlRoom}>
            <ShieldAlert size={15} /> Escalate to Control Room
          </button>
        </div>
      )}

      {/* Ranked Hospitals List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {rankings.map((h) => {
          const isMatched = incident?.assigned_hospital_id === h.id;
          return (
            <div
              key={h.id}
              className="card"
              style={{
                padding: 14,
                borderColor: isMatched ? '#0d9488' : h.eligible ? '#cbd5e1' : '#fecaca',
                background: isMatched ? '#f0fdfa' : h.eligible ? '#ffffff' : '#fef2f2',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 15, color: '#0f172a' }}>{h.name}</strong>
                    <span className="badge" style={{ background: '#f1f5f9', color: '#0f1e36', borderColor: '#cbd5e1' }}>
                      {h.trauma_level.replace('_', ' ')}
                    </span>
                    <span
                      className="badge"
                      style={{
                        background: h.readiness_stale ? '#fffbeb' : '#f0fdfa',
                        color: h.readiness_stale ? '#b45309' : '#0f766e',
                        borderColor: h.readiness_stale ? '#fde68a' : '#99f6e4',
                      }}
                    >
                      {h.readiness_stale ? 'Confidence: Stale' : 'Confidence: Verified'}
                    </span>
                    {h.pm_rahat_covered && (
                      <span className="badge" style={{ background: '#f0fdfa', color: '#0f766e', borderColor: '#99f6e4' }}>
                        PM-RAHAT Covered (Info)
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 13, color: '#475569', marginTop: 4 }}>
                    ETA: <strong className="mono">{h.eta_minutes} min</strong> ({h.distance_km} km) · ER Bays:{' '}
                    <strong>{h.er_bays_avail}</strong> · ICU: <strong>{h.icu_beds_avail}</strong> · O- Blood:{' '}
                    <strong>{h.blood_o_neg}u</strong> · CT: <strong>{h.ct_ready ? 'Ready' : 'Off'}</strong> · OT:{' '}
                    <strong>{h.ot_ready ? 'Ready' : 'Off'}</strong> · Neuro: <strong>{h.neuro_on_duty ? 'On-Duty' : 'Off'}</strong> · Workload:{' '}
                    <strong>{h.active_workload}</strong>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {h.eligible ? (
                    <span className="mono" style={{ fontSize: 16, fontWeight: 800, color: '#0d9488' }}>
                      Score {h.match_score}/100
                    </span>
                  ) : (
                    <span className="badge" style={{ background: '#fee2e2', color: '#b91c1c', borderColor: '#fecaca' }}>
                      FILTERED OUT
                    </span>
                  )}

                  <button
                    type="button"
                    className={`btn ${isMatched ? 'btn-ghost' : h.eligible ? 'btn-emerald' : 'btn-amber'}`}
                    disabled={busy || isMatched || (!h.eligible && !noEligible)}
                    onClick={() => onMatchHospital(h.id)}
                  >
                    {isMatched ? (
                      <>
                        <CheckCircle2 size={14} /> Destination Locked
                      </>
                    ) : h.eligible ? (
                      'Select & Pre-Alert'
                    ) : (
                      'Override (Fallback)'
                    )}
                  </button>
                </div>
              </div>

              {/* Transparent Selection / Rejection Explanation */}
              <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid #e2e8f0', fontSize: 12.5 }}>
                {h.eligible ? (
                  <div style={{ color: '#334155' }}>
                    <strong>Why Selected:</strong> {h.reasons.join(' · ')}
                  </div>
                ) : (
                  <div style={{ color: '#b91c1c', fontWeight: 600 }}>
                    <strong>Why Rejected:</strong> {(h.rejection_reasons || [h.rejection_reason]).join(' · ')}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
