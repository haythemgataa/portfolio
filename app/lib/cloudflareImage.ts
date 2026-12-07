/**
 * Cloudflare Image Resizing URL builder.
 *
 * Variants are served from /cdn-cgi/image/<options>/<path>. That endpoint only exists on
 * Cloudflare's edge, so the original URL is returned unless this is a Cloudflare
 * production build — otherwise every image 404s.
 *
 * Callers must keep width/height bounded and must never pass values straight from
 * content files: unbounded transform params are a billing/DoS vector on the account.
 *
 * **The source URL arrives carrying a `?v=` content hash** — see `assetUrl` in mediaRegistry.ts —
 * so it is appended here as `/cdn-cgi/image/<options>/media/<file>?v=<hash>`. That form is
 * verified against the live edge, not assumed: 200 with byte-identical output next to the
 * unversioned request, and a different hash reported `MISS`, which is the busting the hash is
 * for. It matters because this wraps every image on the site, so a transform that rejected the
 * query would 404 all of them — and `/cdn-cgi/image/` exists only on Cloudflare's edge, so
 * neither a local build nor `npm run check:cdn` would notice (that script counts variant URLs,
 * it never fetches one).
 */

/**
 * Quality applies to whatever format `format=auto` negotiates (AVIF for most current
 * browsers, WebP otherwise). Measured across all 28 CV thumbnails: at the correct pixel
 * size, 50 -> 80 gains ~2.6 dB PSNR for ~37% more bytes. Worth it here because the
 * content is largely UI screenshots, where fine text suffers first.
 */
const DEFAULT_QUALITY = 80;

/**
 * Quality for the surfaces where a screenshot is shown large enough to be *read*: the gallery
 * list, a case study's pictures and the lightbox. Measured against Cloudflare's own q100 output
 * at the same box (so only compression differs), 80 -> 85 is the knee: about +2.5 dB SSIM on UI
 * screenshots for 25-30% more bytes, and the ringing round text and wordmarks mostly goes.
 * 85 -> 90 buys the same again for 30-100% more, and doubles anything with gradients or texture
 * (pcb-cube 28 -> 57 KB). Measured on the gallery: 1.2 -> 1.66 MB fully scrolled, 260 -> 345 KB
 * for the four rows that load before any scroll.
 *
 * Not the default, because the small surfaces gain nothing from it: a 90px thumbnail of a
 * 2560px screenshot cannot be read at any quality. Those want `THUMBNAIL_SHARPEN` instead.
 */
export const DETAIL_QUALITY = 85;

/**
 * Sharpening for heavy downscales — the CV's thumbnails and the gallery teaser's tiles, where a
 * 2560px screenshot lands in a box a tenth of its width and the resize filter softens every
 * edge. At those sizes sharpening is visibly crisper where q85 is not.
 *
 * **0.5, not Cloudflare's suggested 1**, and the scale is continuous: fractional values are
 * honoured, measured by the bytes rising steadily through 0 / 0.3 / 0.5 / 0.7 / 1 (2.6 / 3.0 /
 * 3.3 / 3.4 / 3.7 KB on a UI thumbnail). 1 shipped first and read as a treatment rather than as
 * the picture — photos went contrasty and UI text slightly etched. 0.5 restores the edges the
 * downscale took without announcing itself, and costs about half the bytes 1 did (5.0 -> 5.9 KB
 * on a photo collage against 6.6). Past ~1 edges start to ring.
 */
export const THUMBNAIL_SHARPEN = 0.5;

/**
 * Devices at 2x are the common case and `images.unoptimized` prevents next/image from
 * emitting a srcset, so a single asset has to satisfy every display. Requesting 2x and
 * letting 1x displays downscale is the safe direction — the reverse is visible blur.
 */
export const DPR = 2;

type Options = {
  /** CSS pixel width the image is displayed at. Omit to constrain by height only. */
  width?: number;
  /** CSS pixel height the image is displayed at. */
  height?: number;
  quality?: number;
  /** Unsharp mask applied after the resize, 0-10. Omitted means none. See `THUMBNAIL_SHARPEN`. */
  sharpen?: number;
  /**
   * Match the CSS. `cover` fills the box and crops the overflow, mirroring
   * `object-fit: cover`; Cloudflare's default (`scale-down`) instead fits *inside* the
   * box, which silently under-delivers pixels whenever the box is not square.
   */
  fit?: 'cover' | 'contain' | 'scale-down';
  /**
   * Device-pixel multiplier applied to the CSS dimensions. Defaults to DPR because a
   * single asset usually has to serve every display; pass an explicit value when
   * building the entries of a srcset.
   */
  dpr?: number;
};

/**
 * Read once at module scope so Turbopack can fold the dead branch away entirely when
 * NEXT_PUBLIC_CDN_IMAGES is not "true" at build time.
 *
 * Gating on NODE_ENV alone is not enough: a local `npm run build` and dev-branch
 * previews on *.pages.dev are both production builds, and neither serves Image
 * Resizing, so every variant URL would 404. next.config.ts sets this to "true" only
 * for Cloudflare production-branch builds.
 */
const CDN_ENABLED = process.env.NEXT_PUBLIC_CDN_IMAGES === "true";

export function cloudflareImageUrl(url: string, options: Options = {}): string {
  if (!CDN_ENABLED) {
    return url;
  }

  // SVG never goes through the transform. It is vector, so the browser scales it perfectly and
  // there are no pixels to save — a logo here is 1-26 KB, smaller than any raster variant would
  // be, and `format=auto` would rasterise it, which is strictly worse. Cloudflare also does not
  // treat SVG as a resizable input, so wrapping one would risk a 404 in production that
  // `npm run check:cdn` would not catch: that script counts variant URLs, it does not fetch them.
  if (/\.svg(\?|#|$)/i.test(url)) {
    return url;
  }

  const { width, height, quality = DEFAULT_QUALITY, sharpen, fit, dpr = DPR } = options;

  const params: string[] = [];
  if (width) params.push(`width=${Math.round(width * dpr)}`);
  if (height) params.push(`height=${Math.round(height * dpr)}`);
  if (fit) params.push(`fit=${fit}`);
  params.push(`quality=${quality}`);
  if (sharpen) params.push(`sharpen=${sharpen}`);
  params.push('format=auto');
  // Strip EXIF/ICC we never use.
  params.push('metadata=none');

  return `/cdn-cgi/image/${params.join(',')}${url}`;
}
