import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  Ambulance,
  ArrowRight,
  BarChart3,
  Building2,
  Compass,
  PlayCircle,
  Radio,
  ShieldCheck,
} from 'lucide-react';

export default function LandingPage({ snapshot, onSelectIncident }) {
  const kpis = snapshot?.kpis || {};
  const incidents = snapshot?.incidents || [];

  const roles = [
    {
      path: '/sos',
      title: 'Citizen / Good Samaritan',
      subtitle: '1-Tap Crash SOS & Offline SMS Relay',
      desc: 'Report highway crashes in seconds with browser GPS or map pin, offline IndexedDB queue, and live ambulance ETA tracking.',
      icon: AlertOctagon,
      accent: '#dc2626',
      bg: '#fef2f2',
      cta: 'Open SOS Interface',
    },
    {
      path: '/ambulance',
      title: 'Ambulance / EMT Crew',
      subtitle: 'Vitals Telemetry & QR Trauma Passport',
      desc: 'Update scene progression, stream live HR/SpO2/BP/GCS & Shock Index, receive anti-rejection hospital locks, and generate offline QR passports.',
      icon: Ambulance,
      accent: '#d97706',
      bg: '#fffbeb',
      cta: 'Open EMT Console',
    },
    {
      path: '/hospital',
      title: 'Hospital Emergency Dept',
      subtitle: 'Pre-Alert Bay Lock & Zero-Delay Admission',
      desc: 'Manage real-time ER/ICU bed readiness, scan incoming QR Trauma Passports, lock trauma bays pre-arrival, and issue instant ER MRNs.',
      icon: Building2,
      accent: '#0d9488',
      bg: '#f0fdfa',
      cta: 'Open Hospital Portal',
    },
    {
      path: '/control',
      title: 'Central Control Room 112',
      subtitle: 'Smart Dispatch & Anti-Rejection Matching',
      desc: 'Monitor all active incidents on OpenStreetMap + OSRM routes, dispatch top-ranked trauma units, and coordinate dynamic hospital reroutes.',
      icon: Radio,
      accent: '#0f1e36',
      bg: '#eff6ff',
      cta: 'Open Command Center',
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Authoritative SETU 112 Command Hero */}
      <section
        className="panel"
        style={{
          padding: '28px 28px',
          background: '#0f1e36',
          color: '#ffffff',
          borderColor: '#1e3a5f',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 20 }}>
          <div style={{ maxWidth: 720 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '4px 10px', borderRadius: 6, background: 'rgba(13,148,136,0.22)', border: '1px solid rgba(45,212,191,0.4)', fontSize: 12, fontWeight: 700, color: '#99f6e4', marginBottom: 12 }}>
              <ShieldCheck size={14} /> GOLDEN HOUR (0–60m) &amp; PLATINUM HOUR (0–10m) ORCHESTRATION
            </div>
            <h1 style={{ margin: '0 0 8px', fontSize: 30, fontWeight: 800, letterSpacing: '-0.02em', color: '#ffffff' }}>
              SETU 112
            </h1>
            <p style={{ margin: '0 0 12px', fontSize: 18, fontWeight: 600, color: '#cbd5e1' }}>
              From Crash to Critical Care. Without Delay.
            </p>
            <p style={{ margin: 0, fontSize: 15, color: '#94a3b8', lineHeight: 1.6 }}>
              One unified post-crash emergency response ecosystem synchronizing citizens, ambulances, hospital emergency departments, and central 112 dispatch on a single continuous 9-stage lifecycle.
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 230 }}>
            <Link to="/demo" className="btn btn-lg btn-emerald" style={{ textDecoration: 'none' }}>
              <PlayCircle size={18} /> Launch Guided Demo
            </Link>
            <Link to="/analytics" className="btn btn-ghost" style={{ textDecoration: 'none' }}>
              <BarChart3 size={16} /> View Response Analytics
            </Link>
          </div>
        </div>

        {/* Live System Readiness Bar */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: 12,
            marginTop: 22,
            paddingTop: 18,
            borderTop: '1px solid rgba(148,163,184,0.2)',
          }}
          className="grid-4"
        >
          <div>
            <div style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>ACTIVE INCIDENTS</div>
            <div className="mono" style={{ fontSize: 22, fontWeight: 800, color: '#f87171', marginTop: 2 }}>
              {kpis.active_incidents ?? 0}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>READY AMBULANCES</div>
            <div className="mono" style={{ fontSize: 22, fontWeight: 800, color: '#ffffff', marginTop: 2 }}>
              {kpis.available_ambulances ?? 0}/{kpis.total_ambulances ?? 0}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>AVAILABLE ER / ICU</div>
            <div className="mono" style={{ fontSize: 22, fontWeight: 800, color: '#5eead4', marginTop: 2 }}>
              {kpis.total_er_bays_avail ?? 0} ER / {kpis.total_icu_beds_avail ?? 0} ICU
            </div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>GATE REJECTION RATE</div>
            <div className="mono" style={{ fontSize: 22, fontWeight: 800, color: '#5eead4', marginTop: 2 }}>
              0%
            </div>
          </div>
        </div>
      </section>

      {/* Four Primary Role Portals */}
      <section>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#0f172a' }}>
            Select Role Console (Public Demo Unlocked)
          </h2>
          <span style={{ fontSize: 14, color: '#475569' }}>
            All four consoles share real-time database state.
          </span>
        </div>

        <div className="grid-2" style={{ gap: 16 }}>
          {roles.map((role) => {
            const Icon = role.icon;
            return (
              <div key={role.path} className="panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 10,
                        background: role.bg,
                        border: `1px solid ${role.accent}33`,
                        display: 'grid',
                        placeItems: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Icon size={22} color={role.accent} />
                    </div>
                    <div>
                      <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#0f172a' }}>{role.title}</h3>
                      <div style={{ fontSize: 13, fontWeight: 600, color: role.accent }}>{role.subtitle}</div>
                    </div>
                  </div>
                  <p style={{ margin: 0, fontSize: 15, color: '#475569', lineHeight: 1.5 }}>{role.desc}</p>
                </div>

                <Link
                  to={role.path}
                  className="btn btn-lg"
                  style={{
                    background: role.accent,
                    color: '#ffffff',
                    textDecoration: 'none',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>{role.cta}</span>
                  <ArrowRight size={18} />
                </Link>
              </div>
            );
          })}
        </div>
      </section>

      {/* Active Incidents Dossier Quick-Jump */}
      <section className="panel" style={{ padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Compass size={18} color="#0f1e36" /> Active Incident Dossiers
          </h2>
          <Link to="/control" style={{ fontSize: 14, fontWeight: 600, color: '#0f1e36', textDecoration: 'none' }}>
            Open Full Control Map →
          </Link>
        </div>

        {incidents.length === 0 ? (
          <div style={{ fontSize: 15, color: '#475569' }}>
            No incidents reported yet. Use Citizen SOS (/sos) or Guided Demo (/demo) to start an emergency response.
          </div>
        ) : (
          <div className="grid-2" style={{ gap: 12 }}>
            {incidents.slice(0, 4).map((inc) => (
              <Link
                key={inc.id}
                to={`/incident/${inc.id}`}
                onClick={() => onSelectIncident?.(inc.id)}
                className="card"
                style={{
                  padding: 14,
                  textDecoration: 'none',
                  color: '#0f172a',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="mono" style={{ fontWeight: 800, fontSize: 15 }}>{inc.code}</span>
                    <span
                      className="badge"
                      style={{
                        background: inc.severity === 'CRITICAL' ? '#fef2f2' : '#fffbeb',
                        color: inc.severity === 'CRITICAL' ? '#dc2626' : '#d97706',
                        borderColor: inc.severity === 'CRITICAL' ? '#fecaca' : '#fde68a',
                      }}
                    >
                      {inc.status.replaceAll('_', ' ')}
                    </span>
                  </div>
                  <div style={{ fontSize: 14, color: '#475569', marginTop: 4 }}>{inc.location_label}</div>
                </div>
                <ArrowRight size={18} color="#0f1e36" />
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
