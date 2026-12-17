import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, Info, ShieldAlert } from 'lucide-react';

export default function GoldenHourRiskBanner({ risk }) {
  if (!risk) return null;

  const isHigh = risk.risk_level === 'HIGH_DELAY_RISK';
  const isElev = risk.risk_level === 'ELEVATED_RISK';

  const bg = isHigh ? '#fef2f2' : isElev ? '#fffbeb' : '#f0fdfa';
  const border = isHigh ? '#fecaca' : isElev ? '#fde68a' : '#99f6e4';
  const col = isHigh ? '#b91c1c' : isElev ? '#b45309' : '#0f766e';

  return (
    <div className="panel" style={{ padding: 14, background: bg, borderColor: border }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {isHigh ? (
            <ShieldAlert size={19} color={col} />
          ) : isElev ? (
            <AlertTriangle size={19} color={col} />
          ) : (
            <CheckCircle2 size={19} color={col} />
          )}
          <strong style={{ fontSize: 14.5, color: col }}>
            GOLDEN HOUR RISK INDICATOR: {risk.risk_level.replaceAll('_', ' ')}
          </strong>
        </div>

        <div className="mono" style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13, fontWeight: 700, color: '#0f172a' }}>
          <span>Elapsed: {risk.elapsed_minutes}m</span>
          <span>Est. To Hospital: {risk.estimated_time_to_hospital_min}m</span>
          <span>Projected Total: {risk.projected_total_minutes}m / {risk.target_minutes}m</span>
          <span style={{ color: risk.remaining_window_min < 10 ? '#dc2626' : '#0f766e' }}>
            Remaining Window: {risk.remaining_window_min}m
          </span>
        </div>
      </div>

      {(risk.delay_warnings?.length > 0 || risk.escalation_recommendations?.length > 0) && (
        <div className="grid-2" style={{ gap: 10, marginTop: 10, fontSize: 12.5 }}>
          {risk.delay_warnings?.length > 0 && (
            <div className="card" style={{ padding: '8px 10px', background: '#ffffff' }}>
              <strong style={{ color: '#b91c1c' }}>Delay Warnings:</strong>
              <ul style={{ margin: '4px 0 0', paddingLeft: 18, color: '#0f172a' }}>
                {risk.delay_warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          {risk.escalation_recommendations?.length > 0 && (
            <div className="card" style={{ padding: '8px 10px', background: '#ffffff' }}>
              <strong style={{ color: '#0f1e36' }}>Escalation Recommendations:</strong>
              <ul style={{ margin: '4px 0 0', paddingLeft: 18, color: '#0f172a' }}>
                {risk.escalation_recommendations.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div style={{ marginTop: 8, fontSize: 11.5, color: '#475569', display: 'flex', alignItems: 'center', gap: 5 }}>
        <Info size={13} /> {risk.heuristic_disclaimer}
      </div>
    </div>
  );
}
