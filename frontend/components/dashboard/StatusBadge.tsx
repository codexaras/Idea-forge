const STYLES: Record<string, string> = {
  CRITICAL: "bg-error-container/40 text-on-error-container border-error/30",
  HIGH: "bg-tertiary-container/30 text-tertiary border-tertiary/30",
  MEDIUM: "bg-tertiary/10 text-tertiary border-tertiary/20",
  LOW: "bg-secondary/10 text-secondary border-secondary/20",
  DISPATCHED: "bg-secondary/10 text-secondary border-secondary/20",
  EN_ROUTE_TO_PATIENT: "bg-tertiary/10 text-tertiary border-tertiary/20",
  PATIENT_PICKED_UP: "bg-tertiary-container/30 text-tertiary border-tertiary/30",
  EN_ROUTE_TO_HOSPITAL: "bg-secondary/10 text-secondary border-secondary/20",
  RECEIVED: "bg-white/5 text-on-surface-variant border-white/10",
  ASSESSING: "bg-primary/10 text-primary border-primary/20",
  FAILED: "bg-error-container/40 text-on-error-container border-error/30",
  COMPLETED: "bg-secondary/10 text-secondary border-secondary/20",
  AVAILABLE: "bg-secondary/10 text-secondary border-secondary/20",
  ASSIGNED: "bg-tertiary/10 text-tertiary border-tertiary/20",
  OFFLINE: "bg-white/5 text-on-surface-variant border-white/10",
};

export default function StatusBadge({ value }: { value?: string | null }) {
  if (!value) return null;
  return (
    <span
      className={`inline-block rounded-full px-3 py-0.5 text-label-md font-semibold border ${STYLES[value] ?? "bg-white/5 text-on-surface-variant border-white/10"}`}
    >
      {value}
    </span>
  );
}
