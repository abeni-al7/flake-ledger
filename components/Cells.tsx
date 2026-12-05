import { dayHead } from "@/lib/format";
import type { DayCols } from "@/lib/ledger";

/** Day column headers, like innings: weekday over day of month. */
export function DayHeads({ cols }: { cols: DayCols }) {
  const today = cols.days[cols.days.length - 1];
  return (
    <>
      {cols.days.map((d) => {
        const h = dayHead(d);
        return (
          <th key={d} className={`day${d === today ? " today" : ""}`} scope="col" title={d}>
            {h.wd}
            <small>{h.d}</small>
          </th>
        );
      })}
    </>
  );
}

/** One line-score cell. Days before the data starts read as "no data", never as zero. */
export function DayCell({
  value,
  day,
  cols,
  format = String,
  errors = true,
  animate,
  index = 0,
}: {
  value: number | null;
  day: string;
  cols: DayCols;
  format?: (n: number) => string;
  errors?: boolean;
  animate?: boolean;
  index?: number;
}) {
  const today = cols.days[cols.days.length - 1];
  const cls = ["day", day === today ? "today" : "", animate ? "cellin" : ""].filter(Boolean).join(" ");
  const style = undefined;
  void index;
  if (cols.since && day < cols.since) {
    return (
      <td className={cls} style={style} title={`${day}: no data collected yet`}>
        <span className="nd">–</span>
      </td>
    );
  }
  if (value === null || value === 0) {
    return (
      <td className={cls} style={style}>
        <span className="z">0</span>
      </td>
    );
  }
  return (
    <td className={cls} style={style}>
      <span className={errors ? "e" : undefined}>{format(value)}</span>
    </td>
  );
}
