import type { BpClassificationDto } from '@fht/shared';
import { AlertOctagon, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

const STYLES: Record<BpClassificationDto['category'], string> = {
  normal: 'bg-emerald-50 text-emerald-900 border-emerald-300',
  elevated: 'bg-amber-50 text-amber-900 border-amber-300',
  stage1: 'bg-orange-50 text-orange-900 border-orange-300',
  stage2: 'bg-red-50 text-red-900 border-red-300',
  crisis: 'bg-red-800 text-white border-red-900',
};

export function BPBadge({ classification }: { classification: BpClassificationDto }) {
  const Icon =
    classification.category === 'normal'
      ? CheckCircle2
      : classification.category === 'elevated'
        ? Info
        : classification.category === 'crisis'
          ? AlertOctagon
          : AlertTriangle;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${STYLES[classification.category]}`}
      title={classification.message}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{classification.label}</span>
    </span>
  );
}
