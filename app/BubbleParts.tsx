import styles from "./Conversation.module.css";
import { SmoothSkin } from "./smoothCorners";

/*
 * The two pieces of a chat bubble that are drawn the same wherever a bubble is: the home page's
 * conversation and the 404's. In a module of their own so the 404 can draw them without importing
 * `Conversation.tsx`, which would bring the whole conversation's script with it — markdown, the
 * lightbox, the composer — for two small SVGs.
 */

/** My dots while a reply is being written: a bubble of my own, three dots and my side's tail. */
export const TypingDots: React.FC<React.HTMLAttributes<HTMLSpanElement>> = ({ className, ...rest }) => (
  <span className={className ? `${styles.typing} ${className}` : styles.typing} {...rest}>
    <SmoothSkin className={styles.skin} edge tail="left" />
    <span /><span /><span />
    <BubbleTail side="received" />
  </span>
);

/**
 * The tail on a bubble's bottom corner, the same shape on both sides, mirrored — as it shows before
 * the bubble's skin has measured itself, and with no script. Once the skin is drawn it draws the tail
 * too, in its own coordinates (see `Tail` in smoothCorners.tsx), and this one steps aside: as a box
 * of its own it was snapped to the device pixels apart from the skin, and its bottom edge could land
 * a pixel off the bubble's.
 *
 * An SVG laid over the corner rather than the two-pseudo-element trick, which carves the curve with
 * a patch of the page's colour and would show over the dot texture. Its square half sits inside the
 * bubble, which is why each bubble's corner radius under it is kept below the tail's 10px.
 *
 * It carries the bubble's border round the curve, so it is two paths: the fill covers the corner —
 * the bubble's own border there included — and a stroke redraws that border along the tail's
 * outside, half a pixel in so it lands on the bubble's 1px border where the two meet.
 */
export const BubbleTail: React.FC<{ side: 'sent' | 'received'; className?: string }> = ({ side, className }) => (
  side === 'sent' ? (
    <svg className={className ? `${styles.tail} ${className}` : styles.tail} viewBox="0 0 16 18" aria-hidden="true">
      <path className={styles.tailFill} d="M0 0H10V6C10 12 12.4 16.3 16 18H0Z" />
      <path className={styles.tailStroke} d="M9.5 0V6C9.5 12 11.8 16 15.3 17.5H0" />
    </svg>
  ) : (
    <svg className={className ? `${styles.tailReceived} ${className}` : styles.tailReceived} viewBox="0 0 16 18" aria-hidden="true">
      <path className={styles.tailFill} d="M16 0H6V6C6 12 3.6 16.3 0 18H16Z" />
      <path className={styles.tailStroke} d="M6.5 0V6C6.5 12 4.2 16 0.7 17.5H16" />
    </svg>
  )
);
