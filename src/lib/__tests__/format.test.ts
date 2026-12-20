import { describe, expect, it } from "vitest";
import { AI_MODEL } from "@/data/ai-model";
import { CRYPTO_MODEL } from "@/data/crypto-model";
import { daysSince, fmtAge, fmtDate, fmtModelStamp, localToday } from "@/lib/format";

describe("a release's age on the day it is read", () => {
  it("counts whole calendar days from the release date to the reader's date", () => {
    expect(daysSince("2026-12-14", "2026-12-20")).toBe(6); // the release as audited on Dec 20
    expect(daysSince("2026-12-14", "2026-12-14")).toBe(0);
    expect(daysSince("2026-12-14", "2026-12-15")).toBe(1);
    expect(daysSince("2026-12-14", "2027-01-14")).toBe(31); // across a year end
    expect(daysSince("2028-02-28", "2028-03-01")).toBe(2); // across a leap day
    expect(daysSince("2026-03-07", "2026-03-09")).toBe(2); // across a US clock change: days, not hours
  });
  it("reads the date at the start of a timestamp", () => {
    expect(daysSince("2026-12-14T13:37:31.401207+00:00", "2026-12-20")).toBe(6);
    expect(daysSince("2026-12-20T02:42:16Z", "2026-12-20")).toBe(0);
  });
  it("gives no age for a date it cannot read, an impossible date, or one ahead of the reader's clock", () => {
    expect(daysSince("latest", "2026-12-20")).toBeNull();
    expect(daysSince("", "2026-12-20")).toBeNull();
    expect(daysSince(null, "2026-12-20")).toBeNull();
    expect(daysSince(undefined, "2026-12-20")).toBeNull();
    expect(daysSince("2026-12-14", null)).toBeNull();
    expect(daysSince("2026-12-14", "today")).toBeNull();
    expect(daysSince("2026-02-31", "2026-12-20")).toBeNull();
    expect(daysSince("2026-13-01", "2026-12-20")).toBeNull();
    expect(daysSince("2026-12-14", "2026-12-13")).toBeNull();
  });
  it("words the age for a release id and for a dated event", () => {
    expect(fmtAge(6)).toBe("6 days old");
    expect(fmtAge(6, "ago")).toBe("6 days ago");
    expect(fmtAge(1)).toBe("1 day old");
    expect(fmtAge(1, "ago")).toBe("1 day ago");
    expect(fmtAge(0)).toBe("less than a day old");
    expect(fmtAge(0, "ago")).toBe("today");
    expect(fmtAge(1234)).toBe("1,234 days old");
  });
  it("says nothing when there is no day count to state", () => {
    expect(fmtAge(null)).toBeNull();
    expect(fmtAge(undefined)).toBeNull();
    expect(fmtAge(-1)).toBeNull();
    expect(fmtAge(Number.NaN)).toBeNull();
    expect(fmtAge(1.5)).toBeNull();
  });
  it("takes the reader's own calendar date, zero-padded", () => {
    expect(localToday(new Date(2026, 11, 20, 23, 59, 59))).toBe("2026-12-20");
    expect(localToday(new Date(2027, 0, 5, 0, 0, 0))).toBe("2027-01-05");
    expect(localToday()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(daysSince(localToday(), localToday())).toBe(0);
  });
});

describe("a model's version and dates", () => {
  it("gives a model with one date its version and that date", () => {
    expect(fmtModelStamp(CRYPTO_MODEL)).toBe("Crypto model 2026.02 (Feb 27, 2026)");
    expect(fmtModelStamp({ label: "X", version: "1.0.0", asOf: "2026-09-11" })).toBe("X model 1.0.0 (Sep 11, 2026)");
  });
  it("labels both dates of a model whose bands were corrected after it was first published", () => {
    expect(AI_MODEL.version).toBe("1.1.1");
    expect(AI_MODEL.asOf).toBe("2026-09-11");
    expect(AI_MODEL.bandsCorrected).toEqual({ on: "2026-12-20", firstPublishedAs: "1.1.0" });
    expect(fmtModelStamp(AI_MODEL)).toBe("AI model 1.1.1 (first published Sep 11, 2026 as version 1.1.0; bands last corrected Dec 20, 2026)");
  });
  it("never dates a correction before the model was first published, or under the version it replaced", () => {
    for (const model of [AI_MODEL, CRYPTO_MODEL]) {
      if (!model.bandsCorrected) continue;
      expect(model.bandsCorrected.on >= model.asOf).toBe(true);
      expect(model.bandsCorrected.firstPublishedAs).not.toBe(model.version);
      expect(fmtDate(model.bandsCorrected.on)).not.toBe(model.bandsCorrected.on); // a real date
    }
  });
});
