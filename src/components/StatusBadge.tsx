import { CheckCircle2, Clock, AlertTriangle, XCircle, Wrench, Ban } from 'lucide-react';

interface StatusIndicatorProps {
  status: string;
}

export function StatusIndicator({ status }: StatusIndicatorProps) {
  const normalized = status.toLowerCase();

  if (normalized === 'confirmed' || normalized === 'success' || normalized === 'approved' || normalized === 'active' || normalized === 'available') {
    const labelMap: Record<string, string> = {
      confirmed: 'Confirmed',
      success: 'Paid',
      approved: 'Approved',
      active: 'Active',
      available: 'Available',
    };
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{labelMap[normalized] || status}</span>
      </span>
    );
  }

  if (normalized === 'completed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-slate-500" />
        <span>Completed</span>
      </span>
    );
  }

  if (normalized === 'pending' || normalized === 'pending_payment') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{normalized === 'pending_payment' ? 'Awaiting Payment' : 'Pending'}</span>
      </span>
    );
  }

  if (normalized === 'maintenance') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <Wrench className="w-3.5 h-3.5 shrink-0" />
        <span>Maintenance</span>
      </span>
    );
  }

  if (normalized === 'refunded') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>Refunded</span>
      </span>
    );
  }

  if (normalized === 'failed' || normalized === 'cancelled' || normalized === 'suspended' || normalized === 'disabled') {
    const labelMap: Record<string, string> = {
      failed: 'Payment Failed',
      cancelled: 'Cancelled',
      suspended: 'Suspended',
      disabled: 'Disabled',
    };
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
        {normalized === 'suspended' || normalized === 'disabled' ? (
          <Ban className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <XCircle className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{labelMap[normalized] || status}</span>
      </span>
    );
  }

  return <span className="text-xs font-medium text-slate-600">{status}</span>;
}
