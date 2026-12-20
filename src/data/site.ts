/**
 * The site's title. Up Top's brand rule (2026-12-19) is that titles read in ALL CAPS, so the
 * name is written once in normal case and upper-cased once here; headings get the same
 * treatment in CSS (src/app/globals.css). Nothing else on the page is re-cased.
 */
export const SITE_NAME = "Pay Up — Compensation intelligence by Up Top Search";
export const SITE_TITLE = SITE_NAME.toUpperCase();
export const SITE_URL = "https://compdata.uptopsearch.com";

/** The tab icon: the purple stairs mark, served by the App Router from src/app/icon.png. Provenance in public/BRAND-ASSETS.md. */
export const SITE_ICON = { url: "/icon.png", type: "image/png", sizes: "64x64" } as const;
