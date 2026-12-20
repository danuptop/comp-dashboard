/**
 * Up Top's brand rule for every page it publishes (2026-12-19): an ALL CAPS title, ALL CAPS
 * headings, and the purple stairs favicon. The title and headings keep normal-case source
 * text; only what is displayed is upper-cased.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SITE_ICON, SITE_NAME, SITE_TITLE } from "@/data/site";

const ROOT = join(__dirname, "..", "..", "..");
const read = (...parts: string[]) => readFileSync(join(ROOT, ...parts), "utf8");
const STAIRS_SHA256 = "1d9a67d3a66fdb2d71396556c1529abc4047b584d3a9ea96535fa456a5a58b33";

describe("title", () => {
  it("is the site's name in ALL CAPS, with no other change to its wording", () => {
    expect(SITE_NAME).toBe("Pay Up — Compensation intelligence by Up Top Search");
    expect(SITE_TITLE).toBe("PAY UP — COMPENSATION INTELLIGENCE BY UP TOP SEARCH");
    expect(SITE_TITLE).toBe(SITE_TITLE.toUpperCase());
    expect(SITE_TITLE.toLowerCase()).toBe(SITE_NAME.toLowerCase());
  });
  it("is what the page, and its link previews, are titled with", () => {
    const layout = read("src", "app", "layout.tsx");
    expect(layout).toContain("const TITLE = SITE_TITLE;");
    expect(layout).toMatch(/\n {2}title: TITLE,\n/);
    expect(layout).toMatch(/openGraph: \{[^}]*\btitle: TITLE,/);
    expect(layout).toMatch(/twitter: \{[^}]*\btitle: TITLE,/);
    expect(layout).not.toContain("Pay Up — Compensation intelligence");
  });
});

describe("headings", () => {
  const css = read("src", "app", "globals.css").replace(/\/\*[\s\S]*?\*\//g, "");
  it("are upper-cased by one CSS rule covering every heading level", () => {
    // The rule whose only declaration is text-transform: uppercase and whose selector list names h1.
    const rule = css.match(/[^{}]*\{\s*text-transform:\s*uppercase;\s*\}/g)?.find((r) => /\bh1\b/.test(r));
    expect(rule).toBeDefined();
    const selectors = (rule as string).slice(0, (rule as string).indexOf("{")).split(",").map((s) => s.trim());
    expect(selectors).toEqual(["h1", "h2", "h3", "h4", "h5", "h6", '[role="heading"]', "legend"]);
  });
  it("are never typed in capitals or switched back to normal case in a component", () => {
    const dirs = [join(ROOT, "src", "components"), join(ROOT, "src", "app")];
    const files = dirs.flatMap((d) => readdirSync(d).filter((f) => f.endsWith(".tsx")).map((f) => join(d, f)));
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      // A heading or legend tag that carries normal-case would undo the rule.
      expect([file, /<(h[1-6]|legend)\b[^>]*\bnormal-case\b/.test(source)]).toEqual([file, false]);
    }
    // The headings a visitor sees first keep readable source text.
    expect(read("src", "app", "page.tsx")).toContain("What AI and crypto employers actually post.");
    expect(read("src", "components", "payup-app.tsx")).toContain('title="What employers posted in this release."');
  });
});

describe("favicon", () => {
  const icon = readFileSync(join(ROOT, "src", "app", "icon.png"));
  it("is the purple stairs PNG, byte for byte", () => {
    expect(createHash("sha256").update(icon).digest("hex")).toBe(STAIRS_SHA256);
    expect(icon.length).toBe(833);
    expect(icon.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a"); // PNG signature
    expect([icon.readUInt32BE(16), icon.readUInt32BE(20)]).toEqual([64, 64]); // IHDR width × height
  });
  it("is the icon the page declares, described as it is", () => {
    expect(SITE_ICON).toEqual({ url: "/icon.png", type: "image/png", sizes: "64x64" });
    expect(read("src", "app", "layout.tsx")).toContain("icons: { icon: [SITE_ICON] },");
  });
  it("is the only tab icon: the earlier three-step SVG is gone from the app and from public/", () => {
    expect(existsSync(join(ROOT, "src", "app", "icon.svg"))).toBe(false);
    expect(existsSync(join(ROOT, "public", "favicon.svg"))).toBe(false);
    expect(existsSync(join(ROOT, "src", "app", "favicon.ico"))).toBe(false);
    for (const file of ["src/app/layout.tsx", "src/app/page.tsx", "src/app/opengraph-image.tsx"]) expect(read(...file.split("/"))).not.toMatch(/icon\.svg|favicon\.svg/);
  });
  it("has its provenance recorded next to the other brand assets", () => {
    const doc = read("public", "BRAND-ASSETS.md");
    expect(doc).toContain("`src/app/icon.png`");
    expect(doc).toContain(STAIRS_SHA256);
  });
});
