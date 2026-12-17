import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileCheck2, Search, ShieldAlert } from 'lucide-react';

const SCHEMES = [
  { id: 'PM_RAHAT', label: 'PM-RAHAT', full: 'PM-RAHAT Cashless Trauma Package Prep' },
  { id: 'ABHA_PHID', label: 'ABHA / PHID Lookup', full: 'ABHA Health ID / PHID Sandbox Lookup' },
  { id: 'TMS_2_0', label: 'TMS 2.0', full: 'Transaction Management System (TMS 2.0) Draft' },
  { id: 'E_DAR', label: 'e-DAR Police Reporting', full: 'Electronic Detailed Accident Report (e-DAR) Draft' },
];

export default function SchemeAutomationTab({ hospital, incident, busy, onPrepareScheme }) {
  const [activeScheme, setActiveScheme] = useState('PM_RAHAT');
  const [abhaInput, setAbhaInput] = useState('');
  const [abhaLookupMsg, setAbhaLookupMsg] = useState(null);
  const [patientName, setPatientName] = useState('Unknown Male (Pre-Registered)');
  const [policeStation, setPoliceStation] = useState('Hauz Khas / Vasant Kunj Traffic Circle');
  const [firRef, setFirRef] = useState('');
  const [packageCode, setPackageCode] = useState('TRM-POLY-01 (Polytrauma Stabilization)');
  const [docsChecked, setDocsChecked] = useState({
    ePcrAttached: true,
    mlcInitiated: true,
    identityDocument: false,
    policeIntimation: false,
  });

  if (!incident) {
    return (
      <div className="panel" style={{ padding: 24, color: '#475569', fontSize: 15 }}>
        Select an active incident to prepare administrative &amp; scheme drafts.
      </div>
    );
  }

  const missingDocs = [];
  if (!docsChecked.ePcrAttached) missingDocs.push('Pre-Hospital e-PCR / MIST Summary');
  if (!docsChecked.mlcInitiated) missingDocs.push('Medico-Legal Case (MLC) Number');
  if (!docsChecked.identityDocument) missingDocs.push('Patient Photo ID / Aadhaar / ABHA Verification');
  if (activeScheme === 'E_DAR' && !docsChecked.policeIntimation) missingDocs.push('Police Station Intimation / GD Entry');

  const readinessScore = Math.round(((4 - missingDocs.length) / 4) * 100);

  const handleSimulatedAbhaLookup = () => {
    if (!abhaInput.trim()) {
      setAbhaLookupMsg('Enter a 14-digit ABHA / PHID number to query Sandbox.');
      return;
    }
    setAbhaLookupMsg(
      `SANDBOX LOOKUP RESULT: ABHA ${abhaInput} matched simulated profile (${patientName}) — Not connected to live NHA registry.`
    );
  };

  const handleSavePrep = async () => {
    await onPrepareScheme(incident.id, {
      hospital_id: hospital.id,
      scheme_type: activeScheme,
      readiness_score: readinessScore,
      missing_docs: missingDocs,
      form_data: {
        incident_code: incident.code,
        er_mrn: incident.admission_packet?.er_mrn || incident.admission_packet?.patient_temp_id,
        hospital_code: hospital.code,
        patient_name: patientName,
        abha_id: abhaInput || 'Pending',
        package_code: packageCode,
        police_station: policeStation,
        fir_ref: firRef || 'Pending',
        location: incident.location_label,
      },
      created_by: `${hospital.code} Admin Prep`,
    });
  };

  const handleDownloadSummary = () => {
    const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>${activeScheme} Sandbox Summary - ${incident.code}</title>
<style>body{font-family:Arial,sans-serif;padding:28px;color:#0f172a;} .warn{background:#fffbeb;border:2px solid #d97706;padding:12px;margin-bottom:16px;font-weight:bold;color:#92400e;} .box{border:1px solid #cbd5e1;padding:16px;border-radius:8px;}</style>
</head><body>
<div class="warn">SANDBOX / SIMULATED GOVERNMENT INTEGRATION — THIS IS A PREPARATION SUMMARY ONLY. NO ACTUAL CLAIM, BENEFIT, OR POLICE REPORT HAS BEEN SUBMITTED.</div>
<h2>SETU 112 Administrative Prep: ${activeScheme}</h2>
<div class="box">
  <p><strong>Incident ID:</strong> ${incident.code}</p>
  <p><strong>Hospital:</strong> ${hospital.name} (${hospital.code})</p>
  <p><strong>ER MRN / Temp ID:</strong> ${incident.admission_packet?.er_mrn || incident.admission_packet?.patient_temp_id || 'Pending'}</p>
  <p><strong>Patient Reference:</strong> ${patientName}</p>
  <p><strong>Location:</strong> ${incident.location_label}</p>
  <p><strong>Readiness Score:</strong> ${readinessScore}%</p>
  <p><strong>Missing Documents:</strong> ${missingDocs.length ? missingDocs.join(', ') : 'None'}</p>
</div>
</body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SETU112-${activeScheme}-Sandbox-${incident.code}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Explicit Sandbox Label */}
      <div
        style={{
          padding: '12px 14px',
          borderRadius: 10,
          background: '#fffbeb',
          border: '2px solid #d97706',
          color: '#92400e',
          fontSize: 13.5,
          fontWeight: 700,
          display: 'flex',
          alignItems: 'center',
          gap: 9,
        }}
      >
        <ShieldAlert size={20} color="#d97706" />
        <span>
          SANDBOX / SIMULATED GOVERNMENT INTEGRATION: Prepares pre-populated administrative packets only. No live government claim, ABHA verification, or police e-DAR filing is submitted. Clinical admission remains 100% independent of paperwork.
        </span>
      </div>

      {/* Scheme Selector */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {SCHEMES.map((s) => {
          const active = activeScheme === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setActiveScheme(s.id)}
              className="btn"
              style={{
                background: active ? '#0f1e36' : '#ffffff',
                borderColor: active ? '#0f1e36' : '#cbd5e1',
                color: active ? '#ffffff' : '#0f172a',
              }}
            >
              {s.label}
            </button>
          );
        })}
      </div>

      <div className="grid-2" style={{ gap: 14, alignItems: 'start' }}>
        {/* Left: Pre-Populated Form */}
        <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontWeight: 800, fontSize: 15, color: '#0f172a' }}>
            {SCHEMES.find((s) => s.id === activeScheme)?.full}
          </div>

          <div className="grid-2" style={{ gap: 8, fontSize: 13 }}>
            <div>
              <span style={{ color: '#64748b', fontWeight: 700 }}>Incident ID:</span>{' '}
              <strong className="mono">{incident.code}</strong>
            </div>
            <div>
              <span style={{ color: '#64748b', fontWeight: 700 }}>ER MRN / Temp:</span>{' '}
              <strong className="mono">{incident.admission_packet?.er_mrn || incident.admission_packet?.patient_temp_id}</strong>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>Patient Name / Identifier</label>
            <input className="input" value={patientName} onChange={(e) => setPatientName(e.target.value)} />
          </div>

          {activeScheme === 'ABHA_PHID' && (
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>ABHA / PHID (14-digit Sandbox Lookup)</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input className="input mono" placeholder="91-XXXX-XXXX-XXXX" value={abhaInput} onChange={(e) => setAbhaInput(e.target.value)} />
                <button type="button" className="btn btn-primary" onClick={handleSimulatedAbhaLookup}>
                  <Search size={14} /> Lookup
                </button>
              </div>
              {abhaLookupMsg && <div style={{ fontSize: 12, color: '#92400e', marginTop: 4, fontWeight: 600 }}>{abhaLookupMsg}</div>}
            </div>
          )}

          {(activeScheme === 'PM_RAHAT' || activeScheme === 'TMS_2_0') && (
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>Mapped Trauma Package Code</label>
              <input className="input" value={packageCode} onChange={(e) => setPackageCode(e.target.value)} />
            </div>
          )}

          {activeScheme === 'E_DAR' && (
            <>
              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>Jurisdiction Police Station</label>
                <input className="input" value={policeStation} onChange={(e) => setPoliceStation(e.target.value)} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>GD / FIR Reference (Optional)</label>
                <input className="input" placeholder="Pending police entry" value={firRef} onChange={(e) => setFirRef(e.target.value)} />
              </div>
            </>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={handleSavePrep}>
              <FileCheck2 size={15} /> Save Sandbox Draft
            </button>
            <button type="button" className="btn btn-ghost" onClick={handleDownloadSummary}>
              <Download size={15} /> Download Summary
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => window.print()}>
              Print / Save PDF
            </button>
          </div>
        </div>

        {/* Right: Missing Documents & Submission-Readiness Checklist */}
        <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 14.5, color: '#0f172a' }}>Submission-Readiness Checklist</strong>
            <span className="mono" style={{ fontWeight: 800, color: readinessScore === 100 ? '#0d9488' : '#d97706' }}>
              {readinessScore}% Ready
            </span>
          </div>

          {[
            ['ePcrAttached', 'Pre-Hospital e-PCR / MIST Summary'],
            ['mlcInitiated', 'Medico-Legal Case (MLC) Number'],
            ['identityDocument', 'Patient ID / Aadhaar / ABHA Verified'],
            ['policeIntimation', 'Police Intimation / e-DAR GD Reference'],
          ].map(([key, label]) => (
            <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={docsChecked[key]}
                onChange={(e) => setDocsChecked((p) => ({ ...p, [key]: e.target.checked }))}
                style={{ width: 17, height: 17 }}
              />
              {label}
            </label>
          ))}

          {missingDocs.length > 0 ? (
            <div style={{ padding: 10, borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca', fontSize: 12.5, color: '#991b1b' }}>
              <div style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 5, marginBottom: 4 }}>
                <AlertTriangle size={14} /> Missing Documents ({missingDocs.length})
              </div>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {missingDocs.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </div>
          ) : (
            <div style={{ padding: 10, borderRadius: 8, background: '#f0fdfa', border: '1px solid #99f6e4', fontSize: 13, color: '#0f766e', fontWeight: 700 }}>
              <CheckCircle2 size={15} style={{ display: 'inline', marginRight: 6 }} />
              All checklist items satisfied for sandbox submission.
            </div>
          )}

          {/* Submission History */}
          {incident.scheme_preparations?.length > 0 && (
            <div style={{ marginTop: 4 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#64748b', marginBottom: 5 }}>SANDBOX DRAFT HISTORY</div>
              {incident.scheme_preparations.map((sp) => (
                <div key={sp.id} className="mono" style={{ fontSize: 11.5, padding: '6px 8px', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 6, marginBottom: 4 }}>
                  {sp.scheme_type} · {sp.readiness_score}% · {sp.status} · {new Date(sp.created_at).toLocaleTimeString()}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
