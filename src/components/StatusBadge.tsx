import { CheckCircle2, Clock, Loader2, ShieldCheck, XCircle } from 'lucide-react';
import type { OrderStatus } from '../shared/types.ts';

interface StatusBadgeProps {
  status: OrderStatus;
  compact?: boolean;
}

export function StatusBadge({ status, compact = false }: StatusBadgeProps) {
  const config: Record<
    OrderStatus,
    { label: string; colorClass: string; icon: typeof Clock }
  > = {
    Pending: {
      label: 'Pending Verification',
      colorClass: 'text-amber-300 bg-amber-500/10 border-amber-500/30',
      icon: Clock,
    },
    Verified: {
      label: 'Verified',
      colorClass: 'text-sky-300 bg-sky-500/10 border-sky-500/30',
      icon: ShieldCheck,
    },
    Processing: {
      label: 'Processing',
      colorClass: 'text-violet-300 bg-violet-500/10 border-violet-500/30',
      icon: Loader2,
    },
    Completed: {
      label: 'Completed',
      colorClass: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
      icon: CheckCircle2,
    },
    Rejected: {
      label: 'Rejected',
      colorClass: 'text-rose-300 bg-rose-500/10 border-rose-500/30',
      icon: XCircle,
    },
  };

  const entry = config[status] || config.Pending;
  const Icon = entry.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap ${entry.colorClass}`}
    >
      <Icon
        className={`w-3.5 h-3.5 shrink-0 ${status === 'Processing' ? 'animate-spin' : ''}`}
      />
      <span>{compact ? status : entry.label}</span>
    </span>
  );
}
