export function toFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function trimNumber(value: number, digits = 4): string {
  if (!Number.isFinite(value)) return "—";
  const rounded = Math.round(value * 10 ** digits) / 10 ** digits;
  if (Object.is(rounded, -0) || rounded === 0) return "0";
  return String(rounded);
}

export function fixedEfficiency(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

export function fmtInt(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return String(Math.round(value));
}

export function fmtAxis(value: number): string {
  return trimNumber(value, 3);
}

export function fmtEfficiency(value: number | null, digits = 2): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

export function fmtWithUnit(value: number | null, unit: string, digits = 4): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${trimNumber(value, digits)} ${unit}`;
}

export function fmtBytes(size: unknown): string {
  const n = toFiniteNumber(size);
  if (n === undefined) return "";
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MiB`;
}
