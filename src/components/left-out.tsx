import { STALE_AFTER_MONTHS, type LeftOut, type ScreenReason } from "@/lib/screen";
import { fmtDate, fmtInt } from "@/lib/format";

/** Short labels for the three screens in src/lib/screen.ts. The rules themselves are spelled out under Method. */
export const REASON_LABEL: Record<ScreenReason, string> = {
  stale_posting: `older than ${STALE_AFTER_MONTHS} months`,
  blanket_range: "blanket range",
  single_figure: "single figure",
};

/** One line under a set of statistics: how many postings with pay they leave out, and why. Renders nothing when none are. */
export function LeftOutNote({ counts, priced, cutoff, subject }: { counts: LeftOut; priced: number; cutoff: string | null; subject: string }) {
  if (counts.total === 0) return null;
  const parts: string[] = [];
  if (counts.stale_posting) parts.push(`${fmtInt(counts.stale_posting)} posted before ${fmtDate(cutoff)} (${REASON_LABEL.stale_posting})`);
  if (counts.blanket_range) parts.push(`${fmtInt(counts.blanket_range)} on an employer’s ${REASON_LABEL.blanket_range}`);
  if (counts.single_figure) parts.push(`${fmtInt(counts.single_figure)} posting a ${REASON_LABEL.single_figure}, not a range`);
  const overlap = counts.stale_posting + counts.blanket_range + counts.single_figure > counts.total;
  return (
    <p className="text-xs leading-relaxed text-subtle">
      <span className="text-muted">Left out of {subject}:</span> {fmtInt(counts.total)} of {fmtInt(priced)} posting{priced === 1 ? "" : "s"} with a USD annual range — {parts.join(" · ")}.
      {overlap ? " A posting can fall under more than one." : ""} They still count as postings and stay source-linked. Rules under{" "}
      <a className="link-accent" href="#method">Method</a>.
    </p>
  );
}

/** Labels on an example row that is shown but not counted. */
export function LeftOutBadges({ reasons }: { reasons: ScreenReason[] }) {
  if (reasons.length === 0) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1.5">
      {reasons.map((r) => (
        <span key={r} className="badge badge-warn" title="Shown, but not counted in the statistics">
          {REASON_LABEL[r]}
        </span>
      ))}
    </span>
  );
}
