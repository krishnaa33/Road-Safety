import React, { useState } from 'react';
import { KeyRound, Lock, ShieldCheck, Unlock, X } from 'lucide-react';
import { ROLE_META, useAuth } from '../context/AuthContext.jsx';
import { isSupabaseConfigured } from '../lib/supabaseClient.js';

export default function AuthModal({ open, onClose }) {
  const { authState, isDemoMode, signInOperationalRole, switchToDemoMode } = useAuth();
  const [role, setRole] = useState(authState.role === 'PUBLIC_DEMO' ? 'CONTROL_ROOM' : authState.role);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const supabaseEnabled = isSupabaseConfigured();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await signInOperationalRole({ role, name, email, password });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2400,
        background: 'rgba(15, 23, 42, 0.55)',
        display: 'grid',
        placeItems: 'center',
        padding: 16,
      }}
    >
      <div className="panel" style={{ width: '100%', maxWidth: 480, padding: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <KeyRound size={20} color="#0f1e36" />
            <h2 id="auth-modal-title" style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
              Operational Role Authentication
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ minHeight: 34, padding: '4px 8px' }}
            aria-label="Close authentication modal"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div
          className="card"
          style={{
            padding: 12,
            marginBottom: 14,
            background: isDemoMode ? '#f0fdfa' : '#eff6ff',
            borderColor: isDemoMode ? '#99f6e4' : '#bfdbfe',
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 6 }}>
            {isDemoMode ? <Unlock size={15} color="#0d9488" /> : <Lock size={15} color="#1e3a8a" />}
            Current Access: {ROLE_META[authState.role]?.label}
          </div>
          <div style={{ fontSize: 13, color: '#475569', marginTop: 4 }}>
            {isDemoMode
              ? 'Public Demo Mode is active — no login is required and all 4 role consoles are unlocked.'
              : `Signed in as ${authState.userName}. Route & action authorization is enforced for this role.`}
          </div>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 5 }}>
              Select Operational Role
            </label>
            <select className="select" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="CITIZEN">Citizen / Good Samaritan (/sos)</option>
              <option value="AMBULANCE">Ambulance / EMT Crew (/ambulance)</option>
              <option value="HOSPITAL">Hospital Emergency Dept (/hospital)</option>
              <option value="CONTROL_ROOM">Central Control Room 112 (Full Command)</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 5 }}>
              Operator Name
            </label>
            <input
              className="input"
              placeholder="e.g., Dr. Ananya Sharma / Officer Verma"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          {supabaseEnabled && (
            <>
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 5 }}>
                  Official Email
                </label>
                <input
                  className="input"
                  type="email"
                  required
                  placeholder="responder@setu112.gov.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 5 }}>
                  Password
                </label>
                <input
                  className="input"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </>
          )}

          {error && (
            <div style={{ padding: 10, borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: 13 }}>
              {error}
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button type="submit" disabled={submitting} className="btn btn-primary" style={{ flex: 1 }}>
              <ShieldCheck size={16} /> Enable Role Access
            </button>
            {!isDemoMode && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  switchToDemoMode();
                  onClose();
                }}
              >
                Return to Public Demo
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
