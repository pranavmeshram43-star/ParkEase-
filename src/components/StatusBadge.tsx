import { CheckCircle2, Clock, AlertTriangle, XCircle, Wrench, Ban, Lock } from 'lucide-react';

interface StatusIndicatorProps {
  status: string;
}

export function StatusIndicator({ status }: StatusIndicatorProps) {
  const normalized = status.toLowerCase();

  if (
    normalized === 'confirmed' ||
    normalized === 'success' ||
    normalized === 'approved' ||
    normalized === 'active' ||
    normalized === 'available'
  ) {
    const labelMap: Record<string, string> = {
      confirmed: 'Confirmed',
      success: 'Paid',
      approved: 'Approved',
      active: 'Active',
      available: 'AVAILABLE',
    };
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#093C2D] whitespace-nowrap">
        <span className="w-4 h-4 rounded-full bg-[#0F5C45] text-[#FFFFFF] inline-flex items-center justify-center shrink-0">
          <CheckCircle2 className="w-3 h-3" />
        </span>
        <span>{labelMap[normalized] || status}</span>
      </span>
    );
  }

  if (normalized === 'selected') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#093C2D] whitespace-nowrap">
        <span className="w-4 h-4 rounded-full bg-[#093C2D] text-[#F28C28] inline-flex items-center justify-center shrink-0">
          <CheckCircle2 className="w-3 h-3" />
        </span>
        <span>SELECTED</span>
      </span>
    );
  }

  if (normalized === 'booked' || normalized === 'occupied') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#093C2D] whitespace-nowrap">
        <span className="w-4 h-4 rounded-full bg-[#F28C28] text-[#093C2D] inline-flex items-center justify-center shrink-0">
          <Lock className="w-2.5 h-2.5" />
        </span>
        <span>{normalized === 'occupied' ? 'OCCUPIED' : 'BOOKED'}</span>
      </span>
    );
  }

  if (normalized === 'completed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F5C45] whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#0F5C45]" />
        <span>Completed</span>
      </span>
    );
  }

  if (normalized === 'pending' || normalized === 'pending_payment') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#093C2D] whitespace-nowrap">
        <span className="w-4 h-4 rounded-full bg-[#F28C28] text-[#093C28] inline-flex items-center justify-center shrink-0">
          <Clock className="w-2.5 h-2.5" />
        </span>
        <span>{normalized === 'pending_payment' ? 'Awaiting Payment' : 'Pending'}</span>
      </span>
    );
  }

  if (normalized === 'maintenance') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#093C2D] whitespace-nowrap">
        <Wrench className="w-3.5 h-3.5 shrink-0 text-[#F28C28]" />
        <span>Maintenance</span>
      </span>
    );
  }

  if (normalized === 'refunded') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F5C45] whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#F28C28]" />
        <span>Refunded</span>
      </span>
    );
  }

  if (
    normalized === 'failed' ||
    normalized === 'cancelled' ||
    normalized === 'suspended' ||
    normalized === 'disabled' ||
    normalized === 'rejected'
  ) {
    const labelMap: Record<string, string> = {
      failed: 'Payment Failed',
      cancelled: 'CANCELLED',
      suspended: 'Suspended',
      disabled: 'Disabled',
      rejected: 'Rejected',
    };
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#093C2D]/80 whitespace-nowrap">
        <span className="w-4 h-4 rounded-full bg-[#093C2D] text-[#F28C28] inline-flex items-center justify-center shrink-0">
          {normalized === 'suspended' || normalized === 'disabled' ? (
            <Ban className="w-2.5 h-2.5" />
          ) : (
            <XCircle className="w-2.5 h-2.5" />
          )}
        </span>
        <span>{labelMap[normalized] || status}</span>
      </span>
    );
  }

  return <span className="text-xs font-medium text-[#093C2D]/75">{status}</span>;
}
