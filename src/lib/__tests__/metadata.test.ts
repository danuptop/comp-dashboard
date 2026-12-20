import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({ Inter: () => ({ variable: "inter" }), Spectral: () => ({ variable: "spectral" }) }));
import { metadata } from "@/app/layout";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { alt } from "@/app/opengraph-image";
import { SITE_TITLE, SITE_URL } from "@/data/site";

describe("public address", () => {
  it("uses compdata for metadata, canonical, Open Graph, sitemap and robots", () => {
    expect(SITE_URL).toBe("https://compdata.uptopsearch.com");
    expect(new URL(String(metadata.metadataBase)).origin).toBe(SITE_URL);
    expect(metadata.alternates?.canonical).toBe(SITE_URL);
    expect(metadata.openGraph?.url).toBe(SITE_URL);
    expect(sitemap()).toEqual([{ url: SITE_URL }]);
    expect(robots()).toMatchObject({ sitemap: `${SITE_URL}/sitemap.xml`, host: SITE_URL });
    expect(alt).toBe(SITE_TITLE);
  });

  it("uses the same host on the preview image and has no references to the other app", () => {
    const root = join(__dirname, "..", "..");
    const preview = readFileSync(join(root, "app", "opengraph-image.tsx"), "utf8");
    expect(preview).toContain("{new URL(SITE_URL).host}");
    expect(preview).toContain('{"What AI and crypto employers actually post.".toUpperCase()}');
    const visit = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === "__tests__") continue;
        const path = join(dir, entry.name);
        if (entry.isDirectory()) visit(path);
        else if (/\.(tsx?|css)$/.test(entry.name)) expect(readFileSync(path, "utf8"), path).not.toContain("payup.uptopsearch.com");
      }
    };
    visit(root);
  });
});
