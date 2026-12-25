import type { NextConfig } from "next";
import { PRODUCTION_BRANCH, getGitBranch, isProductionBranch } from "./scripts/branch.mjs";

// `npm run dev` differs from a build in two ways, both for one file: `app/api/contact/route.dev.ts`,
// the local stand-in for the Cloudflare Function that sends the visitor's message.
//
//  1. It is named `route.dev.ts`, which only counts as a route while the extra pageExtension
//     below is active, so it is never part of a production build.
//  2. `output: 'export'` rejects any non-static route handler even when merely
//     running `next dev`, so it is applied to production builds only.
//
// Tradeoff of (2): `next dev` does not enforce static-export constraints, so
// an unsupported feature added elsewhere in the app surfaces at `npm run build`
// rather than immediately in dev. `npm run build` still runs the full export.
const IS_DEV_SERVER = process.env.NODE_ENV === "development";

// The message form's Turnstile widget (see `NEXT_PUBLIC_TURNSTILE_SITE_KEY` below), created in the
// Cloudflare dashboard, and Cloudflare's documented always-passes key for local builds.
const TURNSTILE_SITE_KEY = "0x4AAAAAAGhdOK6Snrox_VIw";
const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";

const nextConfig: NextConfig = {
  output: IS_DEV_SERVER ? undefined : 'export',
  experimental: {
    // Turns on `app/global-not-found.tsx`, which is what lets the 404 page step outside the root
    // layout. It has to: `app/not-found.tsx` renders as the layout's `children`, and the header,
    // tab bar, About and footer around it leave 286px of clear space on a 1280x800 window and
    // 134px at 375px wide — measured — which a full-viewport 404 does not fit into.
    //
    // Experimental, and deliberately taken anyway: it is the only convention that bypasses the
    // layout (Next's own production checklist recommends the file), and a break would surface as
    // a failed build rather than as a bad page. Verified against `output: 'export'` on this repo
    // — it emits `out/404.html` with none of the layout's chrome. Note that per the comment above,
    // `output: 'export'` is applied to production builds only, so `npm run build` is where that
    // check actually happens.
    globalNotFound: true,
  },
  pageExtensions: IS_DEV_SERVER
    ? ["dev.ts", "tsx", "ts", "jsx", "js"]
    : ["tsx", "ts", "jsx", "js"],
  images: {
    unoptimized: true,
  },
  trailingSlash: false,
  // Pin the workspace root so Turbopack doesn't pick up stray lockfiles above the repo
  turbopack: {
    root: __dirname,
  },
  env: {
    NEXT_PUBLIC_GIT_BRANCH: getGitBranch(),
    NEXT_PUBLIC_CDN_IMAGES: String(
      Boolean(process.env.CF_PAGES) && getGitBranch() === PRODUCTION_BRANCH
    ),
    // The theme switch is a working tool, not a site feature: it exists so both themes can be
    // checked without touching OS settings. Off on the production branch, on everywhere else —
    // preview deploys and local dev alike. Resolved at build time and inlined, so the button's
    // markup is absent from the production export rather than merely hidden by it.
    NEXT_PUBLIC_THEME_SWITCH: String(getGitBranch() !== PRODUCTION_BRANCH),
    // Whether this build is the real, public site. It gates the two things that must happen on
    // exactly one deploy and nowhere else: being indexed, and being counted by analytics.
    //
    // **This is the same comparison `NEXT_PUBLIC_THEME_SWITCH` above makes, negated, and it is
    // deliberately a separate name rather than a reuse.** The two answer different questions —
    // "should this build carry a working tool for checking themes" and "is this build the one
    // search engines and analytics should see" — and they happen to agree today. Folding them
    // into one flag would mean that loosening either later silently moves the other, which for
    // the indexing half is the failure that put this here in the first place. `IS_DEV_BRANCH` in
    // `lib/site.ts` is a third distinct question again (`=== 'dev'`, marking *the* dev deploy
    // rather than everything that is not production), and its comment explains why.
    NEXT_PUBLIC_IS_PRODUCTION: String(isProductionBranch()),
    // The message dialog's Turnstile site key. **Committed, because a site key is public by
    // design** — it is in the HTML of every page that shows the widget — and its secret half,
    // `TURNSTILE_SECRET`, is the one that lives in the Pages project's secrets. A constant rather
    // than a Pages variable for `SITE_URL`'s reason: a value with one correct setting is clearer
    // written down than as configuration a build could be missing.
    //
    // **Cloudflare builds get the real widget; every other build gets Cloudflare's published
    // always-passes test key**, so `npm run dev` and a local `npm run build` exercise the dialog
    // with no account and no dependency on which hostnames the real widget allows. The split is
    // safe in both directions: a test token is rejected by the real secret, and a real token
    // minted on `localhost` is rejected by the Function's hostname check.
    //
    // `TURNSTILE_SITE_KEY` overrides either — a rotated widget, or `""` to take the message button
    // off the page, which is what an empty key does.
    NEXT_PUBLIC_TURNSTILE_SITE_KEY:
      process.env.TURNSTILE_SITE_KEY ??
      (process.env.CF_PAGES ? TURNSTILE_SITE_KEY : TURNSTILE_TEST_SITE_KEY),
  },
};

export default nextConfig;
