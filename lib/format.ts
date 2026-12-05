export function fmtMin(min: number): string {
  if (min < 0.5) return "0";
  if (min < 100) return String(Math.round(min));
  return `${(min / 60).toFixed(1)}h`;
}

export function fmtHours(h: number): string {
  if (h === 0) return "0";
  if (h < 0.1) return "<0.1";
  return h < 10 ? h.toFixed(1) : String(Math.round(h));
}

export function ago(d: Date | null, now = new Date()): string {
  if (!d) return "never";
  const s = Math.max(0, (now.getTime() - d.getTime()) / 1000);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400 * 2) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

const WD = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
export function dayHead(iso: string): { wd: string; d: string } {
  const dt = new Date(`${iso}T00:00:00Z`);
  return { wd: WD[dt.getUTCDay()], d: String(dt.getUTCDate()) };
}

export function when(d: Date): string {
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} UTC`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
