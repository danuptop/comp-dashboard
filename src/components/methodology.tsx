import type { ReactNode } from "react";
import type { ReleaseManifest } from "@/data/release";
import { fmtDate, fmtInt, fmtModelStamp } from "@/lib/format";
import { AI_MODEL } from "@/data/ai-model";
import { CRYPTO_MODEL } from "@/data/crypto-model";
import { BLANKET_MIN_POSTINGS, BLANKET_MIN_SPREAD, releaseAsOf, SPACEX_COHORT_NOTE, STALE_AFTER_MONTHS, staleCutoff } from "@/lib/screen";
import { ReleaseAge } from "@/components/release-age";

export function Methodology({ manifest }: { manifest: ReleaseManifest }) {
  const m = manifest;
  const flags = m.counts.observation_flags;
  const warns = m.quality_checks.filter((c) => c.status === "warn");
  const fails = m.quality_checks.filter((c) => c.status === "fail");
  const cutoff = staleCutoff(releaseAsOf(m));
  const markets = Object.values(m.markets);
  // A posting or company can sit in more than one market, so the markets need not add up to the totals.
  const marketsOverlap =
    markets.reduce((n, k) => n + k.open_postings, 0) > m.counts.observations || markets.reduce((n, k) => n + k.companies, 0) > m.counts.market_companies;
  return (
    <div className="grid gap-12 lg:grid-cols-2">
      <div className="flex flex-col gap-8 text-sm leading-relaxed text-muted">
        <div>
          <h3 className="font-display text-xl text-fg">Two kinds of numbers</h3>
          <p className="mt-2">
            <span className="text-fg">Observed:</span> ranges employers published on their own applicant-tracking boards (Ashby, Greenhouse, Lever, Google Careers), pulled first-party by Up Top’s monitor and
            released as a versioned dataset. Every observation links to its posting. <span className="text-fg">Modelled:</span> Up Top’s band matrix, multipliers, score tiers, and discount stacks — assumptions we use
            in search work, labelled wherever they appear. The two are never mixed in one figure.
          </p>
        </div>
        <div>
          <h3 className="font-display text-xl text-fg">What a posted range is</h3>
          <p className="mt-2">{m.definitions.component}</p>
          <p className="mt-2">{m.definitions.component_confidence}</p>
          <p className="mt-2">
            Statistics are named for what they measure: percentiles of posted lower bounds, of posted upper bounds, and of range midpoints. A median upper bound is the median advertised ceiling — it is not
            median pay. Percentiles use only USD, annual, full-time-eligible ranges; counts and disclosure use every matched posting.
          </p>
        </div>
        <div>
          <h3 className="font-display text-xl text-fg">Left out of the statistics</h3>
          <p className="mt-2">
            A posting can carry a USD annual range and still say little about current pay for the role. Three kinds are kept out of every percentile, median, share, and concentration figure on this page. They
            still count as postings, still count toward disclosure, and stay source-linked in the example tables, where they are labelled.
          </p>
          <p className="mt-2">
            <span className="text-fg">Older than {STALE_AFTER_MONTHS} months:</span>{" "}
            {cutoff
              ? `postings first published before ${fmtDate(cutoff)}, ${STALE_AFTER_MONTHS} months before the verified-open date. They were open on that date, but the range may date from an older market, so they are treated as historical, not as current pay. Postings without a published date cannot be age-screened and are counted separately in the date label.`
              : "not applied to this release, which carries no verified-open date to count back from."}
          </p>
          <p className="mt-2">
            <span className="text-fg">Blanket ranges:</span> one employer putting the identical range on {BLANKET_MIN_POSTINGS} or more postings, where the top of the range is at least {BLANKET_MIN_SPREAD} times the
            bottom. That is a company-wide statement, not a range for the role.
          </p>
          <p className="mt-2">
            <span className="text-fg">Single figures:</span> postings whose lower and upper bound are the same number. There is no range to measure, and on sales roles the figure may be an on-target one.
          </p>
          <p className="mt-2">
            Each view above says how many postings its filter leaves out, and why. The release files are not altered: the page applies these rules when it computes its statistics, so the summaries file shipped
            with the release, which is written before them, does not match this page.
          </p>
        </div>
        <div>
          <h3 className="font-display text-xl text-fg">SpaceX in frontier labs</h3>
          <p className="mt-2">{SPACEX_COHORT_NOTE} The release classifies companies; this page corrects SpaceX’s cohort by role family before filtering. The same pay and age screens still apply to both groups.</p>
        </div>
        <div>
          <h3 className="font-display text-xl text-fg">Display rule</h3>
          <p className="mt-2">
            Cohort percentiles appear only with at least {m.display_rules.min_postings} postings with pay from {m.display_rules.min_employers} employers. Below that the view broadens one dimension at a time and says
            so, or shows source-linked examples with no distribution claim. This is a product heuristic, set centrally in the release, not a statistical guarantee. Company-balanced medians and the employer
            concentration index are shown so a few large boards cannot quietly define a market.
          </p>
          <p className="mt-2">Individual company medians use the selected minimum posting count instead; they describe one employer, not a market distribution.</p>
        </div>
        <div>
          <h3 className="font-display text-xl text-fg">What is not here</h3>
          <p className="mt-2">{m.privacy.statement}</p>
          <p className="mt-2">
            Bonus, commission, sign-on, equity, and token value are not in posted ranges. Funding stage is never inferred from a company name. Level comes from the title alone, so “level not stated” is common.
            Non-USD ranges ({fmtInt(flags.non_usd ?? 0)}), monthly, hourly or unspecified-period ranges ({fmtInt((flags.pay_period_monthly ?? 0) + (flags.pay_period_hourly ?? 0) + (flags.pay_period_unspecified ?? 0))}), and intern,
            contract, or part-time postings ({fmtInt((flags.employment_intern ?? 0) + (flags.employment_contract ?? 0) + (flags.employment_part_time ?? 0))}) are kept as observations but excluded from every
            percentile. {fmtInt(m.counts.duplicates_collapsed)} exact duplicate postings were collapsed.
          </p>
        </div>
        <div>
          <h3 className="font-display text-xl text-fg">Model provenance</h3>
          <p className="mt-2">
            {fmtModelStamp(CRYPTO_MODEL)}: {CRYPTO_MODEL.sourceNote} {fmtModelStamp(AI_MODEL)}: {AI_MODEL.sourceNote} The forward-deployed engineer row is a total-compensation survey figure and is
            shown as a reference, never as a base band; an earlier version of this file ran it through the base formula and then added equity, which double-counted.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-8">
        <div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-line py-5 text-sm sm:grid-cols-3">
            <Item
              k="Release"
              v={
                <>
                  {m.release_id}
                  <ReleaseAge date={m.release_id} />
                </>
              }
            />
            <Item k="Generated" v={fmtDate(m.generated_at)} />
            <Item k="Source batch" v={`${m.source.batch.success_boards}/${m.source.batch.expected_boards} boards · ${m.source.batch.status}`} />
            <Item k="Verified open on" v={fmtDate(m.observation_window.verified_open_on)} />
            <Item k="Posted between" v={`${fmtDate(m.observation_window.posted_at_min)} – ${fmtDate(m.observation_window.posted_at_max)}`} />
            <Item k="Boards configured" v={fmtInt(m.source.boards_configured)} />
            <Item k="Open roles in store" v={fmtInt(m.counts.store_open_roles)} />
            <Item k="All markets · total" v={`${fmtInt(m.counts.observations)} postings · ${fmtInt(m.counts.market_companies)} companies`} />
            <Item k="USD annual ranges · before screens" v={`${fmtInt(m.counts.usd_annual_eligible)} · all markets`} />
            <Item k="Schema / rules" v={`${m.schema_version} / ${m.generator.rules_version}`} />
            <Item k="Cohort review" v={fmtDate(m.generator.cohort_config.reviewed_at)} />
            <Item k="Private evidence" v={m.privacy.private_evidence_included ? "included" : "none"} />
          </dl>
          <p className="mt-2 text-xs text-subtle">
            Figures marked “all markets”, here and at the top of the page, are totals across every market. By market:{" "}
            {markets.map((k) => `${k.label} ${fmtInt(k.open_postings)} postings from ${fmtInt(k.companies)} ${k.companies === 1 ? "company" : "companies"}`).join(" · ")}.
            {marketsOverlap ? " The markets overlap, so they add up to more than the totals: a posting or company in more than one market is counted in each of them and once in the total." : ""} Every
            figure in the benchmark and company views is for the market selected there, so it is a part of these totals, not the total.
          </p>
        </div>

        <div>
          <h3 className="font-display text-xl">Company cohorts in this release</h3>
          <dl className="mt-3 divide-y divide-line border-y border-line text-sm">
            {Object.entries(m.cohorts)
              .filter(([, c]) => c.companies_in_release > 0)
              .map(([id, c]) => (
                <div key={id} className="grid gap-1 py-2.5 sm:grid-cols-[12rem_1fr_auto] sm:gap-4">
                  <dt className="text-fg">{c.label}</dt>
                  <dd className="text-muted">{c.definition}</dd>
                  <dd className="num text-right text-muted">{c.companies_in_release}</dd>
                </div>
              ))}
          </dl>
          <p className="mt-2 text-xs text-subtle">
            Excluded from every market: {Object.entries(m.counts.excluded_rows).map(([k, v]) => `${k.replace(/_/g, " ")} ${fmtInt(v)}`).join(" · ")}.
          </p>
        </div>

        <div>
          <h3 className="font-display text-xl">Release quality checks</h3>
          <ul className="mt-3 divide-y divide-line border-y border-line text-sm">
            {m.quality_checks.map((c) => (
              <li key={c.name} className="flex gap-3 py-2">
                <span className={`badge shrink-0 ${c.status === "pass" ? "badge-ok" : c.status === "warn" ? "badge-warn" : ""}`}>{c.status}</span>
                <span>
                  <span className="text-fg">{c.name.replace(/_/g, " ")}</span>
                  <span className="block text-xs text-subtle">{c.detail}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-subtle">
            {fails.length ? `${fails.length} failing check(s) — this release should not have been published.` : `No failing checks. ${warns.length} informational warning(s).`}
          </p>
        </div>

        <div className="text-xs leading-relaxed text-subtle">
          <p>
            Refresh: run <code className="text-muted">scripts/frontier_public_export.py</code> in uptop-crons against the monitor store and commit the new <code className="text-muted">public/data/ai-comp/</code> release. The
            exporter refuses any batch where a board in a market failed, and any failing check, so a broken collection leaves this page on the last valid release. A failed board in no market can’t change these
            numbers, so it appears above as a warning.
          </p>
        </div>
      </div>
    </div>
  );
}

function Item({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div>
      <dt className="stat-label">{k}</dt>
      <dd className="num mt-1 text-fg">{v}</dd>
    </div>
  );
}
