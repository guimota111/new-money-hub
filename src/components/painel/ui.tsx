import type { ReactNode } from "react";

export const card =
  "rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950 sm:p-6";
export const sectionTitle = "text-sm font-semibold uppercase tracking-wide text-zinc-500";

/** variação com seta: o sinal nunca depende só da cor */
export function Delta({
  value,
  children,
  className = "",
}: {
  value: number | null;
  children: ReactNode;
  className?: string;
}) {
  if (value == null) return <span className="text-zinc-500">—</span>;
  const flat = Math.abs(value) < 0.005;
  const tone = flat
    ? "text-zinc-500"
    : value > 0
      ? "text-emerald-700 dark:text-emerald-400"
      : "text-red-700 dark:text-red-400";
  return (
    <span className={`whitespace-nowrap font-medium tabular-nums ${tone} ${className}`}>
      {flat ? "" : value > 0 ? "▲ " : "▼ "}
      {children}
    </span>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex items-center gap-0.5 rounded-lg border border-zinc-300 bg-white p-0.5 text-sm dark:border-zinc-700 dark:bg-zinc-950"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={
            o.value === value
              ? "rounded-md bg-zinc-950 px-2.5 py-1.5 font-medium text-white dark:bg-zinc-50 dark:text-zinc-950"
              : "rounded-md px-2.5 py-1.5 text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-50"
          }
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
