import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock, ExternalLink, Flame, ShieldAlert } from 'lucide-react';
import GoldenHourRiskBanner from './GoldenHourRiskBanner.jsx';

const STAGES = [
  { key: 'CRASH_REPORTED', label: 'Crash Reported' },
  { key: 'TRIAGE', label: 'Triage' },
  { key: 'DISPATCH', label: 'Dispatch' },
  { key: 'AMBULANCE_EN_ROUTE', label: 'En Route' },
  { key: 'HOSPITAL_MATCHING', label: 'Hosp. Match' },
  { key: 'ER_PRE_ALERT', label: 'ER Pre-Alert' },
  { key: 'PATIENT_ARRIVAL', label: 'Arrival' },
  { key: 'ADMISSION', label: 'Admission' },
  { key: 'CASE_CLOSURE', label: 'Closed' },
];

function formatCountdown(deadlineIso, nowMs, stoppedAtIso = null) {
  const refMs = stoppedAtIso ? new Date(stoppedAtIso).getTime() : nowMs;
  const diffSec = Math.floor((new Date(deadlineIso).getTime() - refMs) / 1000);
  const abs = Math.abs(diffSec);
  const mins = String(Math.floor(abs / 60)).padStart(2, '0');
  const secs = String(abs % 60).padStart(2, '0');
  return {
    expired: diffSec < 0,
    text: `${diffSec < 0 ? '-' : ''}${mins}:${secs}`,
  };
}

export default function LifecyclePipeline({ incident }) {
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (!incident) {
    return (
      <div className="panel" style={{ padding: '14px 18px', color: '#475569', fontSize: 15 }}>
        No active incident selected. Submit an SOS crash report or open Guided Demo to begin the Golden Hour lifecycle.
      </div>
    );
  }

  const currentIdx = Math.max(0, STAGES.findIndex((s) => s.key === incident.status));
  const stopRef = incident.closed_at || incident.admitted_at || null;
  const platinum = formatCountdown(incident.platinum_hour_deadline, nowMs, stopRef);
  const golden = formatCountdown(incident.golden_hour_deadline, nowMs, stopRef);

  const isCrit = incident.severity === 'CRITICAL';
  const sevColor = isCrit ? '#dc2626' : incident.severity === 'HIGH' ? '#d97706' : '#0f1e36';
  const sevBg = isCrit ? '#fef2f2' : incident.severity === 'HIGH' ? '#fffbeb' : '#eff6ff';

  return (
    <div className="panel" style={{ padding: '16px 18px' }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span
            className="badge"
            style={{
              background: sevBg,
              color: sevColor,
              borderColor: `${sevColor}44`,
            }}
          >
            <Flame size={12} />
            {incident.priority_tier.replace('_', ' ')} ({incident.triage_score}/100)
          </span>
          <Link
            to={`/incident/${incident.id}`}
            className="mono"
            style={{ fontWeight: 800, fontSize: 15, color: '#0f1e36', display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}
          >
            {incident.code} <ExternalLink size={13} />
          </Link>
          <span style={{ color: '#475569', fontSize: 14, fontWeight: 500 }}>
            {incident.location_label}
          </span>
          {incident.location_verified === 0 && (
            <span className="badge" style={{ background: '#fffbeb', color: '#b45309', borderColor: '#fde68a' }}>
              Location Unverified (Manual)
            </span>
          )}
          {incident.network_mode === 'OFFLINE_SMS' && (
            <span
              className="badge"
              style={{
                background: '#eff6ff',
                color: '#1e3a8a',
                borderColor: '#bfdbfe',
              }}
            >
              Synced via SMS/Mesh
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
              borderRadius: 8,
              background: platinum.expired ? '#fef2f2' : '#fffbeb',
              border: `1px solid ${platinum.expired ? '#fecaca' : '#fde68a'}`,
            }}
          >
            <Clock size={14} color={platinum.expired ? '#dc2626' : '#d97706'} />
            <span style={{ fontSize: 12, color: '#475569', fontWeight: 700 }}>PLATINUM (10m)</span>
            <span
              className="mono"
              style={{
                fontSize: 14,
                fontWeight: 800,
                color: platinum.expired ? '#dc2626' : '#b45309',
              }}
            >
              {platinum.text}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
              borderRadius: 8,
              background: golden.expired ? '#fef2f2' : '#f0fdfa',
              border: `1px solid ${golden.expired ? '#fecaca' : '#99f6e4'}`,
            }}
          >
            <Clock size={14} color={golden.expired ? '#dc2626' : '#0d9488'} />
            <span style={{ fontSize: 12, color: '#475569', fontWeight: 700 }}>GOLDEN HOUR (60m)</span>
            <span
              className="mono"
              style={{
                fontSize: 14,
                fontWeight: 800,
                color: golden.expired ? '#dc2626' : '#0f766e',
              }}
            >
              {golden.text}
            </span>
          </div>
        </div>
      </div>

      {incident.reroute_alert && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 12px',
            marginBottom: 12,
            borderRadius: 8,
            background: '#fffbeb',
            border: '1px solid #fcd34d',
            color: '#92400e',
            fontSize: 14,
            fontWeight: 600,
          }}
        >
          <ShieldAlert size={17} color="#d97706" />
          <span>ANTI-REJECTION AUTO-REROUTE ACTIVE: {incident.reroute_alert}</span>
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(9, minmax(88px, 1fr))',
          gap: 6,
          overflowX: 'auto',
          paddingBottom: 2,
        }}
      >
        {STAGES.map((stage, idx) => {
          const isDone = idx < currentIdx || (stage.key === 'CASE_CLOSURE' && incident.status === 'CASE_CLOSURE');
          const isActive = idx === currentIdx && incident.status !== 'CASE_CLOSURE';

          let bg = '#f8fafc';
          let border = '#e2e8f0';
          let textColor = '#64748b';

          if (isDone) {
            bg = '#f0fdfa';
            border = '#5eead4';
            textColor = '#0f766e';
          } else if (isActive) {
            bg = '#0f1e36';
            border = '#0f1e36';
            textColor = '#ffffff';
          }

          return (
            <div
              key={stage.key}
              style={{
                background: bg,
                border: `1px solid ${border}`,
                borderRadius: 8,
                padding: '8px 9px',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="mono" style={{ fontSize: 11, color: textColor, fontWeight: 700 }}>
                  0{idx + 1}
                </span>
                {isDone && <CheckCircle2 size={13} color="#0d9488" />}
                {isActive && (
                  <span style={{ width: 8, height: 8, borderRadius: 99, background: '#5eead4' }} />
                )}
              </div>
              <div style={{ fontSize: 12, fontWeight: isActive || isDone ? 700 : 500, color: textColor, lineHeight: 1.25 }}>
                {stage.label}
              </div>
            </div>
          );
        })}
      </div>

      {incident.golden_hour_risk && (
        <div style={{ marginTop: 12 }}>
          <GoldenHourRiskBanner risk={incident.golden_hour_risk} />
        </div>
      )}
    </div>
  );
}
