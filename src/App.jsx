import React, { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  Ambulance,
  BarChart3,
  Building2,
  Home,
  KeyRound,
  Menu,
  PlayCircle,
  Radio,
  RotateCcw,
  Signal,
  SignalLow,
  SlidersHorizontal,
  WifiOff,
  X,
} from 'lucide-react';
import LifecyclePipeline from './components/LifecyclePipeline.jsx';
import DemoControlPanel from './components/DemoControlPanel.jsx';
import LandingPage from './components/LandingPage.jsx';
import CitizenPortal from './components/CitizenPortal.jsx';
import AmbulancePortal from './components/AmbulancePortal.jsx';
import HospitalPortal from './components/HospitalPortal.jsx';
import ControlRoomPortal from './components/ControlRoomPortal.jsx';
import IncidentDetailPage from './components/IncidentDetailPage.jsx';
import GuidedDemoPage from './components/GuidedDemoPage.jsx';
import AnalyticsPortal from './components/AnalyticsPortal.jsx';
import AuthModal from './components/AuthModal.jsx';
import ConfirmDialog from './components/ConfirmDialog.jsx';
import RoleGuard from './components/RoleGuard.jsx';
import { useAuth } from './context/AuthContext.jsx';
import { ecosystemClient } from './services/ecosystemClient.js';
import {
  clearOutboxes,
  clearVitalsOutboxForIncident,
  getIncidentOutbox,
  getPendingUpdates,
  getVitalsOutbox,
  loadUiPreferences,
  queueOfflineIncident,
  queueOfflineUpdate,
  queueOfflineVitals,
  removeIncidentFromOutbox,
  removePendingUpdate,
  saveUiPreferences,
} from './utils/offlineQueue.js';

const NAV_ITEMS = [
  { path: '/', label: 'Overview & Roles', icon: Home, end: true },
  { path: '/sos', label: 'Citizen SOS', icon: AlertOctagon },
  { path: '/ambulance', label: 'Ambulance / EMT', icon: Ambulance },
  { path: '/hospital', label: 'Hospital ER', icon: Building2 },
  { path: '/control', label: 'Control Room 112', icon: Radio },
  { path: '/demo', label: 'Guided Demo', icon: PlayCircle },
  { path: '/analytics', label: 'Analytics', icon: BarChart3 },
];

const MOBILE_BAR_ITEMS = [
  { path: '/sos', label: 'SOS', icon: AlertOctagon },
  { path: '/ambulance', label: 'EMT', icon: Ambulance },
  { path: '/hospital', label: 'Hospital', icon: Building2 },
  { path: '/control', label: 'Control', icon: Radio },
  { path: '/demo', label: 'Demo', icon: PlayCircle },
];

export default function App() {
  const { authState, isDemoMode } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [snapshot, setSnapshot] = useState(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [initialError, setInitialError] = useState(null);
  const [selectedIncidentId, setSelectedIncidentId] = useState(null);
  const [networkMode, setNetworkMode] = useState(() => loadUiPreferences().networkMode || 'ONLINE');
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [outboxIncidents, setOutboxIncidents] = useState([]);
  const [vitalsOutbox, setVitalsOutbox] = useState([]);
  const [pendingUpdates, setPendingUpdates] = useState([]);
  const [toast, setToast] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [demoControlsOpen, setDemoControlsOpen] = useState(false);

  const selectedIncidentIdRef = useRef(selectedIncidentId);
  selectedIncidentIdRef.current = selectedIncidentId;
  const backendMode = ecosystemClient.getBackendMode();

  const showToast = useCallback((text, tone = 'info') => {
    setToast({ text, tone, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const applySnapshot = useCallback((nextSnap) => {
    if (!nextSnap) return;
    setSnapshot(nextSnap);
    setLoadingInitial(false);
    const list = nextSnap.incidents || [];
    if (list.length === 0) {
      setSelectedIncidentId(null);
      return;
    }
    const curr = selectedIncidentIdRef.current;
    if (!curr || !list.some((i) => i.id === curr)) {
      const firstActive = list.find((i) => i.status !== 'CASE_CLOSURE') || list[0];
      setSelectedIncidentId(firstActive.id);
    }
  }, []);

  useEffect(() => {
    getIncidentOutbox().then(setOutboxIncidents).catch(() => {});
    getVitalsOutbox().then(setVitalsOutbox).catch(() => {});
    getPendingUpdates().then(setPendingUpdates).catch(() => {});
  }, []);

  const retryInitialConnection = useCallback(() => {
    setLoadingInitial(true);
    setInitialError(null);
    return ecosystemClient
      .fetchSnapshot()
      .then((snap) => {
        setInitialError(null);
        applySnapshot(snap);
      })
      .catch((err) => {
        setLoadingInitial(false);
        setInitialError(err.message);
        showToast(`Orchestrator unreachable: ${err.message}`, 'error');
      });
  }, [applySnapshot, showToast]);

  useEffect(() => {
    retryInitialConnection();

    const unsub = ecosystemClient.subscribeRealtime(applySnapshot, setRealtimeConnected);
    return () => unsub();
  }, [applySnapshot, retryInitialConnection]);

  const flushOfflineOutboxes = useCallback(async () => {
    const incQueue = await getIncidentOutbox();
    for (const pkt of incQueue) {
      try {
        const res = await ecosystemClient.relaySms({
          raw_packet: pkt.sms_packet,
          location_label: pkt.location_label,
          reported_by: pkt.reported_by,
          reporter_phone: pkt.reporter_phone,
          client_packet_id: pkt.client_packet_id,
          offline_queued_at: pkt.offline_queued_at,
        });
        const remaining = await removeIncidentFromOutbox(pkt.client_packet_id);
        setOutboxIncidents(remaining);
        applySnapshot(res.snapshot);
        if (res.incident?.id) setSelectedIncidentId(res.incident.id);
        showToast(`Auto-synced IndexedDB offline SOS → ${res.incident?.code}`, 'success');
      } catch {
        // retain in outbox
      }
    }

    const vQueue = await getVitalsOutbox();
    if (vQueue.length > 0) {
      const grouped = {};
      for (const item of vQueue) {
        if (!grouped[item.incidentId]) grouped[item.incidentId] = [];
        grouped[item.incidentId].push(item.payload);
      }
      for (const [incId, batch] of Object.entries(grouped)) {
        try {
          const res = await ecosystemClient.recordVitals(incId, { batch });
          const remainingV = await clearVitalsOutboxForIncident(incId);
          setVitalsOutbox(remainingV);
          applySnapshot(res.snapshot);
          showToast(`Synced ${batch.length} cached tunnel vitals packet(s)`, 'success');
        } catch {
          // retain
        }
      }
    }

    const updQueue = await getPendingUpdates();
    for (const item of updQueue) {
      try {
        let res = null;
        if (item.type === 'EMT_TRIAGE') {
          res = await ecosystemClient.saveEmtTriage(item.incidentId, item.payload);
        } else if (item.type === 'MIST_TRANSMIT') {
          res = await ecosystemClient.transmitMist(item.incidentId, item.payload);
        } else if (item.type === 'AMBULANCE_STATUS') {
          res = await ecosystemClient.updateAmbulanceStatus(item.incidentId, item.payload.status, item.payload.actorName);
        }
        if (res?.snapshot) applySnapshot(res.snapshot);
        setPendingUpdates(await removePendingUpdate(item.id));
        showToast(`Synced queued ${item.type.replace('_', ' ')} update`, 'success');
      } catch {
        // keep queued
      }
    }
  }, [applySnapshot, showToast]);

  const handleNetworkChange = (mode) => {
    setNetworkMode(mode);
    saveUiPreferences({ networkMode: mode });
    if (mode !== 'OFFLINE') {
      flushOfflineOutboxes();
    } else {
      showToast('Zero-Network Zone simulated: SOS & Vitals queuing to IndexedDB.', 'warn');
    }
  };

  const handleSubmitReport = async (payload) => {
    if (networkMode === 'OFFLINE') {
      const packet = await queueOfflineIncident(payload);
      setOutboxIncidents(await getIncidentOutbox());
      return { queuedOffline: true, packet };
    }
    const res = await ecosystemClient.createIncident(payload);
    applySnapshot(res.snapshot);
    setSelectedIncidentId(res.incident.id);
    showToast(`SOS ${res.incident.code} reported & auto-triaged!`, 'success');
    return { queuedOffline: false, incident: res.incident };
  };

  const handleRelaySmsPacket = async (pkt) => {
    const res = await ecosystemClient.relaySms({
      raw_packet: pkt.sms_packet,
      location_label: pkt.location_label,
      reported_by: pkt.reported_by,
      reporter_phone: pkt.reporter_phone,
      client_packet_id: pkt.client_packet_id,
      offline_queued_at: pkt.offline_queued_at,
    });
    if (pkt.client_packet_id) {
      setOutboxIncidents(await removeIncidentFromOutbox(pkt.client_packet_id));
    }
    applySnapshot(res.snapshot);
    setSelectedIncidentId(res.incident.id);
    showToast(
      res.deduplicated
        ? `Duplicate SMS packet detected → ${res.incident.code}`
        : `SMS/Mesh Gateway relayed → ${res.incident.code}`,
      res.deduplicated ? 'warn' : 'success'
    );
    return res;
  };

  const handleDispatchAmbulance = async (incidentId, ambulanceId, overrideReason = null, supportAmbulanceId = null) => {
    const res = await ecosystemClient.dispatchAmbulance(incidentId, ambulanceId, overrideReason, supportAmbulanceId);
    applySnapshot(res.snapshot);
  };

  const handleNotifyEmergencyUnit = async (incidentId, unitId, actorName) => {
    const res = await ecosystemClient.notifyEmergencyUnit(incidentId, unitId, actorName);
    applySnapshot(res.snapshot);
  };

  const handleAckOrEscalate = async (incidentId, mode, actorName, reason) => {
    const res = await ecosystemClient.ackOrEscalateIncident(incidentId, mode, actorName, reason);
    applySnapshot(res.snapshot);
  };

  const handleUpdateAmbulanceStatus = async (incidentId, status, actorName) => {
    if (networkMode === 'OFFLINE') {
      setPendingUpdates(await queueOfflineUpdate('AMBULANCE_STATUS', incidentId, { status, actorName }));
      return;
    }
    const res = await ecosystemClient.updateAmbulanceStatus(incidentId, status, actorName);
    applySnapshot(res.snapshot);
  };

  const handleRespondToDispatch = async (incidentId, decision, reason, actorName) => {
    const res = await ecosystemClient.respondToDispatch(incidentId, decision, reason, actorName);
    applySnapshot(res.snapshot);
  };

  const handleSaveEmtTriage = async (incidentId, triagePayload) => {
    if (networkMode === 'OFFLINE') {
      setPendingUpdates(await queueOfflineUpdate('EMT_TRIAGE', incidentId, triagePayload));
      return;
    }
    const res = await ecosystemClient.saveEmtTriage(incidentId, triagePayload);
    applySnapshot(res.snapshot);
  };

  const handleTransmitMist = async (incidentId, mistPayload) => {
    if (networkMode === 'OFFLINE') {
      setPendingUpdates(await queueOfflineUpdate('MIST_TRANSMIT', incidentId, mistPayload));
      return;
    }
    const res = await ecosystemClient.transmitMist(incidentId, mistPayload);
    applySnapshot(res.snapshot);
  };

  const handleUpdateAmbulanceUnit = async (ambulanceId, patch) => {
    const res = await ecosystemClient.updateAmbulanceUnit(ambulanceId, patch);
    applySnapshot(res.snapshot);
  };

  const handleEscalateNoHospital = async (incidentId, reason, actorName) => {
    const res = await ecosystemClient.escalateNoHospital(incidentId, reason, actorName);
    applySnapshot(res.snapshot);
  };

  const handleRecordVitals = async (incidentId, payload) => {
    if (networkMode === 'OFFLINE') {
      const updated = await queueOfflineVitals(incidentId, payload);
      setVitalsOutbox(updated);
      return { queuedOffline: true };
    }
    const res = await ecosystemClient.recordVitals(incidentId, payload);
    applySnapshot(res.snapshot);
    return res;
  };

  const handleSyncOfflineVitals = async (incidentId) => {
    const items = (await getVitalsOutbox()).filter((i) => i.incidentId === incidentId);
    if (!items.length) return;
    const res = await ecosystemClient.recordVitals(incidentId, { batch: items.map((i) => i.payload) });
    setVitalsOutbox(await clearVitalsOutboxForIncident(incidentId));
    applySnapshot(res.snapshot);
    showToast(`Flushed ${items.length} tunnel vitals packet(s)`, 'success');
  };

  const handleMatchHospital = async (incidentId, hospitalId, actorRole, actorName) => {
    const res = await ecosystemClient.matchHospital(incidentId, hospitalId, actorRole, actorName);
    applySnapshot(res.snapshot);
  };

  const handleAckPreAlert = async (incidentId, assignedBay, bloodUnits) => {
    const res = await ecosystemClient.ackPreAlert(incidentId, assignedBay, bloodUnits);
    applySnapshot(res.snapshot);
  };

  const handleConfirmArrival = async (incidentId) => {
    const res = await ecosystemClient.confirmArrival(incidentId);
    applySnapshot(res.snapshot);
  };

  const handleAdmitPatient = async (incidentId) => {
    const res = await ecosystemClient.admitPatient(incidentId);
    applySnapshot(res.snapshot);
    showToast(`Zero-Delay Admission Complete · ER MRN: ${res.er_mrn}`, 'success');
  };

  const handleCloseCase = async (incidentId, outcome) => {
    const res = await ecosystemClient.closeCase(incidentId, outcome);
    applySnapshot(res.snapshot);
    showToast('Case closed & ambulance released to fleet.', 'success');
  };

  const handleUpdateCapacity = async (hospitalId, patch) => {
    const res = await ecosystemClient.updateHospitalCapacity(hospitalId, patch);
    applySnapshot(res.snapshot);
    return res;
  };

  const handleConfirmHeartbeat = async (hospitalId, payload) => {
    const res = await ecosystemClient.confirmHospitalHeartbeat(hospitalId, payload);
    applySnapshot(res.snapshot);
  };

  const handleRequestInfo = async (incidentId, question, actorName) => {
    const res = await ecosystemClient.requestIncidentInfo(incidentId, question, actorName);
    applySnapshot(res.snapshot);
  };

  const handleConfirmBloodGroup = async (incidentId, bloodGroup, actorName) => {
    const res = await ecosystemClient.confirmBloodGroup(incidentId, bloodGroup, actorName);
    applySnapshot(res.snapshot);
  };

  const handleImportPassport = async (incidentId, passport, actorName) => {
    const res = await ecosystemClient.importTraumaPassport(incidentId, passport, actorName);
    applySnapshot(res.snapshot);
    return res;
  };

  const handleCreateTransfer = async (incidentId, payload) => {
    const res = await ecosystemClient.createTransfer(incidentId, payload);
    applySnapshot(res.snapshot);
    return res;
  };

  const handlePrepareScheme = async (incidentId, payload) => {
    const res = await ecosystemClient.prepareScheme(incidentId, payload);
    applySnapshot(res.snapshot);
    return res;
  };

  const handleAddVictim = async (incidentId, payload) => {
    const res = await ecosystemClient.addVictim(incidentId, payload);
    applySnapshot(res.snapshot);
    return res;
  };

  const handleUpdateVictim = async (incidentId, victimId, patch) => {
    const res = await ecosystemClient.updateVictim(incidentId, victimId, patch);
    applySnapshot(res.snapshot);
    return res;
  };

  const handleEscalateResource = async (incidentId, category, actorName, notes) => {
    const res = await ecosystemClient.escalateResource(incidentId, category, actorName, notes);
    applySnapshot(res.snapshot);
    return res;
  };

  const handleTriggerScenario = async (type) => {
    const res = await ecosystemClient.triggerScenario(type);
    applySnapshot(res.snapshot);
    if (res.incident?.id) setSelectedIncidentId(res.incident.id);
    const isFault = [
      'DIVERSION_REROUTE',
      'SIM_CT_FAILURE',
      'SIM_ICU_EXHAUSTION',
      'SIM_AMBULANCE_BREAKDOWN',
    ].includes(type);
    if (res.summary) {
      showToast(res.summary, isFault ? 'warn' : 'success');
    } else if (type === 'DIVERSION_REROUTE') {
      showToast('Simulated MDU-GRH Diversion → Auto-Rerouted incoming ambulance in real time!', 'warn');
    } else {
      showToast(`Scenario launched: ${res.incident?.code || type}`, 'success');
    }
  };

  const handleResetDemo = async () => {
    await clearOutboxes();
    setOutboxIncidents([]);
    setVitalsOutbox([]);
    setPendingUpdates([]);
    setNetworkMode('ONLINE');
    saveUiPreferences({ networkMode: 'ONLINE' });
    const res = await ecosystemClient.resetDemo();
    applySnapshot(res.snapshot);
    const first = res.snapshot?.incidents?.[0];
    setSelectedIncidentId(first?.id || null);
    showToast('Ecosystem reset to clean SETU 112 baseline.', 'info');
  };

  const selectedIncident =
    snapshot?.incidents?.find((i) => i.id === selectedIncidentId) || snapshot?.incidents?.[0] || null;

  const isOverviewOrDetail = location.pathname === '/' || location.pathname.startsWith('/incident/');

  return (
    <div className="min-h-screen flex bg-[#f3f5f8] text-[#0f172a] overflow-x-clip">
      {/* Desktop Deep Navy Side Navigation */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-[#0f1e36] text-white border-r border-slate-800 sticky top-0 h-screen">
        <div className="p-5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#dc2626] flex items-center justify-center shrink-0">
              <Activity size={20} color="#ffffff" />
            </div>
            <div>
              <div className="text-lg font-extrabold tracking-tight leading-none">SETU 112</div>
              <div className="text-[11px] text-slate-300 mt-1 leading-tight">
                From Crash to Critical Care. Without Delay.
              </div>
            </div>
          </div>
        </div>

        <nav aria-label="Primary Navigation" className="flex-1 p-3 flex flex-col gap-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-3 rounded-lg text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-[#1b3358] text-white border border-teal-400/40'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`
                }
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 flex flex-col gap-2.5 text-xs">
          <div className="flex items-center justify-between text-slate-300">
            <span>Mesh Status</span>
            <span className={`font-bold ${realtimeConnected ? 'text-teal-300' : 'text-red-300'}`}>
              {realtimeConnected ? 'LIVE SYNC' : 'OFFLINE'}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-300">
            <span>Backend</span>
            <span className="font-mono text-[11px] text-slate-200">
              {backendMode === 'SUPABASE_CLOUD' ? 'Supabase' : 'Demo SQLite'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold cursor-pointer"
          >
            <KeyRound size={14} />
            {isDemoMode ? 'Public Demo (Auth Optional)' : `Role: ${authState.role}`}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-8">
        {/* Top Command Header */}
        <header className="bg-white border-b border-slate-200 px-3 sm:px-4 lg:px-6 py-3 sticky top-0 z-[1050] w-full max-w-full">
          <div className="max-w-[1360px] mx-auto flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 min-w-0">
            {/* Mobile Brand + Hamburger */}
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap min-w-0 max-w-full">
              <button
                type="button"
                className="lg:hidden btn btn-ghost"
                style={{ minHeight: 40, padding: '6px 10px', flexShrink: 0 }}
                aria-label="Toggle navigation menu"
                onClick={() => setMobileMenuOpen((v) => !v)}
              >
                {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
              </button>
              <div className="lg:hidden flex items-center gap-2 shrink-0">
                <span className="font-extrabold text-base text-[#0f1e36]">SETU 112</span>
              </div>

              {/* Active Incident Selector */}
              {snapshot?.incidents?.length > 0 && (
                <div className="flex items-center gap-2 min-w-0 max-w-full">
                  <label htmlFor="active-incident-select" className="hidden sm:inline text-xs font-bold text-slate-600 shrink-0">
                    INCIDENT:
                  </label>
                  <select
                    id="active-incident-select"
                    className="select w-[170px] sm:w-auto max-w-full"
                    style={{ minHeight: 38, padding: '5px 10px', fontSize: 13 }}
                    value={selectedIncident?.id || ''}
                    onChange={(e) => setSelectedIncidentId(e.target.value)}
                  >
                    {snapshot.incidents.map((inc) => (
                      <option key={inc.id} value={inc.id}>
                        {inc.code} — {inc.status.replaceAll('_', ' ')}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Demo Role Switcher + Network Simulator + Reset */}
            <div className="flex items-center gap-2 flex-wrap min-w-0 max-w-full">
              <label htmlFor="demo-role-switcher" className="hidden md:inline text-xs font-bold text-slate-600">
                SWITCH VIEW:
              </label>
              <select
                id="demo-role-switcher"
                aria-label="Demo Role Switcher"
                className="select w-[160px] sm:w-auto max-w-full"
                style={{ minHeight: 38, padding: '5px 10px', fontSize: 13 }}
                value={location.pathname}
                onChange={(e) => navigate(e.target.value)}
              >
                <option value="/">Overview &amp; Roles (/)</option>
                <option value="/sos">Citizen SOS (/sos)</option>
                <option value="/ambulance">Ambulance / EMT (/ambulance)</option>
                <option value="/hospital">Hospital ER (/hospital)</option>
                <option value="/control">Control Room 112 (/control)</option>
                <option value="/demo">Guided Demo (/demo)</option>
                <option value="/analytics">Analytics (/analytics)</option>
              </select>

              <div
                style={{
                  display: 'inline-flex',
                  background: '#f1f5f9',
                  border: '1px solid #cbd5e1',
                  borderRadius: 8,
                  padding: 2,
                  gap: 2,
                }}
              >
                {[
                  { id: 'ONLINE', label: '4G/5G', icon: Signal, col: '#0d9488' },
                  { id: 'LOW_NET', label: '2G', icon: SignalLow, col: '#d97706' },
                  { id: 'OFFLINE', label: 'Offline', icon: WifiOff, col: '#dc2626' },
                ].map((m) => {
                  const Icon = m.icon;
                  const active = networkMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleNetworkChange(m.id)}
                      className="btn"
                      style={{
                        minHeight: 32,
                        padding: '4px 9px',
                        fontSize: 12,
                        background: active ? m.col : 'transparent',
                        color: active ? '#ffffff' : '#475569',
                      }}
                    >
                      <Icon size={13} /> {m.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                className={`btn ${demoControlsOpen ? 'btn-primary' : 'btn-amber'}`}
                style={{ minHeight: 38, padding: '5px 11px', fontSize: 13 }}
                onClick={() => setDemoControlsOpen((v) => !v)}
              >
                <SlidersHorizontal size={14} /> Demo Controls
              </button>

              <button
                type="button"
                className="btn btn-ghost"
                style={{ minHeight: 38, padding: '5px 10px', fontSize: 13 }}
                onClick={() => setAuthModalOpen(true)}
              >
                <KeyRound size={14} /> {isDemoMode ? 'Demo' : authState.role}
              </button>

              <button
                type="button"
                className="btn btn-ghost"
                style={{ minHeight: 38, padding: '5px 10px', fontSize: 13 }}
                onClick={() => setConfirmResetOpen(true)}
              >
                <RotateCcw size={14} /> Reset
              </button>
            </div>
          </div>

          {/* Mobile Slide-down Menu */}
          {mobileMenuOpen && (
            <div className="lg:hidden mt-3 pt-3 border-t border-slate-200 grid grid-cols-2 gap-2">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.end}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-semibold border ${
                        isActive
                          ? 'bg-[#0f1e36] text-white border-[#0f1e36]'
                          : 'bg-slate-50 text-slate-800 border-slate-200'
                      }`
                    }
                  >
                    <Icon size={16} />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          )}
        </header>

        {/* Main Content Area */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 lg:px-6 py-5 flex flex-col gap-4">
          {toast && (
            <div
              role="status"
              style={{
                padding: '11px 14px',
                borderRadius: 10,
                fontSize: 14,
                fontWeight: 600,
                background:
                  toast.tone === 'error' ? '#fef2f2' : toast.tone === 'warn' ? '#fffbeb' : '#f0fdfa',
                border: `1px solid ${
                  toast.tone === 'error' ? '#fecaca' : toast.tone === 'warn' ? '#fde68a' : '#99f6e4'
                }`,
                color:
                  toast.tone === 'error' ? '#b91c1c' : toast.tone === 'warn' ? '#92400e' : '#0f766e',
              }}
            >
              {toast.text}
            </div>
          )}

          {loadingInitial && !snapshot ? (
            <div className="panel" style={{ padding: 32, textAlign: 'center', color: '#475569' }}>
              Connecting to SETU 112 Orchestration Engine...
            </div>
          ) : !snapshot ? (
            <div className="panel" role="alert" style={{ padding: 28, textAlign: 'center', borderColor: '#fecaca', background: '#fef2f2' }}>
              <h2 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 800, color: '#b91c1c' }}>
                Orchestration Server Unreachable
              </h2>
              <p style={{ margin: '0 0 14px', fontSize: 14, color: '#7f1d1d' }}>
                {initialError || 'Unable to reach SETU 112 backend.'} Switch to Offline Mode on `/sos` or `/ambulance` to queue updates, or retry now.
              </p>
              <button type="button" className="btn btn-primary" onClick={retryInitialConnection}>
                Retry Connection
              </button>
            </div>
          ) : (
            <>
              {demoControlsOpen && (
                <DemoControlPanel
                  compact
                  onTriggerScenario={handleTriggerScenario}
                  onResetDemo={handleResetDemo}
                  onToggleNetworkLoss={() => handleNetworkChange(networkMode === 'OFFLINE' ? 'ONLINE' : 'OFFLINE')}
                  networkMode={networkMode}
                />
              )}

              {!isOverviewOrDetail && <LifecyclePipeline incident={selectedIncident} />}

              <Routes>
                <Route path="/" element={<LandingPage snapshot={snapshot} onSelectIncident={setSelectedIncidentId} />} />
                <Route
                  path="/sos"
                  element={
                    <RoleGuard requiredRole="CITIZEN" onOpenAuth={() => setAuthModalOpen(true)}>
                      <CitizenPortal
                        snapshot={snapshot}
                        selectedIncident={selectedIncident}
                        onSelectIncident={setSelectedIncidentId}
                        networkMode={networkMode}
                        outboxIncidents={outboxIncidents}
                        onSubmitReport={handleSubmitReport}
                        onRelaySmsPacket={handleRelaySmsPacket}
                      />
                    </RoleGuard>
                  }
                />
                <Route
                  path="/ambulance"
                  element={
                    <RoleGuard requiredRole="AMBULANCE" onOpenAuth={() => setAuthModalOpen(true)}>
                      <AmbulancePortal
                        snapshot={snapshot}
                        selectedIncident={selectedIncident}
                        onSelectIncident={setSelectedIncidentId}
                        networkMode={networkMode}
                        vitalsOutbox={vitalsOutbox}
                        pendingUpdates={pendingUpdates}
                        onUpdateAmbulanceStatus={handleUpdateAmbulanceStatus}
                        onRespondToDispatch={handleRespondToDispatch}
                        onSaveEmtTriage={handleSaveEmtTriage}
                        onTransmitMist={handleTransmitMist}
                        onUpdateAmbulanceUnit={handleUpdateAmbulanceUnit}
                        onEscalateNoHospital={handleEscalateNoHospital}
                        onRecordVitals={handleRecordVitals}
                        onMatchHospital={handleMatchHospital}
                        onSyncOfflineAll={flushOfflineOutboxes}
                      />
                    </RoleGuard>
                  }
                />
                <Route
                  path="/hospital"
                  element={
                    <RoleGuard requiredRole="HOSPITAL" onOpenAuth={() => setAuthModalOpen(true)}>
                      <HospitalPortal
                        snapshot={snapshot}
                        selectedIncident={selectedIncident}
                        onSelectIncident={setSelectedIncidentId}
                        onUpdateCapacity={handleUpdateCapacity}
                        onConfirmHeartbeat={handleConfirmHeartbeat}
                        onAckPreAlert={handleAckPreAlert}
                        onRequestInfo={handleRequestInfo}
                        onConfirmBloodGroup={handleConfirmBloodGroup}
                        onImportPassport={handleImportPassport}
                        onConfirmArrival={handleConfirmArrival}
                        onAdmitPatient={handleAdmitPatient}
                        onCloseCase={handleCloseCase}
                        onCreateTransfer={handleCreateTransfer}
                        onPrepareScheme={handlePrepareScheme}
                      />
                    </RoleGuard>
                  }
                />
                <Route
                  path="/control"
                  element={
                    <RoleGuard requiredRole="CONTROL_ROOM" onOpenAuth={() => setAuthModalOpen(true)}>
                      <ControlRoomPortal
                        snapshot={snapshot}
                        selectedIncident={selectedIncident}
                        onSelectIncident={setSelectedIncidentId}
                        onDispatchAmbulance={handleDispatchAmbulance}
                        onMatchHospital={handleMatchHospital}
                        onNotifyEmergencyUnit={handleNotifyEmergencyUnit}
                        onAckOrEscalate={handleAckOrEscalate}
                        onRelaySmsPacket={handleRelaySmsPacket}
                        onAddVictim={handleAddVictim}
                        onUpdateVictim={handleUpdateVictim}
                        onEscalateResource={handleEscalateResource}
                        networkMode={networkMode}
                      />
                    </RoleGuard>
                  }
                />
                <Route
                  path="/incident/:id"
                  element={
                    <IncidentDetailPage
                      snapshot={snapshot}
                      onSelectIncident={setSelectedIncidentId}
                      onAddVictim={handleAddVictim}
                      onUpdateVictim={handleUpdateVictim}
                      networkMode={networkMode}
                    />
                  }
                />
                <Route
                  path="/demo"
                  element={
                    <GuidedDemoPage
                      snapshot={snapshot}
                      selectedIncident={selectedIncident}
                      onSelectIncident={setSelectedIncidentId}
                      onSubmitReport={handleSubmitReport}
                      onDispatchAmbulance={handleDispatchAmbulance}
                      onUpdateAmbulanceStatus={handleUpdateAmbulanceStatus}
                      onRespondToDispatch={handleRespondToDispatch}
                      onSaveEmtTriage={handleSaveEmtTriage}
                      onTransmitMist={handleTransmitMist}
                      onImportPassport={handleImportPassport}
                      onRecordVitals={handleRecordVitals}
                      onMatchHospital={handleMatchHospital}
                      onAckPreAlert={handleAckPreAlert}
                      onConfirmArrival={handleConfirmArrival}
                      onAdmitPatient={handleAdmitPatient}
                      onCloseCase={handleCloseCase}
                      onUpdateCapacity={handleUpdateCapacity}
                      onTriggerScenario={handleTriggerScenario}
                      onResetDemo={handleResetDemo}
                      onSetNetworkMode={handleNetworkChange}
                      onToggleNetworkLoss={() => handleNetworkChange(networkMode === 'OFFLINE' ? 'ONLINE' : 'OFFLINE')}
                      networkMode={networkMode}
                    />
                  }
                />
                <Route
                  path="/analytics"
                  element={<AnalyticsPortal snapshot={snapshot} selectedIncident={selectedIncident} />}
                />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </>
          )}
        </main>
      </div>

      {/* Mobile Compact Bottom Navigation */}
      <nav
        aria-label="Mobile Quick Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 grid grid-cols-5"
      >
        {MOBILE_BAR_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-2 min-h-[54px] text-[11px] font-bold ${
                  isActive ? 'text-[#0f1e36] bg-slate-100' : 'text-slate-600'
                }`
              }
            >
              <Icon size={18} />
              <span className="mt-0.5">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <AuthModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} />

      <ConfirmDialog
        open={confirmResetOpen}
        title="Reset SETU 112 Demo State?"
        message="This will clear active simulated incidents, offline queues, and restore all ambulances and hospitals to baseline."
        confirmLabel="Reset Ecosystem"
        tone="warning"
        onConfirm={() => {
          setConfirmResetOpen(false);
          handleResetDemo();
        }}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
}
