import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, AlertTriangle, BarChart3, Building2, Clock, Info } from 'lucide-react';

const PIE_COLORS = ['#dc2626', '#d97706', '#0f1e36', '#0d9488'];

export default function AnalyticsPortal({ snapshot, selectedIncident }) {
  const hospitals = snapshot?.hospitals || [];
  const incidents = snapshot?.incidents || [];
  const kpis = snapshot?.kpis || {};
  const bn = snapshot?.bottleneck_analytics || {};
  const live = bn.live_metrics || {};

  const hospitalCapacityData = hospitals.map((h) => ({
    code: h.code,
    erFree: h.accepting_status === 'DIVERTED' ? 0 : h.er_bays_avail,
    erUsed: h.accepting_status === 'DIVERTED' ? h.er_bays_total : h.er_bays_total - h.er_bays_avail,
    icuFree: h.accepting_status === 'DIVERTED' ? 0 : h.icu_beds_avail,
  }));

  const severityMap = { CRITICAL: 0, HIGH: 0, MODERATE: 0 };
  for (const i of incidents) {
    severityMap[i.severity] = (severityMap[i.severity] || 0) + 1;
  }
  const severityData = Object.entries(severityMap).map(([name, value]) => ({ name, value }));

  const vitalsSeries = (selectedIncident?.vitals || [])
    .slice()
    .reverse()
    .map((v, idx) => ({
      t: new Date(v.recorded_at).toLocaleTimeString([], { minute: '2-digit', second: '2-digit' }) || `T+${idx}`,
      hr: v.hr,
      spo2: v.spo2,
      bpSys: v.bp_sys,
    }));

  const resourceUnavailData = bn.resource_unavailability || [];
  const historicalSeries = bn.historical_demo_series || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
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
        Emergency Bottleneck Analytics — Live session metrics are computed strictly from real recorded timestamps; historical pilot trends are clearly marked as benchmark demo data.
      </div>

      {/* Bottleneck KPI Strip */}
      <div className="grid-4" style={{ gap: 12 }}>
        <div className="panel" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b' }}>AVG DISPATCH DELAY (LIVE)</div>
          <div className="mono" style={{ fontSize: 24, fontWeight: 800, color: '#0f1e36', marginTop: 4 }}>
            {live.avg_dispatch_delay_sec !== null && live.avg_dispatch_delay_sec !== undefined
              ? `${live.avg_dispatch_delay_sec}s`
              : 'No Dispatches'}
          </div>
          <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
            Arrival: {live.avg_ambulance_arrival_min !== null && live.avg_ambulance_arrival_min !== undefined ? `${live.avg_ambulance_arrival_min}m` : 'Pending'}
          </div>
        </div>

        <div className="panel" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b' }}>HOSPITAL ACCEPT &amp; TRANSPORT</div>
          <div className="mono" style={{ fontSize: 24, fontWeight: 800, color: '#0d9488', marginTop: 4 }}>
            {live.avg_hospital_acceptance_sec !== null && live.avg_hospital_acceptance_sec !== undefined
              ? `${live.avg_hospital_acceptance_sec}s`
              : 'Pending'}
          </div>
          <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
            Avg Transport: {live.avg_transport_min !== null && live.avg_transport_min !== undefined ? `${live.avg_transport_min}m` : 'Pending'}
          </div>
        </div>

        <div className="panel" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b' }}>DIVERSION / REROUTE FREQUENCY</div>
          <div className="mono" style={{ fontSize: 24, fontWeight: 800, color: (live.hospital_rejection_reroutes || 0) > 0 ? '#d97706' : '#0d9488', marginTop: 4 }}>
            {live.hospital_rejection_reroutes ?? 0} Reroutes
          </div>
          <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
            {live.diverted_hospitals_now ?? 0} Hospital(s) Diverted/Full
          </div>
        </div>

        <div className="panel" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b' }}>GOLDEN HOUR COMPLIANCE</div>
          <div className="mono" style={{ fontSize: 24, fontWeight: 800, color: '#15803d', marginTop: 4 }}>
            {kpis.golden_hour_compliance_pct !== null && kpis.golden_hour_compliance_pct !== undefined
              ? `${kpis.golden_hour_compliance_pct}%`
              : 'Live Tracking'}
          </div>
          <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
            {incidents.length} Total Incidents · {kpis.offline_packets_synced ?? 0} SMS Relayed
          </div>
        </div>
      </div>

      <div className="grid-2" style={{ gap: 16 }}>
        {/* Historical Bottleneck Stages (Pilot Demo Series) */}
        <div className="panel" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <span style={{ fontWeight: 800, fontSize: 15, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 7 }}>
              <Clock size={17} color="#d97706" /> Bottleneck Stage Latency (Historical Pilot Data)
            </span>
            <span className="badge" style={{ background: '#fffbeb', color: '#92400e', borderColor: '#fde68a' }}>Demo Benchmark</span>
          </div>
          <div style={{ width: '100%', height: 245 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={historicalSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" stroke="#475569" fontSize={11} />
                <YAxis stroke="#475569" fontSize={11} unit="m" />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="dispatchMin" name="Dispatch Delay (m)" fill="#0f1e36" />
                <Bar dataKey="arrivalMin" name="Amb Arrival (m)" fill="#d97706" />
                <Bar dataKey="acceptMin" name="ER Accept (m)" fill="#dc2626" />
                <Bar dataKey="transportMin" name="Transport (m)" fill="#0d9488" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Golden Hour Target Compliance Trend */}
        <div className="panel" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <span style={{ fontWeight: 800, fontSize: 15, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 7 }}>
              <BarChart3 size={17} color="#0d9488" /> Golden Hour Compliance Trend (%)
            </span>
            <span className="badge" style={{ background: '#fffbeb', color: '#92400e', borderColor: '#fde68a' }}>Demo Benchmark</span>
          </div>
          <div style={{ width: '100%', height: 245 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={historicalSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" stroke="#475569" fontSize={11} />
                <YAxis stroke="#475569" fontSize={11} domain={[0, 100]} unit="%" />
                <Tooltip />
                <Area type="monotone" dataKey="compliancePct" name="Golden Hour Compliance (%)" stroke="#0d9488" fill="#99f6e4" strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Resource Unavailability Across Network */}
        <div className="panel" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 15, marginBottom: 12, color: '#0f172a' }}>
            <AlertTriangle size={17} color="#dc2626" /> Live Network Resource Unavailability
          </div>
          <div style={{ width: '100%', height: 235 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={resourceUnavailData} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" allowDecimals={false} stroke="#475569" fontSize={11} />
                <YAxis dataKey="resource" type="category" width={145} stroke="#475569" fontSize={11} />
                <Tooltip />
                <Bar dataKey="count" name="Affected Hospitals" fill="#dc2626" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Live Hospital ER & ICU Capacity */}
        <div className="panel" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 15, marginBottom: 12, color: '#0f172a' }}>
            <Building2 size={17} color="#0d9488" /> Live Trauma Network Bed Availability
          </div>
          <div style={{ width: '100%', height: 235 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hospitalCapacityData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="code" stroke="#475569" fontSize={12} />
                <YAxis stroke="#475569" fontSize={12} />
                <Tooltip />
                <Bar dataKey="erFree" name="ER Bays Free" fill="#0d9488" radius={[4, 4, 0, 0]} />
                <Bar dataKey="icuFree" name="ICU Beds Free" fill="#0f1e36" radius={[4, 4, 0, 0]} />
                <Bar dataKey="erUsed" name="Occupied / Diverted" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Live Patient Vitals Trend */}
        <div className="panel" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 15, marginBottom: 12, color: '#0f172a' }}>
            <Activity size={17} color="#dc2626" /> Telemetry Trend — {selectedIncident?.code || 'No Incident'}
          </div>
          {vitalsSeries.length > 0 ? (
            <div style={{ width: '100%', height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={vitalsSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="t" stroke="#475569" fontSize={12} />
                  <YAxis stroke="#475569" fontSize={12} />
                  <Tooltip />
                  <Line type="monotone" dataKey="hr" name="HR (bpm)" stroke="#dc2626" strokeWidth={2.2} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="spo2" name="SpO2 (%)" stroke="#0d9488" strokeWidth={2.2} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="bpSys" name="SBP (mmHg)" stroke="#0f1e36" strokeWidth={2.2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div style={{ height: 220, display: 'grid', placeItems: 'center', color: '#64748b', fontSize: 14 }}>
              Transmit vitals from the Ambulance / EMT portal to view live physiological curves.
            </div>
          )}
        </div>

        {/* Incident Severity Mix */}
        <div className="panel" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 15, marginBottom: 12, color: '#0f172a' }}>
            <BarChart3 size={17} color="#0f1e36" /> Live Incident Severity Mix
          </div>
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={severityData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={75} label>
                  {severityData.map((entry, idx) => (
                    <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
