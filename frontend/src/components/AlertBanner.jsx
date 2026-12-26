import React from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { extractErrorMessage } from '../services/api';

export function AlertBanner({ type = 'info', title, message }) {
  const styles = {
    error: {
      box: 'bg-rose-50 border-rose-300 text-rose-900',
      icon: AlertTriangle,
      label: 'Error',
    },
    warning: {
      box: 'bg-amber-50 border-amber-300 text-amber-900',
      icon: AlertTriangle,
      label: 'Notice',
    },
    success: {
      box: 'bg-emerald-50 border-emerald-300 text-emerald-900',
      icon: CheckCircle2,
      label: 'Success',
    },
    info: {
      box: 'bg-sky-50 border-sky-300 text-sky-900',
      icon: Info,
      label: 'Info',
    },
  };

  const current = styles[type] || styles.info;
  const Icon = current.icon;

  const displayMessage =
    typeof message === 'string' ? message : extractErrorMessage(message, '');

  return (
    <div
      role={type === 'error' ? 'alert' : 'status'}
      aria-live="polite"
      className={`vm-card flex items-start gap-3 p-4 rounded-xl border ${current.box}`}
    >
      <Icon className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="text-sm min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
        <p className="font-semibold">{title || current.label}</p>
        {displayMessage && <p className="mt-0.5">{displayMessage}</p>}
      </div>
    </div>
  );
}
