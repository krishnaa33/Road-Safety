import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  onConfirm,
  onCancel,
}) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2500,
        background: 'rgba(15, 23, 42, 0.55)',
        display: 'grid',
        placeItems: 'center',
        padding: 16,
      }}
    >
      <div className="panel" style={{ width: '100%', maxWidth: 440, padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                background: tone === 'danger' ? '#fef2f2' : '#fffbeb',
                border: `1px solid ${tone === 'danger' ? '#fecaca' : '#fde68a'}`,
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              <AlertTriangle size={18} color={tone === 'danger' ? '#dc2626' : '#d97706'} />
            </div>
            <h2 id="confirm-dialog-title" style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#0f172a' }}>
              {title}
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ minHeight: 34, padding: '4px 8px' }}
            aria-label="Close confirmation"
            onClick={onCancel}
          >
            <X size={16} />
          </button>
        </div>

        <p style={{ margin: '12px 0 18px', fontSize: 15, color: '#475569', lineHeight: 1.5 }}>{message}</p>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-amber'}`}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
