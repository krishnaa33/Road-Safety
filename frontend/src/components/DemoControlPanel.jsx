import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ambulance,
  BedDouble,
  Bike,
  Car,
  CheckCircle2,
  Cpu,
  Footprints,
  Info,
  MessageSquareCode,
  RotateCcw,
  Truck,
  WifiOff,
} from 'lucide-react';
import ConfirmDialog from './ConfirmDialog.jsx';

export default function DemoControlPanel({
  onTriggerScenario,
  onResetDemo,
  onToggleNetworkLoss,
  networkMode = 'ONLINE',
  compact = false,
}) {
  const [busyKey, setBusyKey] = useState(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const runAction = async (key, fn) => {
    if (busyKey) return;
    setBusyKey(key);
    try {
      await fn();
    } finally {
      setBusyKey(null);
    }
  };

  const controls = [
    {
      key: 'SIM_TWO_WHEELER',
      label: 'Simulate Two-Wheeler Crash',
      hint: 'Goripalayam Jn · 1 Victim',
      icon: Bike,
      tone: 'btn-primary',
      onClick: () => runAction('SIM_TWO_WHEELER', () => onTriggerScenario('SIM_TWO_WHEELER')),
    },
    {
      key: 'SIM_FOUR_WHEELER',
      label: 'Simulate Four-Wheeler Crash',
      hint: 'Mattuthavani Ring Rd · 2 Victims',
      icon: Car,
      tone: 'btn-primary',
      onClick: () => runAction('SIM_FOUR_WHEELER', () => onTriggerScenario('SIM_FOUR_WHEELER')),
    },
    {
      key: 'SIM_HEAVY_VEHICLE',
      label: 'Simulate Heavy-Vehicle Collision',
      hint: 'Kappalur NH-44 · 3 Trapped',
      icon: Truck,
      tone: 'btn-danger',
      onClick: () => runAction('SIM_HEAVY_VEHICLE', () => onTriggerScenario('SIM_HEAVY_VEHICLE')),
    },
    {
      key: 'SIM_PEDESTRIAN',
      label: 'Simulate Pedestrian Accident',
      hint: 'Periyar Crossing · Severe Bleed',
      icon: Footprints,
      tone: 'btn-danger',
      onClick: () => runAction('SIM_PEDESTRIAN', () => onTriggerScenario('SIM_PEDESTRIAN')),
    },
    {
      key: 'SIM_CT_FAILURE',
      label: 'Simulate Hospital CT Failure',
      hint: 'Disables CT & reroutes match',
      icon: Cpu,
      tone: 'btn-amber',
      onClick: () => runAction('SIM_CT_FAILURE', () => onTriggerScenario('SIM_CT_FAILURE')),
    },
    {
      key: 'SIM_ICU_EXHAUSTION',
      label: 'Simulate ICU Exhaustion',
      hint: 'Drops ICU to 0 & sets Surge Load',
      icon: BedDouble,
      tone: 'btn-amber',
      onClick: () => runAction('SIM_ICU_EXHAUSTION', () => onTriggerScenario('SIM_ICU_EXHAUSTION')),
    },
    {
      key: 'SIM_AMBULANCE_BREAKDOWN',
      label: 'Simulate Ambulance Breakdown',
      hint: 'Marks unit OFFLINE & reassigns',
      icon: Ambulance,
      tone: 'btn-amber',
      onClick: () => runAction('SIM_AMBULANCE_BREAKDOWN', () => onTriggerScenario('SIM_AMBULANCE_BREAKDOWN')),
    },
    {
      key: 'SIM_NETWORK_LOSS',
      label: networkMode === 'OFFLINE' ? 'Restore Network Link' : 'Simulate Network Loss',
      hint: networkMode === 'OFFLINE' ? 'Currently OFFLINE (IndexedDB queued)' : 'Activates Offline Queue & QR mode',
      icon: WifiOff,
      tone: networkMode === 'OFFLINE' ? 'btn-teal' : 'btn-violet',
      onClick: () => runAction('SIM_NETWORK_LOSS', () => onToggleNetworkLoss()),
    },
    {
      key: 'SIM_2G_SMS_ARRIVAL',
      label: 'Simulate 2G SMS Arrival',
      hint: 'Decodes <100B S112 burst packet',
      icon: MessageSquareCode,
      tone: 'btn-violet',
      onClick: () => runAction('SIM_2G_SMS_ARRIVAL', () => onTriggerScenario('SIM_2G_SMS_ARRIVAL')),
    },
    {
      key: 'SIM_HOSPITAL_ACCEPTANCE',
      label: 'Simulate Hospital Acceptance',
      hint: 'Locks Resus Bay & 2u O- Blood',
      icon: CheckCircle2,
      tone: 'btn-teal',
      onClick: () => runAction('SIM_HOSPITAL_ACCEPTANCE', () => onTriggerScenario('SIM_HOSPITAL_ACCEPTANCE')),
    },
    {
      key: 'RESET_DEMO',
      label: 'Reset Demo',
      hint: 'Restores Madurai baseline',
      icon: RotateCcw,
      tone: 'btn-ghost',
      onClick: () => setConfirmReset(true),
    },
  ];

  return (
    <section
      aria-label="Live Demo Simulation Control Panel"
      className="panel"
      style={{
        padding: compact ? 14 : 18,
        borderColor: '#cbd5e1',
        background: '#ffffff',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 12,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Activity size={18} color="#0f1e36" />
            <h2 style={{ margin: 0, fontSize: compact ? 16 : 18, fontWeight: 800, color: '#0f1e36' }}>
              Live Ecosystem Demo Control Panel (11 Real State Simulations)
            </h2>
          </div>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#475569' }}>
            Every button below executes real backend or offline-mesh state mutations synchronized across Citizen, Ambulance, Hospital, and Control Room interfaces.
          </p>
        </div>
        <span
          className="badge"
          style={{
            background: '#fef3c7',
            color: '#92400e',
            border: '1px solid #fcd34d',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: 12,
          }}
        >
          <Info size={13} /> Fictional Madurai Demonstration Data Only
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(225px, 1fr))',
          gap: 8,
        }}
      >
        {controls.map((c) => {
          const Icon = c.icon;
          const isLoading = busyKey === c.key;
          return (
            <button
              key={c.key}
              type="button"
              disabled={Boolean(busyKey)}
              onClick={c.onClick}
              className={`btn ${c.tone}`}
              style={{
                justifyContent: 'flex-start',
                textAlign: 'left',
                padding: '9px 12px',
                minHeight: 54,
                gap: 10,
              }}
            >
              <Icon size={17} style={{ flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.2 }}>
                  {isLoading ? 'Running...' : c.label}
                </div>
                <div style={{ fontSize: 11, opacity: 0.85, fontWeight: 500, marginTop: 2 }}>
                  {c.hint}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <ConfirmDialog
        open={confirmReset}
        title="Reset Madurai Demo Baseline?"
        message="This restores all 6 fictional Madurai hospitals, 5 ambulances, 3 active incidents, and 2 historical baseline records, and clears local offline queues."
        confirmLabel="Reset Demo"
        tone="warning"
        onConfirm={() => {
          setConfirmReset(false);
          runAction('RESET_DEMO', () => onResetDemo());
        }}
        onCancel={() => setConfirmReset(false)}
      />
    </section>
  );
}
