import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  Ambulance,
  ArrowLeft,
  Bike,
  Building2,
  Car,
  CheckCircle2,
  Download,
  Footprints,
  HeartPulse,
  Languages,
  LocateFixed,
  MapPin,
  Printer,
  Radio,
  Share2,
  ShieldCheck,
  Truck,
  WifiOff,
} from 'lucide-react';
import { CITIZEN_TEXT } from '../utils/citizenI18n.js';
import { buildGoodSamaritanReceiptData, downloadGoodSamaritanReceipt } from '../utils/goodSamaritanReceipt.js';
import { buildCompressedSmsPacket, loadUiPreferences, saveUiPreferences } from '../utils/offlineQueue.js';

const VEHICLE_ICONS = {
  TWO_WHEELER: Bike,
  FOUR_WHEELER: Car,
  AUTO_RICKSHAW: Car,
  HEAVY_VEHICLE: Truck,
  PEDESTRIAN: Footprints,
};

export default function CitizenPortal({
  snapshot,
  selectedIncident,
  onSelectIncident,
  networkMode,
  outboxIncidents,
  onSubmitReport,
  onRelaySmsPacket,
}) {
  const [lang, setLang] = useState(() => loadUiPreferences().citizenLang || 'en');
  const [step, setStep] = useState('HOME'); // 'HOME' | 'DETAILS' | 'CONFIRMED'
  const [gpsState, setGpsState] = useState('IDLE'); // 'IDLE' | 'CHECKING' | 'VERIFIED' | 'UNAVAILABLE'
  const [coords, setCoords] = useState(null);
  const [accuracyMeters, setAccuracyMeters] = useState(null);
  const [manualLocation, setManualLocation] = useState('');
  const [vehicleCategory, setVehicleCategory] = useState('TWO_WHEELER');
  const [victimsCount, setVictimsCount] = useState(1);
  const [description, setDescription] = useState('');
  const [reporterName, setReporterName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [submittedIncidentId, setSubmittedIncidentId] = useState(null);
  const [queuedPacket, setQueuedPacket] = useState(null);
  const [shareNote, setShareNote] = useState(null);

  const t = CITIZEN_TEXT[lang] || CITIZEN_TEXT.en;

  const toggleLanguage = (nextLang) => {
    setLang(nextLang);
    saveUiPreferences({ citizenLang: nextLang });
  };

  // Passive initial GPS status check (non-blocking if user hasn't tapped SOS yet)
  useEffect(() => {
    if (!navigator.geolocation) {
      setGpsState('UNAVAILABLE');
    }
  }, []);

  useEffect(() => {
    if (queuedPacket && (!outboxIncidents || outboxIncidents.length === 0)) {
      setQueuedPacket(null);
    }
  }, [queuedPacket, outboxIncidents]);

  const requestGpsAndProceed = (goToDetails = true) => {
    setErrorMsg(null);
    if (!navigator.geolocation) {
      setGpsState('UNAVAILABLE');
      setCoords(null);
      if (goToDetails) setStep('DETAILS');
      return;
    }

    setGpsState('CHECKING');
    if (goToDetails) setStep('DETAILS');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        });
        setAccuracyMeters(Math.round(pos.coords.accuracy || 25));
        setGpsState('VERIFIED');
      },
      () => {
        setCoords(null);
        setGpsState('UNAVAILABLE');
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 15000 }
    );
  };

  const handleReportWithoutGps = () => {
    setErrorMsg(null);
    setCoords(null);
    setGpsState('UNAVAILABLE');
    setStep('DETAILS');
  };

  const handleSubmitSos = async (e) => {
    e.preventDefault();
    setErrorMsg(null);

    const hasVerifiedGps = gpsState === 'VERIFIED' && coords != null;
    if (!hasVerifiedGps && !manualLocation.trim()) {
      setErrorMsg(
        lang === 'ta'
          ? 'GPS கிடைக்காததால் விபத்து நடந்த இடத்தை உள்ளிடவும்.'
          : 'GPS is unavailable. Please enter the road or landmark location.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        crash_type: vehicleCategory,
        vehicle_category: vehicleCategory,
        victims_count: victimsCount,
        conscious_status: 'UNCERTAIN',
        bleeding_status: 'MODERATE',
        trapped_status: 'NOT_TRAPPED',
        airway_risk: false,
        location_lat: hasVerifiedGps ? coords.lat : 9.9252,
        location_lng: hasVerifiedGps ? coords.lng : 78.1198,
        location_verified: hasVerifiedGps,
        location_label: hasVerifiedGps
          ? manualLocation.trim()
            ? `${manualLocation.trim()} (GPS ${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`
            : `Verified GPS (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`
          : manualLocation.trim(),
        landmark: manualLocation.trim(),
        reported_by: reporterName.trim() || 'Good Samaritan (Anonymous)',
        notes: description.trim(),
        network_mode: networkMode === 'LOW_NET' ? 'LOW_NET' : 'ONLINE',
      };

      const res = await onSubmitReport(payload);
      if (res.queuedOffline) {
        setQueuedPacket(res.packet);
        setSubmittedIncidentId(null);
      } else {
        setQueuedPacket(null);
        setSubmittedIncidentId(res.incident.id);
        onSelectIncident?.(res.incident.id);
      }
      setStep('CONFIRMED');
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const liveIncident =
    (submittedIncidentId
      ? snapshot?.incidents?.find((i) => i.id === submittedIncidentId)
      : null) || selectedIncident;

  const handleShareLocation = async () => {
    if (!liveIncident) return;
    const shareText = `SETU 112 Emergency SOS\nIncident ID: ${liveIncident.code}\nLocation: ${liveIncident.location_label}\nMap: https://www.openstreetmap.org/?mlat=${liveIncident.location_lat}&mlon=${liveIncident.location_lng}#map=16/${liveIncident.location_lat}/${liveIncident.location_lng}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `SETU 112 - ${liveIncident.code}`, text: shareText });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setShareNote(t.copiedShare);
      setTimeout(() => setShareNote(null), 3000);
    } catch {
      setShareNote(shareText);
    }
  };

  const gpsStatusLabel =
    gpsState === 'CHECKING'
      ? t.gpsChecking
      : gpsState === 'VERIFIED'
        ? `${t.gpsVerified}${accuracyMeters ? ` (±${accuracyMeters}m)` : ''}`
        : gpsState === 'UNAVAILABLE'
          ? t.gpsUnavailable
          : t.gpsPending;

  const smsPreview = buildCompressedSmsPacket({
    location_lat: coords?.lat ?? 9.9252,
    location_lng: coords?.lng ?? 78.1198,
    victims_count: victimsCount,
    conscious_status: 'UNCERTAIN',
    bleeding_status: 'MODERATE',
    trapped_status: 'NOT_TRAPPED',
  });

  const receiptData = liveIncident ? buildGoodSamaritanReceiptData(liveIncident, lang) : null;

  return (
    <div style={{ maxWidth: 740, margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Top Citizen Branding + Language Switcher + GPS Status */}
      <div className="panel" style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 18, fontWeight: 800, color: '#0f1e36' }}>{t.brand}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: '#475569' }}>· {t.tagline}</span>
            </div>
            <div style={{ fontSize: 13, color: '#64748b', marginTop: 2 }}>{t.subtitle}</div>
          </div>

          {/* English / Tamil Language Toggle */}
          <div
            role="group"
            aria-label="Language selection"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#f1f5f9', padding: 3, borderRadius: 8, border: '1px solid #cbd5e1' }}
          >
            <Languages size={14} color="#0f1e36" style={{ marginLeft: 6 }} />
            <button
              type="button"
              className="btn"
              style={{
                minHeight: 34,
                padding: '4px 10px',
                fontSize: 13,
                background: lang === 'en' ? '#0f1e36' : 'transparent',
                color: lang === 'en' ? '#ffffff' : '#334155',
              }}
              onClick={() => toggleLanguage('en')}
            >
              English
            </button>
            <button
              type="button"
              className="btn"
              style={{
                minHeight: 34,
                padding: '4px 10px',
                fontSize: 13,
                background: lang === 'ta' ? '#0f1e36' : 'transparent',
                color: lang === 'ta' ? '#ffffff' : '#334155',
              }}
              onClick={() => toggleLanguage('ta')}
            >
              தமிழ்
            </button>
          </div>
        </div>

        {/* Current GPS Status Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            padding: '8px 12px',
            borderRadius: 8,
            background: gpsState === 'VERIFIED' ? '#f0fdfa' : gpsState === 'UNAVAILABLE' ? '#fffbeb' : '#f8fafc',
            border: `1px solid ${gpsState === 'VERIFIED' ? '#99f6e4' : gpsState === 'UNAVAILABLE' ? '#fde68a' : '#e2e8f0'}`,
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700, color: '#0f172a' }}>
            <LocateFixed size={15} color={gpsState === 'VERIFIED' ? '#0d9488' : '#d97706'} />
            {gpsStatusLabel}
          </span>
          {coords && (
            <span className="mono" style={{ fontSize: 12, color: '#0f766e', fontWeight: 700 }}>
              {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
            </span>
          )}
        </div>
      </div>

      {/* STEP 1: CALM MAIN SOS SCREEN */}
      {step === 'HOME' && (
        <>
          <div className="panel" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14, textAlign: 'center' }}>
            <button
              type="button"
              onClick={() => requestGpsAndProceed(true)}
              className="btn btn-danger"
              style={{
                width: '100%',
                minHeight: 118,
                borderRadius: 14,
                flexDirection: 'column',
                gap: 6,
                fontSize: 24,
                fontWeight: 800,
                letterSpacing: '0.02em',
              }}
            >
              <AlertOctagon size={34} />
              <span>{t.sosButton}</span>
              <span style={{ fontSize: 13.5, fontWeight: 500, opacity: 0.95 }}>{t.sosSub}</span>
            </button>

            <button
              type="button"
              onClick={handleReportWithoutGps}
              className="btn btn-ghost btn-lg"
              style={{ width: '100%' }}
            >
              <MapPin size={17} /> {t.reportNoGps}
            </button>
          </div>

          {/* Emergency Instructions */}
          <div className="panel" style={{ padding: 18 }}>
            <h2 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
              <HeartPulse size={18} color="#dc2626" /> {t.instructionsTitle}
            </h2>
            <ol style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 15, color: '#334155' }}>
              {t.instructions.map((line, idx) => (
                <li key={idx}>{line}</li>
              ))}
            </ol>
          </div>

          {/* Offline Outbox if any queued */}
          {outboxIncidents.length > 0 && (
            <div className="panel" style={{ padding: 16, borderColor: '#bfdbfe', background: '#eff6ff' }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#1e3a8a', marginBottom: 8 }}>
                <WifiOff size={14} style={{ display: 'inline', marginRight: 6 }} />
                {t.offlineOutboxTitle} ({outboxIncidents.length})
              </div>
              {outboxIncidents.map((pkt) => (
                <div
                  key={pkt.client_packet_id}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #bfdbfe',
                    borderRadius: 8,
                    padding: 10,
                    marginBottom: 6,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <span className="mono" style={{ fontSize: 12 }}>{pkt.sms_packet}</span>
                  <button type="button" className="btn btn-violet" onClick={() => onRelaySmsPacket(pkt)}>
                    <Radio size={14} /> {t.relaySms}
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* STEP 2: SIMPLE VISUAL SOS DETAILS */}
      {step === 'DETAILS' && (
        <form className="panel" onSubmit={handleSubmitSos} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <button type="button" className="btn btn-ghost" style={{ minHeight: 36 }} onClick={() => setStep('HOME')}>
              <ArrowLeft size={15} /> {t.back}
            </button>
            <span
              className="badge"
              style={{
                background: gpsState === 'VERIFIED' ? '#f0fdfa' : '#fffbeb',
                color: gpsState === 'VERIFIED' ? '#0f766e' : '#b45309',
                borderColor: gpsState === 'VERIFIED' ? '#99f6e4' : '#fde68a',
              }}
            >
              {gpsState === 'VERIFIED' ? t.locVerifiedBadge : t.locUnverifiedBadge}
            </span>
          </div>

          {/* 1. Location Box */}
          <div className="card" style={{ padding: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 800, fontSize: 15, color: '#0f172a' }}>{t.stepLocTitle}</span>
              <button type="button" className="btn btn-ghost" style={{ minHeight: 34, fontSize: 12 }} onClick={() => requestGpsAndProceed(false)}>
                <LocateFixed size={13} /> {t.retryGps}
              </button>
            </div>

            {coords && gpsState === 'VERIFIED' && (
              <div className="mono" style={{ fontSize: 13, color: '#0d9488', fontWeight: 700, marginBottom: 8 }}>
                Lat: {coords.lat} | Lng: {coords.lng}
              </div>
            )}

            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#475569', marginBottom: 5 }}>
              {gpsState === 'VERIFIED' ? t.manualLocLabel.replace('(Required)', '(Optional)') : t.manualLocLabel}
            </label>
            <input
              className="input"
              placeholder={t.manualLocPlaceholder}
              value={manualLocation}
              onChange={(e) => setManualLocation(e.target.value)}
            />
          </div>

          {/* 2. Large Visual Vehicle Category Cards */}
          <div>
            <div style={{ fontWeight: 800, fontSize: 15, color: '#0f172a', marginBottom: 8 }}>{t.stepVehicleTitle}</div>
            <div className="grid-2" style={{ gap: 10 }}>
              {t.vehicles.map((v) => {
                const Icon = VEHICLE_ICONS[v.id] || Car;
                const active = vehicleCategory === v.id;
                return (
                  <button
                    type="button"
                    key={v.id}
                    onClick={() => setVehicleCategory(v.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '13px 14px',
                      borderRadius: 10,
                      border: `2px solid ${active ? '#0f1e36' : '#cbd5e1'}`,
                      background: active ? '#0f1e36' : '#ffffff',
                      color: active ? '#ffffff' : '#0f172a',
                      cursor: 'pointer',
                      textAlign: 'left',
                      minHeight: 62,
                    }}
                  >
                    <Icon size={24} color={active ? '#5eead4' : '#0f1e36'} />
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 700 }}>{v.label}</div>
                      <div style={{ fontSize: 12, opacity: active ? 0.85 : 0.7 }}>{v.sub}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Approximate Number of Victims */}
          <div>
            <div style={{ fontWeight: 800, fontSize: 15, color: '#0f172a', marginBottom: 8 }}>{t.stepVictimsTitle}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {[1, 2, 3, 4].map((n) => {
                const active = victimsCount === n;
                return (
                  <button
                    type="button"
                    key={n}
                    onClick={() => setVictimsCount(n)}
                    className="btn btn-lg"
                    style={{
                      background: active ? '#0f1e36' : '#ffffff',
                      borderColor: active ? '#0f1e36' : '#cbd5e1',
                      color: active ? '#ffffff' : '#0f172a',
                      fontSize: 18,
                      fontWeight: 800,
                    }}
                  >
                    {n === 4 ? '4+' : n}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Optional Description & Reporter Name */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ fontWeight: 800, fontSize: 15, color: '#0f172a' }}>{t.stepDescLabel}</label>
            <input
              className="input"
              placeholder={t.descPlaceholder}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <input
              className="input"
              placeholder={t.reporterPlaceholder}
              value={reporterName}
              onChange={(e) => setReporterName(e.target.value)}
            />
          </div>

          {networkMode === 'OFFLINE' && (
            <div className="card" style={{ padding: 10, background: '#eff6ff', borderColor: '#bfdbfe' }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: '#1e3a8a' }}>OFFLINE SMS PAYLOAD</div>
              <div className="mono" style={{ fontSize: 12, color: '#0f172a' }}>{smsPreview}</div>
            </div>
          )}

          {errorMsg && (
            <div role="alert" style={{ padding: 11, borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: 14, fontWeight: 600 }}>
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className={`btn btn-lg ${networkMode === 'OFFLINE' ? 'btn-violet' : 'btn-danger'}`}
            style={{ minHeight: 56, fontSize: 16 }}
          >
            {submitting ? t.submitting : networkMode === 'OFFLINE' ? t.submitOffline : t.submitSos}
          </button>
        </form>
      )}

      {/* STEP 3: CONFIRMATION, LIVE TRACKING & GOOD SAMARITAN RECEIPT */}
      {step === 'CONFIRMED' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="panel" style={{ padding: 20, borderColor: '#5eead4', background: '#f0fdfa' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <CheckCircle2 size={26} color="#0d9488" />
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#0f766e' }}>
                {queuedPacket ? t.offlineOutboxTitle : t.confirmedTitle}
              </h2>
            </div>
            <p style={{ margin: 0, fontSize: 14, color: '#334155' }}>
              {queuedPacket
                ? `Queued offline packet: ${queuedPacket.sms_packet}`
                : t.confirmedSubtitle}
            </p>

            {liveIncident && (
              <div className="grid-2" style={{ gap: 10, marginTop: 14 }}>
                <div className="card" style={{ padding: 12, background: '#ffffff' }}>
                  <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>{t.incidentIdLabel}</div>
                  <div className="mono" style={{ fontSize: 18, fontWeight: 800, color: '#0f1e36', marginTop: 2 }}>
                    {liveIncident.code}
                  </div>
                </div>
                <div className="card" style={{ padding: 12, background: '#ffffff' }}>
                  <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>{t.statusLabel}</div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#0d9488', marginTop: 2 }}>
                    {liveIncident.status.replaceAll('_', ' ')}
                  </div>
                </div>
                <div className="card" style={{ padding: 12, background: '#ffffff' }}>
                  <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Ambulance size={14} /> {t.ambulanceLabel}
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginTop: 2 }}>
                    {liveIncident.assigned_ambulance
                      ? `${liveIncident.assigned_ambulance.call_sign} (${liveIncident.assigned_ambulance.eta_minutes ?? 0}m ETA)`
                      : t.awaitingDispatch}
                  </div>
                </div>
                <div className="card" style={{ padding: 12, background: '#ffffff' }}>
                  <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Building2 size={14} /> {t.hospitalLabel}
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginTop: 2 }}>
                    {liveIncident.assigned_hospital ? liveIncident.assigned_hospital.name : t.awaitingMatch}
                  </div>
                </div>
              </div>
            )}

            {liveIncident && (
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
                <button type="button" className="btn btn-primary" onClick={handleShareLocation}>
                  <Share2 size={15} /> {t.shareLocation}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setStep('HOME')}>
                  {t.newReport}
                </button>
              </div>
            )}
            {shareNote && (
              <div style={{ marginTop: 8, fontSize: 13, fontWeight: 600, color: '#0f766e' }}>{shareNote}</div>
            )}
          </div>

          {/* Good Samaritan Receipt Card */}
          {receiptData && (
            <div className="panel" style={{ padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#0f1e36', display: 'flex', alignItems: 'center', gap: 7 }}>
                    <ShieldCheck size={19} color="#0d9488" /> {receiptData.title}
                  </h3>
                </div>
              </div>

              <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ color: '#64748b', fontWeight: 600 }}>Incident ID</span>
                  <strong className="mono">{receiptData.incidentId}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ color: '#64748b', fontWeight: 600 }}>Timestamp</span>
                  <strong>{receiptData.reportedAt}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ color: '#64748b', fontWeight: 600 }}>Reporter Ref</span>
                  <strong className="mono">{receiptData.reporterRef}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ color: '#64748b', fontWeight: 600 }}>Location</span>
                  <strong style={{ textAlign: 'right' }}>{receiptData.location}</strong>
                </div>
                <div style={{ paddingTop: 8, borderTop: '1px solid #e2e8f0', color: '#0f172a' }}>
                  {receiptData.acknowledgement}
                </div>
              </div>

              <div style={{ marginTop: 12, padding: 12, borderRadius: 8, background: '#f0fdfa', border: '1px solid #99f6e4', fontSize: 13, color: '#0f766e' }}>
                {receiptData.rahVeerInfo}
              </div>

              <div style={{ marginTop: 10, padding: 12, borderRadius: 8, background: '#fffbeb', border: '1px solid #fde68a', fontSize: 13, fontWeight: 700, color: '#92400e' }}>
                {receiptData.disclaimer}
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
                <button type="button" className="btn btn-emerald" onClick={() => downloadGoodSamaritanReceipt(liveIncident, lang)}>
                  <Download size={15} /> {t.downloadReceipt}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => window.print()}>
                  <Printer size={15} /> {t.printReceipt}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
