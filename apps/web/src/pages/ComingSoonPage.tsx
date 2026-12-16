export function ComingSoonPage({ title, phase }: { title: string; phase: number }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
      <span className="inline-flex rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 border border-teal-200">
        Scheduled for Phase {phase}
      </span>
      <h2 className="mt-3 text-xl font-bold text-slate-900">{title}</h2>
      <p className="mt-2 text-sm text-slate-600">
        This section will be built next in the phase-by-phase plan.
      </p>
    </div>
  );
}
