"use client"

import { useId, useLayoutEffect, useRef } from "react";
import { observeResize } from "@lisse/core";
import { FIGMA_SMOOTHING, generateClipPath, generatePath, type PerCornerConfig } from "@lisse/core/path";

/**
 * Smooth corners, through Lisse (`@lisse/core`): Figma's squircle, where the curve eases out of the
 * straight edge instead of meeting it with a circle's sudden bend.
 *
 * Lisse's own components carve the shape with `clip-path` on the element, and a clip takes every
 * descendant with it — a bubble's tail, which hangs outside the bubble, would be cut off. So a
 * bubble keeps its box and its content as they are and draws only its *surface* as a squircle: an
 * SVG behind the content, measured to the element (`SmoothSkin`). Where clipping is the point — a
 * card whose picture has to follow the corner — the element is clipped and its border redrawn on
 * top (`SmoothClip`). Fixed-size tiles need no measuring at all and take precomputed paths.
 *
 * The radii are read from the element's own `border-radius`, so CSS stays the one place they are
 * written, and it is also what renders before the script runs: until a skin is measured it draws
 * nothing and the element keeps its plain CSS corners. The two differ by a fraction of a pixel along
 * the curve, so the hand-over is not visible.
 */

/** Figma's "iOS" preset, the value a designer hands off; Lisse's default is Apple's 0.65. */
export const SMOOTHING = FIGMA_SMOOTHING;

type Corner = 'topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft';

const RADIUS_PROPERTY = {
  topLeft: 'borderTopLeftRadius',
  topRight: 'borderTopRightRadius',
  bottomRight: 'borderBottomRightRadius',
  bottomLeft: 'borderBottomLeftRadius',
} as const satisfies Record<Corner, keyof CSSStyleDeclaration>;

/**
 * The element's four corners as Lisse options, each pulled in by `inset` (an inner edge's radius is
 * the outer one less the border). `plain` keeps one corner a circular arc: the corner a tail covers,
 * whose square half is only 10px wide, where a smoothed curve would leave the straight edge 6px
 * further out than the tail reaches.
 */
function cornersOf(style: CSSStyleDeclaration, inset: number, plain?: Corner): PerCornerConfig {
  const corners: PerCornerConfig = {};
  for (const corner of Object.keys(RADIUS_PROPERTY) as Corner[]) {
    corners[corner] = {
      radius: Math.max(0, (parseFloat(style[RADIUS_PROPERTY[corner]]) || 0) - inset),
      smoothing: corner === plain ? 0 : SMOOTHING,
    };
  }
  return corners;
}

/**
 * Lays an SVG over the host's border box, which its own containing block (the padding box) is not,
 * widened on the tail's side, if it has one, by as far as the tail reaches past the box.
 */
function place(svg: SVGSVGElement, width: number, height: number, border: number, tail?: Tail) {
  const left = tail === 'left' ? TAIL_REACH : 0;
  const total = width + (tail ? TAIL_REACH : 0);
  svg.setAttribute('viewBox', `${-left} 0 ${total} ${height}`);
  svg.style.left = `${-border - left}px`;
  svg.style.top = `${-border}px`;
  svg.style.width = `${total}px`;
  svg.style.height = `${height}px`;
}

/**
 * A chat bubble's tail, on its bottom-left or bottom-right corner.
 *
 * Drawn in the skin rather than as an SVG of its own laid over the corner, and that is a fix. Two
 * SVGs are two boxes, and WebKit snaps each to the device pixels on its own: a bubble's height is
 * rarely a whole number of pixels (its lines are 21.75px), so the tail's bottom and the bubble's
 * landed up to a device pixel apart, and the edge stepped where they met. The bubble's own tail SVG
 * stays as the stand-in for before the skin is measured, and steps aside once it is.
 *
 * And it is not laid over the squircle either, but joined to it: the tail is a second contour in the
 * same path, outer with outer and inner with inner, so the two are one shape with one edge. Drawn as
 * layers on top, the tail's own anti-aliased sides fell where the bubble's fill already was and left
 * a faint line down its square half. Both contours run clockwise, which is what makes the overlap a
 * union under the non-zero rule rather than a hole; the left tail is mirrored and so is traced
 * backwards to keep it so.
 *
 * The geometry is the right-hand tail's, in a 16 x 18 box whose x = 10 is the bubble's outer edge
 * and whose bottom is the bubble's: a square half that covers the corner (which is why that corner
 * is kept a circular arc under 10px), and a curve out to a tip 6px past the edge.
 */
type Tail = 'left' | 'right';
type Point = readonly [number, number];

const TAIL_EDGE = 10;
const TAIL_HEIGHT = 18;
/** How far the tip reaches past the bubble's edge. */
const TAIL_REACH = 6;
/** The outside of the tail, from the bubble's edge down to the tip. */
const TAIL_CURVE = [[10, 6], [10, 12], [12.4, 16.3], [16, 18]] as const;

/**
 * The tail's outline, clockwise from the corner inside the bubble: as drawn with no inset, and pulled
 * in by the border along the curve and up from the bottom for the inner contour — the squircle's own
 * construction, a ring the border's width between the two. The curve's offset is not a cubic, so
 * both are traced as polylines; at 24 steps over 13px of curve that is indistinguishable from exact.
 */
const tailOutline = (() => {
  const cache = new Map<number, Point[]>();
  return (inset: number) => {
    const cached = cache.get(inset);
    if (cached) return cached;
    const [p0, p1, p2, p3] = TAIL_CURVE;
    const bottom = TAIL_HEIGHT - inset;
    const points: Point[] = [[0, 0], [TAIL_EDGE - inset, 0]];
    let previous: Point | null = null;
    const STEPS = 24;
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS;
      const u = 1 - t;
      const at = (k: 0 | 1) => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k];
      const slope = (k: 0 | 1) => 3 * u * u * (p1[k] - p0[k]) + 6 * u * t * (p2[k] - p1[k]) + 3 * t * t * (p3[k] - p2[k]);
      const dx = slope(0);
      const dy = slope(1);
      const length = Math.hypot(dx, dy) || 1;
      // Inwards: the tail lies to the left of the curve as it runs down to the tip.
      const point: Point = [at(0) - (dy / length) * inset, at(1) + (dx / length) * inset];
      if (point[1] >= bottom) {
        // Where the curve meets the bottom: the tip itself, or short of it for the inner contour.
        if (previous) {
          const k = (bottom - previous[1]) / (point[1] - previous[1]);
          points.push([previous[0] + k * (point[0] - previous[0]), bottom]);
        }
        break;
      }
      points.push(point);
      previous = point;
    }
    points.push([0, bottom]);
    cache.set(inset, points);
    return points;
  };
})();

const round = (value: number) => Math.round(value * 1000) / 1000;

/**
 * The tail as a contour on a `width` x `height` bubble, inset by `inset`, in the coordinates of a
 * path that is itself shifted by `shift` (the inner contour's, which sits at the border).
 */
function tailPath(tail: Tail, width: number, height: number, inset = 0, shift = 0) {
  const top = height - TAIL_HEIGHT - shift;
  let points = tailOutline(inset).map(([x, y]): Point => (
    tail === 'right' ? [width - TAIL_EDGE + x - shift, top + y] : [TAIL_EDGE - x - shift, top + y]
  ));
  if (tail === 'left') points = points.reverse();
  return `M${points.map(([x, y]) => `${round(x)} ${round(y)}`).join('L')}Z`;
}

/**
 * A squircle surface behind its parent's content: `fill`, then with `edge` a ring the width of the
 * parent's border, drawn as the outer shape and an inner one inset by the border — Lisse's own
 * answer to a CSS border thinning at a smooth corner. The ring is the border's colour laid over the
 * fill, as a CSS border is over its background. A chat bubble's `tail` is a second contour in each
 * of those shapes (see `Tail`), and keeps the corner it covers a circular arc.
 *
 * The parent must be positioned and a stacking context (the skin sits at `z-index: -1`), and should
 * drop its own background and border colour once the skin reports `data-ready`.
 */
export const SmoothSkin: React.FC<{ className: string; edge?: boolean; plain?: Corner; tail?: Tail }> = ({
  className,
  edge = false,
  plain,
  tail,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const fillRef = useRef<SVGPathElement>(null);
  const edgeRef = useRef<SVGPathElement>(null);
  const innerRef = useRef<SVGPathElement>(null);
  const arc = plain ?? (tail === 'left' ? 'bottomLeft' : tail === 'right' ? 'bottomRight' : undefined);

  useLayoutEffect(() => {
    const svg = svgRef.current;
    const host = svg?.parentElement;
    if (!svg || !host) return;
    // Written straight to the DOM rather than through state: a thread opening resizes its bubble on
    // every frame, and a re-render per frame would be work for nothing.
    return observeResize(host, (measured) => {
      if (!measured?.width || !measured.height) return;
      const { width, height } = measured;
      const style = getComputedStyle(host);
      const border = parseFloat(style.borderTopWidth) || 0;
      place(svg, width, height, border, tail);
      const outer = generatePath(width, height, cornersOf(style, 0, arc))
        + (tail ? tailPath(tail, width, height) : '');
      fillRef.current?.setAttribute('d', outer);
      if (edge && border > 0) {
        edgeRef.current?.setAttribute('d', outer);
        innerRef.current?.setAttribute(
          'd',
          generatePath(width - 2 * border, height - 2 * border, cornersOf(style, border, arc))
            + (tail ? tailPath(tail, width, height, border, border) : ''),
        );
        innerRef.current?.setAttribute('transform', `translate(${border} ${border})`);
      }
      svg.dataset.ready = '';
    });
  }, [edge, arc, tail]);

  return (
    <svg ref={svgRef} className={className} aria-hidden="true">
      <path ref={fillRef} data-part="fill" />
      {edge && <path ref={edgeRef} data-part="edge" />}
      {edge && <path ref={innerRef} data-part="fill" />}
    </svg>
  );
};

/**
 * Clips its parent to a squircle and redraws the parent's border on top, for an element whose
 * content has to follow the corner (a card with a picture across its top). The stroke is twice the
 * border and centred on the edge, so the clip keeps exactly the inner half — the border, on the
 * squircle; its width arrives as `--edge-stroke`. The parent should drop its own border colour once
 * this reports `data-ready`, and cannot show anything outside itself, a focus outline included.
 */
export const SmoothClip: React.FC<{ className: string }> = ({ className }) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const edgeRef = useRef<SVGPathElement>(null);

  useLayoutEffect(() => {
    const svg = svgRef.current;
    const host = svg?.parentElement;
    if (!svg || !host) return;
    const stop = observeResize(host, (measured) => {
      if (!measured?.width || !measured.height) return;
      const { width, height } = measured;
      const style = getComputedStyle(host);
      const border = parseFloat(style.borderTopWidth) || 0;
      const corners = cornersOf(style, 0);
      place(svg, width, height, border);
      host.style.clipPath = generateClipPath(width, height, corners);
      edgeRef.current?.setAttribute('d', generatePath(width, height, corners));
      // The stroke's width, for the host's CSS to use (and to widen into a focus ring).
      svg.style.setProperty('--edge-stroke', `${border * 2}px`);
      svg.dataset.ready = '';
    });
    return () => {
      stop();
      host.style.clipPath = '';
    };
  }, []);

  return (
    <svg ref={svgRef} className={className} aria-hidden="true">
      <path ref={edgeRef} data-part="edge" />
    </svg>
  );
};

/**
 * A print's squircles, for anything drawn at a known size with a rim around a face — a tile, a
 * card in a stack, a thumbnail: the 1px outline outside the rim, the rim, and the face inside it,
 * each pulled in from the one outside (radius less the inset, so the curves stay concentric).
 * Pure, so it runs on the server too and nothing has to be measured.
 */
export type PrintPaths = {
  width: number,
  height: number,
  rim: number,
  outline: string,
  rimPath: string,
  face: string,
  /** The face as a `clip-path`, for the picture that fills it. */
  faceClip: string,
};

export function printPaths(width: number, height: number, radius: number, rim: number): PrintPaths {
  const face = { radius: Math.max(0, radius - rim), smoothing: SMOOTHING };
  return {
    width,
    height,
    rim,
    outline: generatePath(width + 2, height + 2, { radius: radius + 1, smoothing: SMOOTHING }),
    rimPath: generatePath(width, height, { radius, smoothing: SMOOTHING }),
    face: generatePath(width - 2 * rim, height - 2 * rim, face),
    faceClip: generateClipPath(width - 2 * rim, height - 2 * rim, face),
  };
}

/**
 * The print's surface, behind its face: outline, rim and face, laid over the border box plus the
 * outline's 1px (it sits inside the rim's padding box, hence the negative offset), behind its
 * parent's content. The parent has to be positioned and a stacking context.
 *
 * Every print wears the same three colours unless its host says otherwise — the translucent
 * `--edge-ink` outline, the page's own ground as the rim, no face — so a host sets only what differs,
 * through `--print-outline`, `--print-rim` and `--print-face` on the skin or any ancestor.
 *
 * **`image` draws a picture on the face, inside this SVG, clipped by the face's own path.** A tile
 * whose face is an `<img>` clipped in CSS sat a fraction of a pixel off its rim wherever the line put
 * it at a fractional position: a replaced element is snapped to whole device pixels and the SVG
 * around it is not, so the rim came out thinner on one side than the other — the colour looked cut
 * off at the bottom. Drawn here, the picture and the rim share one coordinate system and cannot
 * part. For a small picture that fills the face; anything that has to load lazily, or carry an
 * alt, stays an `<img>`.
 */
export const PrintSkin: React.FC<{ className?: string; paths: PrintPaths; image?: string }> = ({
  className,
  paths,
  image,
}) => {
  const { width, height, rim } = paths;
  // An id for the face's clip, unique per skin. React's ids carry characters a `url(#…)` reference
  // is better off without.
  const clipId = `face${useId().replace(/[^\w-]/g, '')}`;
  return (
    <svg
      className={className}
      viewBox={`0 0 ${width + 2} ${height + 2}`}
      style={{
        position: 'absolute',
        zIndex: -1,
        overflow: 'visible',
        pointerEvents: 'none',
        left: -rim - 1,
        top: -rim - 1,
        width: width + 2,
        height: height + 2,
      }}
      aria-hidden="true"
    >
      <path d={paths.outline} data-part="outline" style={{ fill: 'var(--print-outline, var(--edge-ink))' }} />
      <path
        d={paths.rimPath}
        transform="translate(1 1)"
        data-part="rim"
        style={{ fill: 'var(--print-rim, var(--background-primary))' }}
      />
      <path
        d={paths.face}
        transform={`translate(${rim + 1} ${rim + 1})`}
        data-part="face"
        style={{ fill: 'var(--print-face, none)' }}
      />
      {image && (
        <>
          <clipPath id={clipId}>
            <path d={paths.face} />
          </clipPath>
          <image
            href={image}
            width={width - 2 * rim}
            height={height - 2 * rim}
            transform={`translate(${rim + 1} ${rim + 1})`}
            clipPath={`url(#${clipId})`}
            preserveAspectRatio="xMidYMid slice"
          />
        </>
      )}
    </svg>
  );
};

/**
 * The hairline at a print's picture edge, on the face's squircle where a CSS border would draw a
 * circular corner. A stroke twice the hairline's width, centred on the face's edge and clipped to the
 * face, leaves exactly the inner half on the squircle. The host places it and gives the stroke.
 */
export const PrintHairline: React.FC<{ className: string; paths: PrintPaths }> = ({ className, paths }) => (
  <svg
    className={className}
    viewBox={`0 0 ${paths.width - 2 * paths.rim} ${paths.height - 2 * paths.rim}`}
    style={{ clipPath: paths.faceClip }}
    aria-hidden="true"
  >
    <path d={paths.face} />
  </svg>
);

/** A 24px tile: radius 7 and a 1.5px rim, so a 21px face of radius 5.5. */
export const TILE = printPaths(24, 24, 7, 1.5);

export const TileSkin: React.FC<{ className: string; image?: string }> = ({ className, image }) => (
  <PrintSkin className={className} paths={TILE} image={image} />
);
