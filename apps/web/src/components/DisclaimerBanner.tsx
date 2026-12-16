import { HEALTH_DISCLAIMER } from '@fht/shared';
import { Info } from 'lucide-react';

export function DisclaimerBanner() {
  return (
    <div
      role="note"
      aria-label="Medical disclaimer"
      className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/80 px-4 py-3 text-sm text-teal-950"
    >
      <Info className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
      <p className="leading-relaxed">{HEALTH_DISCLAIMER}</p>
    </div>
  );
}
