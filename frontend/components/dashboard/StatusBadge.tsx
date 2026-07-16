const COLORS: Record<string, string> = {
  CRITICAL: "bg-red-600",
  HIGH: "bg-orange-600",
  MEDIUM: "bg-yellow-600",
  LOW: "bg-green-600",
  DISPATCHED: "bg-blue-600",
  RECEIVED: "bg-slate-600",
  ASSESSING: "bg-purple-600",
  FAILED: "bg-red-800",
  COMPLETED: "bg-green-700",
  AVAILABLE: "bg-green-600",
  ASSIGNED: "bg-blue-600",
  OFFLINE: "bg-slate-600",
};

export default function StatusBadge({ value }: { value?: string | null }) {
  if (!value) return null;
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold text-white ${COLORS[value] ?? "bg-slate-600"}`}>
      {value}
    </span>
  );
}
