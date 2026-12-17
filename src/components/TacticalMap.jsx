import React, { useEffect, useState } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  CircleMarker,
  useMapEvents,
} from 'react-leaflet';
import L from 'leaflet';
import { Crosshair, Navigation, Route } from 'lucide-react';
import { fetchRoadRoute } from '../utils/routing.js';

function createHospitalIcon(hospital, isMatched) {
  const diverted = hospital.accepting_status === 'DIVERTED' || hospital.er_bays_avail <= 0;
  const color = diverted ? '#dc2626' : '#0d9488';
  const ring = isMatched ? 'box-shadow:0 0 0 3px #0d9488;' : '';
  return L.divIcon({
    className: 'setu-map-icon',
    html: `<div style="display:flex;align-items:center;gap:4px;">
      <div style="width:24px;height:24px;border-radius:6px;background:#ffffff;border:2px solid ${color};color:${color};font-weight:800;font-size:12px;display:flex;align-items:center;justify-content:center;${ring}">H</div>
      <div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:5px;padding:1px 5px;font-size:10px;line-height:1.2;color:#0f172a;white-space:nowrap;box-shadow:0 1px 2px rgba(15,23,42,0.12);">
        <div style="font-weight:700">${hospital.code}</div>
        <div style="font-family:JetBrains Mono,monospace;color:${diverted ? '#dc2626' : '#0f766e'};font-size:9px;font-weight:700">${diverted ? 'DIVERT' : `ER:${hospital.er_bays_avail} ICU:${hospital.icu_beds_avail}`}</div>
      </div>
    </div>`,
    iconSize: [110, 28],
    iconAnchor: [12, 12],
  });
}

function createAmbulanceIcon(amb) {
  const active = amb.status !== 'AVAILABLE';
  const bg = active ? '#0f1e36' : '#475569';
  return L.divIcon({
    className: 'setu-map-icon',
    html: `<div style="display:flex;align-items:center;gap:4px;">
      <div style="width:22px;height:18px;border-radius:5px;background:${bg};border:2px solid #ffffff;color:#fff;font-weight:800;font-size:9px;font-family:JetBrains Mono,monospace;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 3px rgba(15,23,42,0.3);">A</div>
      <div style="background:#0f1e36;border-radius:4px;padding:1px 5px;font-family:JetBrains Mono,monospace;font-size:9.5px;color:#ffffff;white-space:nowrap;">
        ${amb.call_sign.replace('PRANA-', '')}${amb.eta_minutes ? ` ${amb.eta_minutes}m` : ''}
      </div>
    </div>`,
    iconSize: [105, 22],
    iconAnchor: [11, 9],
  });
}

function createSupportUnitIcon(unit) {
  const isFire = unit.unit_role === 'FIRE_EXTRICATION';
  const bg = isFire ? '#d97706' : '#1e3a8a';
  const tag = isFire ? 'F' : 'T';
  return L.divIcon({
    className: 'setu-map-icon',
    html: `<div style="display:flex;align-items:center;gap:4px;">
      <div style="width:20px;height:20px;border-radius:99px;background:${bg};border:2px solid #ffffff;color:#fff;font-weight:800;font-size:9px;font-family:JetBrains Mono,monospace;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 3px rgba(15,23,42,0.3);">${tag}</div>
      <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:4px;padding:1px 4px;font-family:JetBrains Mono,monospace;font-size:8.5px;color:#92400e;white-space:nowrap;">
        ${unit.call_sign}
      </div>
    </div>`,
    iconSize: [96, 22],
    iconAnchor: [10, 10],
  });
}

function MapClickHandler({ enabled, onPick }) {
  useMapEvents({
    click(e) {
      if (enabled && onPick) {
        onPick({
          lat: Number(e.latlng.lat.toFixed(4)),
          lng: Number(e.latlng.lng.toFixed(4)),
        });
      }
    },
  });
  return null;
}

export default function TacticalMap({
  hospitals = [],
  ambulances = [],
  emergencyUnits = [],
  incidents = [],
  selectedIncident = null,
  onSelectIncident,
  onInspectEntity,
  pickLocationMode = false,
  pickedLocation = null,
  onPickLocation,
  networkMode = 'ONLINE',
  compact = false,
}) {
  const [dispatchRoute, setDispatchRoute] = useState(null);
  const [transportRoute, setTransportRoute] = useState(null);

  const selAmb = selectedIncident?.assigned_ambulance;
  const selHosp = selectedIncident?.assigned_hospital;
  const isOffline = networkMode === 'OFFLINE';

  useEffect(() => {
    let active = true;
    if (!selectedIncident || !selAmb || selAmb.status === 'TRANSPORTING' || selAmb.status === 'AT_HOSPITAL') {
      setDispatchRoute(null);
      return;
    }
    fetchRoadRoute(selAmb.lat, selAmb.lng, selectedIncident.location_lat, selectedIncident.location_lng, isOffline).then(
      (res) => {
        if (active) setDispatchRoute(res);
      }
    );
    return () => {
      active = false;
    };
  }, [selectedIncident?.id, selAmb?.id, selAmb?.lat, selAmb?.lng, selAmb?.status, isOffline]);

  useEffect(() => {
    let active = true;
    if (!selectedIncident || !selHosp) {
      setTransportRoute(null);
      return;
    }
    const startLat = selAmb?.status === 'TRANSPORTING' ? selAmb.lat : selectedIncident.location_lat;
    const startLng = selAmb?.status === 'TRANSPORTING' ? selAmb.lng : selectedIncident.location_lng;
    fetchRoadRoute(startLat, startLng, selHosp.lat, selHosp.lng, isOffline).then((res) => {
      if (active) setTransportRoute(res);
    });
    return () => {
      active = false;
    };
  }, [selectedIncident?.id, selHosp?.id, selAmb?.status, selAmb?.lat, selAmb?.lng, isOffline]);

  const routeSource = transportRoute?.source || dispatchRoute?.source || 'OSRM / FALLBACK';

  return (
    <div className="panel" style={{ padding: 14, position: 'relative', overflow: 'hidden' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 10,
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Navigation size={16} color="#0f1e36" />
          <span style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>
            Live Operations Map (OpenStreetMap + Leaflet)
          </span>
          <span
            className="badge"
            style={{
              background: routeSource === 'OSRM' ? '#f0fdfa' : '#fffbeb',
              color: routeSource === 'OSRM' ? '#0f766e' : '#b45309',
              borderColor: routeSource === 'OSRM' ? '#99f6e4' : '#fde68a',
            }}
          >
            <Route size={11} /> {routeSource === 'OSRM' ? 'OSRM Road Route' : 'Fallback Vector Route'}
          </span>
          {pickLocationMode && (
            <span
              className="badge"
              style={{ background: '#eff6ff', color: '#0f1e36', borderColor: '#bfdbfe' }}
            >
              <Crosshair size={11} /> Click map to pin crash GPS
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 11.5, color: '#475569', fontWeight: 600, flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 9, height: 9, borderRadius: 99, background: '#dc2626' }} /> Crash
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 9, height: 9, borderRadius: 2, background: '#0f1e36' }} /> Ambulance
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 9, height: 9, borderRadius: 2, background: '#0d9488' }} /> Hospital
          </span>
          {emergencyUnits.length > 0 && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 9, height: 9, borderRadius: 99, background: '#d97706' }} /> Fire/Support
            </span>
          )}
        </div>
      </div>

      <div
        style={{
          height: compact ? 310 : 410,
          borderRadius: 10,
          overflow: 'hidden',
          border: '1px solid #cbd5e1',
          position: 'relative',
          zIndex: 0,
          isolation: 'isolate',
        }}
      >
        <MapContainer
          center={[9.9252, 78.1198]}
          zoom={13}
          style={{ width: '100%', height: '100%' }}
          scrollWheelZoom={true}
        >
          <TileLayer
            attribution='&copy; OpenStreetMap contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <MapClickHandler enabled={pickLocationMode} onPick={onPickLocation} />

          {dispatchRoute && (
            <Polyline
              positions={dispatchRoute.coordinates}
              pathOptions={{ color: '#0f1e36', weight: 4, dashArray: '8 6', opacity: 0.9 }}
            />
          )}

          {transportRoute && (
            <Polyline
              positions={transportRoute.coordinates}
              pathOptions={{ color: '#0d9488', weight: 4, opacity: 0.95 }}
            />
          )}

          {hospitals.map((h) => (
            <Marker
              key={h.id}
              position={[h.lat, h.lng]}
              icon={createHospitalIcon(h, selectedIncident?.assigned_hospital_id === h.id)}
              eventHandlers={{
                click: () => onInspectEntity?.({ kind: 'HOSPITAL', data: h }),
              }}
            >
              <Popup>
                <div style={{ fontSize: 13 }}>
                  <strong>{h.name}</strong>
                  <div>{h.trauma_level.replace('_', ' ')} · {h.accepting_status}</div>
                  <div>ER Bays: {h.er_bays_avail}/{h.er_bays_total} · ICU: {h.icu_beds_avail}/{h.icu_beds_total}</div>
                  <div>O- Blood: {h.blood_o_neg} units</div>
                </div>
              </Popup>
            </Marker>
          ))}

          {emergencyUnits.map((u) => (
            <Marker
              key={u.id}
              position={[u.lat, u.lng]}
              icon={createSupportUnitIcon(u)}
              eventHandlers={{
                click: () => onInspectEntity?.({ kind: 'SUPPORT_UNIT', data: u }),
              }}
            >
              <Popup>
                <div style={{ fontSize: 13 }}>
                  <strong>{u.call_sign}</strong> ({u.unit_role.replace('_', ' ')})
                  <div>Status: {u.status}</div>
                  <div>{u.station_name}</div>
                </div>
              </Popup>
            </Marker>
          ))}

          {incidents
            .filter((i) => i.status !== 'CASE_CLOSURE')
            .map((inc) => {
              const col = inc.severity === 'CRITICAL' ? '#dc2626' : '#d97706';
              const isSel = selectedIncident?.id === inc.id;
              return (
                <CircleMarker
                  key={inc.id}
                  center={[inc.location_lat, inc.location_lng]}
                  radius={isSel ? 11 : 8}
                  pathOptions={{ color: '#ffffff', weight: 2, fillColor: col, fillOpacity: 0.95 }}
                  eventHandlers={{
                    click: () => {
                      if (!pickLocationMode) {
                        onSelectIncident?.(inc.id);
                        onInspectEntity?.({ kind: 'INCIDENT', data: inc });
                      }
                    },
                  }}
                >
                  <Popup>
                    <div style={{ fontSize: 13 }}>
                      <strong>{inc.code}</strong> ({inc.triage_score}/100)
                      <div>{inc.location_label}</div>
                      <div>Status: {inc.status.replaceAll('_', ' ')}</div>
                    </div>
                  </Popup>
                </CircleMarker>
              );
            })}

          {pickLocationMode && pickedLocation && (
            <CircleMarker
              center={[pickedLocation.lat, pickedLocation.lng]}
              radius={9}
              pathOptions={{ color: '#0f1e36', weight: 3, fillColor: '#dc2626', fillOpacity: 0.85 }}
            />
          )}

          {ambulances.map((amb) => (
            <Marker
              key={amb.id}
              position={[amb.lat, amb.lng]}
              icon={createAmbulanceIcon(amb)}
              eventHandlers={{
                click: () => onInspectEntity?.({ kind: 'AMBULANCE', data: amb }),
              }}
            >
              <Popup>
                <div style={{ fontSize: 13 }}>
                  <strong>{amb.call_sign}</strong> ({amb.unit_type})
                  <div>Status: {amb.status.replaceAll('_', ' ')}</div>
                  <div>Crew: {amb.emt_name}</div>
                  {amb.eta_minutes && <div>ETA: {amb.eta_minutes} min</div>}
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
    </div>
  );
}
