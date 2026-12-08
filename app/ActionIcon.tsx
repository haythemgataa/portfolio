import DuotoneIcon, { type DuotoneMark } from "./DuotoneMark";

/**
 * The two marks on the tab bar's round buttons: a chat bubble for "send a message" and Read.cv's
 * logo for "download the CV". Phosphor's `ChatCircleDots` and `ReadCvLogo`, duotone, so they are
 * drawn by the same renderer and in the same family as every other mark here — see
 * `DuotoneMark.tsx` for why that is inline SVG and not a file. The CV mark was `FileArrowDown`; the
 * logo nods to the platform the site is built after (see the colophon), and the tooltip and the
 * accessible name are what say the press downloads.
 *
 * **These are on Phosphor's own 256 grid, where the rest of the set is 14 or 16**, and that is the
 * per-mark `box` doing exactly the job it exists for. The other families arrived as Figma exports
 * at their display size; these came straight from `@phosphor-icons/core@2.1.1`'s
 * `assets/duotone/*.svg`. A `viewBox` scales to the CSS box either way, and the stroke weight
 * agrees: Phosphor draws its outlines 16 units thick on 256, which is the 1px-on-16 the 16-grid
 * marks measure (the LinkedIn mark's outer edge at 1.5, its inner at 2.5).
 *
 * Both are fill-only — no `stroke`, no `fill-rule`, no clip — checked by the script that extracted
 * them, and the `d` strings below are that script's output rather than a transcription.
 */
const MESSAGE_MARK: DuotoneMark = {
  box: 256,
  bg: [
    'M224,128A96,96,0,0,1,79.93,211.11h0L42.54,223.58a8,8,0,0,1-10.12-10.12l12.47-37.39h0A96,96,0,1,1,224,128Z',
  ],
  fg: [
    'M128,24A104,104,0,0,0,36.18,176.88L24.83,210.93a16,16,0,0,0,20.24,20.24l34.05-11.35A104,104,0,1,0,128,24Zm0,192a87.87,87.87,0,0,1-44.06-11.81,8,8,0,0,0-4-1.08,7.85,7.85,0,0,0-2.53.42L40,216,52.47,178.6a8,8,0,0,0-.66-6.54A88,88,0,1,1,128,216Zm12-88a12,12,0,1,1-12-12A12,12,0,0,1,140,128Zm-44,0a12,12,0,1,1-12-12A12,12,0,0,1,96,128Zm88,0a12,12,0,1,1-12-12A12,12,0,0,1,184,128Z',
  ],
};

const CV_MARK: DuotoneMark = {
  box: 256,
  bg: [
    'M215.88,56.39l-29.75,169a8,8,0,0,1-9.27,6.49l-130.25-23a8,8,0,0,1-6.49-9.26l29.75-169a8,8,0,0,1,9.27-6.49l130.25,23A8,8,0,0,1,215.88,56.39Z',
  ],
  fg: [
    'M210.78,39.25l-130.25-23A16,16,0,0,0,62,29.23l-29.75,169a16,16,0,0,0,13,18.53l130.25,23h0a16,16,0,0,0,18.54-13l29.75-169A16,16,0,0,0,210.78,39.25ZM178.26,224h0L48,201,77.75,32,208,55ZM89.34,58.42a8,8,0,0,1,9.27-6.48l83,14.65a8,8,0,0,1-1.39,15.88,8.36,8.36,0,0,1-1.4-.12l-83-14.66A8,8,0,0,1,89.34,58.42ZM83.8,89.94a8,8,0,0,1,9.27-6.49l83,14.66A8,8,0,0,1,174.67,114a7.55,7.55,0,0,1-1.41-.13l-83-14.65A8,8,0,0,1,83.8,89.94Zm-5.55,31.51A8,8,0,0,1,87.52,115L129,122.29a8,8,0,0,1-1.38,15.88,8.27,8.27,0,0,1-1.4-.12l-41.5-7.33A8,8,0,0,1,78.25,121.45Z',
  ],
};

type IconProps = {
  /** Sized from CSS (`.actionIcon`), so no `width`/`height` attributes to keep in step. */
  className?: string,
};

export function MessageIcon({ className }: IconProps) {
  return <DuotoneIcon mark={MESSAGE_MARK} className={className} />;
}

export function CvIcon({ className }: IconProps) {
  return <DuotoneIcon mark={CV_MARK} className={className} />;
}
