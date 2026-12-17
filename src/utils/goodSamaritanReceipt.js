import { CITIZEN_TEXT } from './citizenI18n.js';

export function buildGoodSamaritanReceiptData(incident, lang = 'en') {
  const t = CITIZEN_TEXT[lang] || CITIZEN_TEXT.en;
  const reportedAt = incident.reported_at ? new Date(incident.reported_at).toLocaleString() : new Date().toLocaleString();
  const isVerified = incident.location_verified !== 0 && incident.location_verified !== false;
  const locationText = isVerified
    ? `${incident.location_label} (${Number(incident.location_lat).toFixed(4)}, ${Number(incident.location_lng).toFixed(4)}) [GPS Verified]`
    : `${incident.location_label} [Accuracy Unverified — Manual Entry]`;

  return {
    title: t.receiptTitle,
    incidentId: incident.code,
    internalId: incident.id,
    reportedAt,
    reporterRef: incident.reporter_ref || `GS-${incident.code}`,
    reporterName: incident.reported_by || 'Good Samaritan (Anonymous)',
    location: locationText,
    vehicleCategory: incident.vehicle_category || incident.crash_type,
    victimsCount: incident.victims_count || 1,
    acknowledgement:
      lang === 'ta'
        ? 'சாலை விபத்து அவசரத் தகவலைத் தகுந்த நேரத்தில் SETU 112 வழியாகப் புகாரளித்து உயிர்காக்கும் உதவி செய்தமைக்கு நன்றி.'
        : 'Thank you for promptly reporting a road-crash emergency via SETU 112 and assisting victim care within the Golden Hour.',
    rahVeerInfo: t.rahVeerInfo,
    disclaimer: t.receiptDisclaimer,
  };
}

export function downloadGoodSamaritanReceipt(incident, lang = 'en') {
  const r = buildGoodSamaritanReceiptData(incident, lang);
  const html = `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <title>${r.title} - ${r.incidentId}</title>
  <style>
    body { font-family: Arial, sans-serif; background: #f3f5f8; color: #0f172a; padding: 32px; }
    .card { max-width: 680px; margin: 0 auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 28px; }
    .header { border-bottom: 2px solid #0f1e36; padding-bottom: 14px; margin-bottom: 18px; }
    .brand { font-size: 20px; font-weight: 800; color: #0f1e36; }
    .sub { font-size: 13px; color: #475569; margin-top: 4px; }
    .row { display: flex; justify-content: space-between; padding: 9px 0; border-bottom: 1px solid #e2e8f0; gap: 16px; }
    .label { font-weight: 700; color: #475569; font-size: 13px; }
    .val { font-weight: 600; color: #0f172a; font-size: 14px; text-align: right; }
    .box { margin-top: 16px; padding: 12px 14px; border-radius: 8px; font-size: 13px; line-height: 1.5; }
    .rah { background: #f0fdfa; border: 1px solid #99f6e4; color: #0f766e; }
    .disc { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; font-weight: 700; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div class="brand">SETU 112 — Good Samaritan Acknowledgement</div>
      <div class="sub">${r.title}</div>
    </div>
    <div class="row"><span class="label">Incident ID</span><span class="val">${r.incidentId} (${r.internalId})</span></div>
    <div class="row"><span class="label">Reporting Timestamp</span><span class="val">${r.reportedAt}</span></div>
    <div class="row"><span class="label">Reporter Reference</span><span class="val">${r.reporterRef} (${r.reporterName})</span></div>
    <div class="row"><span class="label">Incident Location</span><span class="val">${r.location}</span></div>
    <div class="row"><span class="label">Vehicle / Victims</span><span class="val">${r.vehicleCategory} · ${r.victimsCount} victim(s)</span></div>
    <div class="box" style="background:#f8fafc;border:1px solid #e2e8f0;">${r.acknowledgement}</div>
    <div class="box rah"><strong>Rah-Veer Good Samaritan Information:</strong><br/>${r.rahVeerInfo}</div>
    <div class="box disc">${r.disclaimer}</div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `SETU112-GoodSamaritan-${r.incidentId}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
