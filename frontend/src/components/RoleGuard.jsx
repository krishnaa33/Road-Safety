import React from 'react';
import { Lock, ShieldAlert } from 'lucide-react';
import { ROLE_META, useAuth } from '../context/AuthContext.jsx';

export default function RoleGuard({ requiredRole, onOpenAuth, children }) {
  const { authState, canAccessRole, switchToDemoMode } = useAuth();

  if (canAccessRole(requiredRole)) {
    return children;
  }

  return (
    <div className="panel" style={{ padding: 28, maxWidth: 640, margin: '24px auto', textAlign: 'center' }}>
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: 12,
          background: '#fef2f2',
          border: '1px solid #fecaca',
          display: 'grid',
          placeItems: 'center',
          margin: '0 auto 12px',
        }}
      >
        <Lock size={22} color="#dc2626" />
      </div>
      <h2 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 800, color: '#0f172a' }}>
        Role Authorization Required
      </h2>
      <p style={{ margin: '0 0 18px', fontSize: 15, color: '#475569' }}>
        You are currently signed in as <strong>{ROLE_META[authState.role]?.label}</strong>. Accessing this console requires{' '}
        <strong>{ROLE_META[requiredRole]?.label}</strong>
        {requiredRole !== 'CONTROL_ROOM' && (
          <>
            {' '}or <strong>Central Control Room 112</strong>
          </>
        )}{' '}
        clearance.
      </p>
      <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary" onClick={onOpenAuth}>
          <ShieldAlert size={16} /> Switch Operational Role
        </button>
        <button type="button" className="btn btn-ghost" onClick={switchToDemoMode}>
          Unlock Public Demo Mode
        </button>
      </div>
    </div>
  );
}
