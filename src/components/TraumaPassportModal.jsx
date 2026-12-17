import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, Download, QrCode, ScanLine, ShieldCheck, Upload, X } from 'lucide-react';
import {
  decodeQrFromImageData,
  generateTraumaPassportQr,
  parseAndVerifyTraumaPassport,
} from '../utils/traumaPassport.js';

export default function TraumaPassportModal({
  open,
  mode = 'DISPLAY',
  incident,
  onClose,
  onScannedPassport,
}) {
  const [qrData, setQrData] = useState(null);
  const [scanResult, setScanResult] = useState(null);
  const [scanError, setScanError] = useState(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [rawPaste, setRawPaste] = useState('');
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);

  useEffect(() => {
    if (!open || mode !== 'DISPLAY' || !incident) return;
    generateTraumaPassportQr(incident).then(setQrData).catch(() => {});
  }, [open, mode, incident]);

  const stopCamera = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open) stopCamera();
    return () => stopCamera();
  }, [open]);

  const processDecoded = async (decoded) => {
    try {
      if (onScannedPassport) {
        await onScannedPassport(decoded);
      }
      setScanResult(decoded);
      setScanError(null);
    } catch (err) {
      setScanError(err.message);
    }
  };

  const startCameraScan = async () => {
    setScanError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);

      const tick = async () => {
        if (!videoRef.current || !canvasRef.current) return;
        const video = videoRef.current;
        if (video.readyState === video.HAVE_ENOUGH_DATA) {
          const canvas = canvasRef.current;
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          try {
            const decoded = await decodeQrFromImageData(imgData);
            if (decoded) {
              stopCamera();
              await processDecoded(decoded);
              return;
            }
          } catch (err) {
            setScanError(err.message);
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      setScanError(`Camera unavailable (${err.message}). Upload a QR PNG or click "Simulate EMT Tablet Scan".`);
    }
  };

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError(null);
    const img = new Image();
    img.onload = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      try {
        const decoded = await decodeQrFromImageData(imageData);
        if (!decoded) {
          setScanError('No valid QR code detected in the uploaded image.');
          return;
        }
        await processDecoded(decoded);
      } catch (err) {
        setScanError(err.message);
      }
    };
    img.src = URL.createObjectURL(file);
  };

  const handleSimulateScan = async () => {
    if (!incident) return;
    const generated = await generateTraumaPassportQr(incident);
    if (generated?.payload) {
      const verified = await parseAndVerifyTraumaPassport(generated.serialized);
      await processDecoded(verified);
    }
  };

  const handleManualPaste = async () => {
    try {
      const decoded = await parseAndVerifyTraumaPassport(rawPaste);
      await processDecoded(decoded);
    } catch (err) {
      setScanError(err.message);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2000,
        background: 'rgba(15, 23, 42, 0.55)',
        display: 'grid',
        placeItems: 'center',
        padding: 16,
      }}
    >
      <div className="panel" style={{ width: '100%', maxWidth: 560, padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 16, color: '#0f172a' }}>
            {mode === 'DISPLAY' ? <QrCode size={18} color="#0f1e36" /> : <ScanLine size={18} color="#0d9488" />}
            {mode === 'DISPLAY' ? 'Offline QR Trauma Passport v2.0 (PHI-Free)' : 'Scan Ambulance QR Trauma Passport v2.0'}
          </div>
          <button type="button" className="btn btn-ghost" style={{ minHeight: 34, padding: '4px 8px' }} aria-label="Close QR Modal" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {mode === 'DISPLAY' && qrData && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <div style={{ background: '#ffffff', border: '1px solid #cbd5e1', padding: 10, borderRadius: 10 }}>
              <img src={qrData.dataUrl} alt="Trauma Passport QR" style={{ width: 220, height: 220, display: 'block' }} />
            </div>
            <div style={{ textAlign: 'center', fontSize: 13.5, color: '#475569' }}>
              De-identified clinical QR (no patient name/phone/ID exposed). Protected via SHA-256 integrity hash &amp; AES-GCM local cache.
            </div>
            <div className="card mono" style={{ width: '100%', padding: 12, fontSize: 11.5, maxHeight: 150, overflowY: 'auto', color: '#0f172a' }}>
              <div>Schema: v{qrData.payload.schema_version} | Code: {qrData.payload.code} | Amb: {qrData.payload.ambulance_id}</div>
              <div>AVPU: {qrData.payload.avpu} | Airway: {qrData.payload.airway_breathing.airway} | Bleed: {qrData.payload.bleeding}</div>
              {qrData.payload.vitals && (
                <div>
                  Vitals: HR {qrData.payload.vitals.hr} | BP {qrData.payload.vitals.bp} | SpO2 {qrData.payload.vitals.spo2}% | SI {qrData.payload.vitals.shock_index}
                </div>
              )}
              <div>Integrity Hash: {qrData.payload.integrity_hash}</div>
            </div>
            <a
              href={qrData.dataUrl}
              download={`SETU112-passport-${qrData.payload.code}.png`}
              className="btn btn-primary"
              style={{ width: '100%', textDecoration: 'none' }}
            >
              <Download size={15} /> Download Offline QR PNG
            </a>
          </div>
        )}

        {mode === 'SCAN' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-primary" onClick={startCameraScan}>
                <Camera size={15} /> Scan via Webcam
              </button>
              <label className="btn btn-ghost" style={{ cursor: 'pointer' }}>
                <Upload size={15} /> Upload QR PNG
                <input type="file" accept="image/*" onChange={handleImageUpload} style={{ display: 'none' }} />
              </label>
              {incident && (
                <button type="button" className="btn btn-emerald" onClick={handleSimulateScan}>
                  <ScanLine size={15} /> Simulate EMT Tablet Scan
                </button>
              )}
            </div>

            {cameraActive && (
              <div style={{ borderRadius: 10, overflow: 'hidden', border: '1px solid #0f1e36' }}>
                <video ref={videoRef} style={{ width: '100%', maxHeight: 240, objectFit: 'cover' }} />
                <canvas ref={canvasRef} style={{ display: 'none' }} />
              </div>
            )}

            <div style={{ display: 'flex', gap: 6 }}>
              <input
                className="input mono"
                placeholder="Or paste SETU112-TRAUMA-PASSPORT JSON..."
                value={rawPaste}
                onChange={(e) => setRawPaste(e.target.value)}
              />
              <button type="button" className="btn btn-ghost" onClick={handleManualPaste}>
                Verify &amp; Import
              </button>
            </div>

            {scanError && (
              <div role="alert" style={{ padding: 10, borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: 13, fontWeight: 600 }}>
                {scanError}
              </div>
            )}

            {scanResult && (
              <div className="card" style={{ padding: 12, borderColor: '#0d9488', background: '#f0fdfa' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, color: '#0f766e' }}>
                    <CheckCircle2 size={16} /> Passport Imported ({scanResult.code})
                  </span>
                  <span className="badge" style={{ background: '#ffffff', color: '#0f766e', borderColor: '#99f6e4' }}>
                    <ShieldCheck size={12} /> Integrity Verified (v{scanResult.schema_version})
                  </span>
                </div>
                <div className="mono" style={{ fontSize: 12, lineHeight: 1.55, color: '#0f172a' }}>
                  <div>Ambulance: {scanResult.ambulance_id} | Vehicle: {scanResult.vehicle_type} | Victims: {scanResult.victim_count}</div>
                  <div>Crash Time: {new Date(scanResult.crash_timestamp).toLocaleString()}</div>
                  <div>Location: {scanResult.location?.label} ({scanResult.location?.lat}, {scanResult.location?.lng})</div>
                  <div>AVPU: {scanResult.avpu} | Airway: {scanResult.airway_breathing?.airway} | Breathing: {scanResult.airway_breathing?.breathing} | Bleeding: {scanResult.bleeding}</div>
                  {scanResult.vitals && (
                    <div>
                      Vitals: HR {scanResult.vitals.hr} | BP {scanResult.vitals.bp} | SpO2 {scanResult.vitals.spo2}% | RR {scanResult.vitals.rr} | SI {scanResult.vitals.shock_index}
                    </div>
                  )}
                  {scanResult.mist && (
                    <div>MIST: M={scanResult.mist.M} | I={scanResult.mist.I} | T={scanResult.mist.T}</div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
