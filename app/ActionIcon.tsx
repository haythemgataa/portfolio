import DuotoneIcon, { type DuotoneMark } from "./DuotoneMark";

/**
 * The two marks on the tab bar's round buttons: a chat bubble for "send a message" and a page with
 * a down arrow for "download the CV". Phosphor's `ChatCircleDots` and `FileArrowDown`, duotone, so
 * they are drawn by the same renderer and in the same family as every other mark here — see
 * `DuotoneMark.tsx` for why that is inline SVG and not a file.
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
    'M208,88H152V32Z',
  ],
  fg: [
    'M213.66,82.34l-56-56A8,8,0,0,0,152,24H56A16,16,0,0,0,40,40V216a16,16,0,0,0,16,16H200a16,16,0,0,0,16-16V88A8,8,0,0,0,213.66,82.34ZM160,51.31,188.69,80H160ZM200,216H56V40h88V88a8,8,0,0,0,8,8h48V216Zm-42.34-61.66a8,8,0,0,1,0,11.32l-24,24a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L120,164.69V120a8,8,0,0,1,16,0v44.69l10.34-10.35A8,8,0,0,1,157.66,154.34Z',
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
