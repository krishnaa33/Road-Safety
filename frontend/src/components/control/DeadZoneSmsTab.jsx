import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Radio, Send, WifiOff } from 'lucide-react';

export default function DeadZoneSmsTab({ onRelaySmsPacket, busy }) {
  const [shortId, setShortId] = useState('INC09');
  const [lat, setLat] = useState('9.9082');
  const [lng, setLng] = useState('78.0945');
  const [veh, setVeh] = useState('HV');
  const [victims, setVictims] = useState('2');
  const [sev, setSev] = useState('C');

  const epochMin = Math.floor(Date.now() / 60000);
  const generated = `S112|${shortId}|${lat},${lng}|${veh}|${victims}|${sev}|${epochMin}`;

  const [rawInput, setRawInput] = useState('S112|INC09|9.9082,78.0945|HV|2|C');
  const [offlineSmsQueue, setOfflineSmsQueue] = useState([]);
  const [resultMsg, setResultMsg] = useState(null);

  const byteLen = new Blob([rawInput]).size;

  const handleDecodeAndIngest = async (pktText = rawInput) => {
    setResultMsg(null);
    try {
      const res = await onRelaySmsPacket({
        sms_packet: pktText,
        location_label: `2G Dead-Zone SMS Fix (${pktText.split('|')[2] || 'Unknown'})`,
      });
      if (res?.deduplicated) {
        setResultMsg({
          ok: true,
          warn: true,
          text: `DUPLICATE DETECTED: Packet "${pktText}" already reconstructed as ${res.incident.code}. Skipped duplicate creation.`,
        });
      } else {
        setResultMsg({
          ok: true,
          text: `RECONSTRUCTED INCIDENT ${res.incident.code} (${res.incident.severity}, Score ${res.incident.triage_score}/100) from ${new Blob([pktText]).size}-byte SMS payload.`,
        });
      }
    } catch (err) {
      setResultMsg({ ok: false, text: `INVALID PAYLOAD REJECTED: ${err.message}` });
    }
  };

  const handleQueueOfflineSms = () => {
    setOfflineSmsQueue((prev) => [
      ...prev,
      { id: `smsq-${Date.now()}`, packet: rawInput, queuedAt: new Date().toLocaleTimeString() },
    ]);
  };

  const handleFlushQueue = async () => {
    for (const item of offlineSmsQueue) {
      await handleDecodeAndIngest(item.packet);
    }
    setOfflineSmsQueue([]);
  };

  return (
    <div className="panel" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div
        style={{
          padding: '10px 14px',
          borderRadius: 8,
          background: '#fffbeb',
          border: '1px solid #fde68a',
          color: '#92400e',
          fontSize: 13,
          fontWeight: 700,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <WifiOff size={17} color="#d97706" />
        SIMULATED 2G DEAD-ZONE SMS GATEWAY — Clearly distinguishes simulated SMS packet ingestion from live carrier telecom integration.
      </div>

      <div className="grid-2" style={{ gap: 16, alignItems: 'start' }}>
        {/* Left: Compact S112 Payload Generator (< 100 bytes) */}
        <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontWeight: 800, fontSize: 15, color: '#0f172a' }}>
            Compact S112 Payload Generator (&lt; 100 Bytes)
          </div>

          <div className="grid-3" style={{ gap: 8 }}>
            <div>
              <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, marginBottom: 3 }}>Incident Ref</label>
              <input className="input mono" value={shortId} onChange={(e) => setShortId(e.target.value)} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, marginBottom: 3 }}>Lat</label>
              <input className="input mono" value={lat} onChange={(e) => setLat(e.target.value)} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, marginBottom: 3 }}>Lng</label>
              <input className="input mono" value={lng} onChange={(e) => setLng(e.target.value)} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, marginBottom: 3 }}>Vehicle</label>
              <select className="select" value={veh} onChange={(e) => setVeh(e.target.value)}>
                <option value="2W">2W (Two-Wheeler)</option>
                <option value="4W">4W (Four-Wheeler)</option>
                <option value="AR">AR (Auto-Rickshaw)</option>
                <option value="HV">HV (Heavy Vehicle)</option>
                <option value="PD">PD (Pedestrian)</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, marginBottom: 3 }}>Victims</label>
              <input className="input mono" type="number" min="1" max="99" value={victims} onChange={(e) => setVictims(e.target.value)} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, marginBottom: 3 }}>Severity</label>
              <select className="select" value={sev} onChange={(e) => setSev(e.target.value)}>
                <option value="C">C (Critical)</option>
                <option value="H">H (High)</option>
                <option value="M">M (Moderate)</option>
              </select>
            </div>
          </div>

          <div style={{ padding: 10, borderRadius: 8, background: '#ffffff', border: '1px solid #cbd5e1' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 700, color: '#0d9488' }}>
              <span>GENERATED PACKET</span>
              <span className="mono">{new Blob([generated]).size} bytes</span>
            </div>
            <div className="mono" style={{ fontSize: 13, fontWeight: 700, marginTop: 4, color: '#0f1e36' }}>
              {generated}
            </div>
          </div>

          <button type="button" className="btn btn-ghost" onClick={() => setRawInput(generated)}>
            Load Into Decoder →
          </button>
        </div>

        {/* Right: Decoder, Validator & Offline Message Queue */}
        <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 15, color: '#0f172a' }}>Control Room SMS Decoder</strong>
            <span className="badge" style={{ background: byteLen <= 100 ? '#f0fdfa' : '#fef2f2', color: byteLen <= 100 ? '#0f766e' : '#dc2626' }}>
              {byteLen} bytes
            </span>
          </div>

          <input
            aria-label="SMS Payload Input"
            className="input mono"
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
          />

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-ghost" style={{ minHeight: 34, fontSize: 12 }} onClick={() => setRawInput('S112|INC09|9.9082,78.0945|HV|2|C')}>
              Sample Heavy Crush
            </button>
            <button type="button" className="btn btn-ghost" style={{ minHeight: 34, fontSize: 12 }} onClick={() => setRawInput('S112|BAD|999,77|XX|0|Z')}>
              Sample Invalid Payload
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" disabled={busy} className="btn btn-primary" style={{ flex: 1 }} onClick={() => handleDecodeAndIngest(rawInput)}>
              <Send size={14} /> Decode &amp; Reconstruct Incident
            </button>
            <button type="button" disabled={busy} className="btn btn-amber" onClick={handleQueueOfflineSms}>
              Queue in 2G Buffer
            </button>
          </div>

          {resultMsg && (
            <div
              role="status"
              style={{
                padding: 10,
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 600,
                background: !resultMsg.ok ? '#fef2f2' : resultMsg.warn ? '#fffbeb' : '#f0fdfa',
                border: `1px solid ${!resultMsg.ok ? '#fecaca' : resultMsg.warn ? '#fde68a' : '#99f6e4'}`,
                color: !resultMsg.ok ? '#b91c1c' : resultMsg.warn ? '#92400e' : '#0f766e',
                display: 'flex',
                alignItems: 'center',
                gap: 7,
              }}
            >
              {resultMsg.ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              <span>{resultMsg.text}</span>
            </div>
          )}

          {offlineSmsQueue.length > 0 && (
            <div style={{ padding: 10, borderRadius: 8, background: '#eff6ff', border: '1px solid #bfdbfe' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: '#1e3a8a' }}>
                  2G DEAD-ZONE MESSAGE QUEUE ({offlineSmsQueue.length})
                </span>
                <button type="button" className="btn btn-violet" style={{ minHeight: 32, fontSize: 12 }} onClick={handleFlushQueue}>
                  <Radio size={13} /> Flush All
                </button>
              </div>
              {offlineSmsQueue.map((q) => (
                <div key={q.id} className="mono" style={{ fontSize: 11.5, color: '#0f172a' }}>
                  [{q.queuedAt}] {q.packet}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
