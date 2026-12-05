import styles from "./DetailsToggle.module.css";

type DetailsToggleProps = {
  open: boolean,
  onToggle: () => void,
  /** The Studio's canvas cancels the press so it does not also select the section. */
  onMouseDown?: React.MouseEventHandler<HTMLButtonElement>,
};

/**
 * The Show/Hide Details control in every CV section header, shared by the site and the Studio's
 * canvas rather than restated in each — the canvas used to carry its own copy of the markup, and
 * a control with a per-letter animation is exactly the kind of thing two copies drift on.
 *
 * Two things move on a press, and they are the same gesture: the verb rolls to the other one, a
 * letter at a time, and the mark turns from + to −. Both words and both bars are mounted at all
 * times, because an element that does not exist yet has nothing to animate from — the contact
 * row's copy/check and the lightbox's close cross make the same choice.
 *
 * Everything inside is `aria-hidden`. The button's name is the `aria-label`, which says "in every
 * section" because every section's copy drives the one piece of state — and the label renames
 * itself instead of carrying `aria-pressed`, which would make a screen reader say both.
 */
export default function DetailsToggle({ open, onToggle, onMouseDown }: DetailsToggleProps) {
  return (
    <button
      type="button"
      className={styles.detailsToggle}
      data-open={open}
      onClick={onToggle}
      onMouseDown={onMouseDown}
      aria-label={`${open ? "Hide" : "Show"} details in every section`}
    >
      <span className={styles.label} aria-hidden="true">
        <span className={styles.verb}>
          <Word text="Show" className={styles.show} />
          <Word text="Hide" className={styles.hide} />
        </span>{" "}
        Details
      </span>
      <span className={styles.mark} aria-hidden="true">
        <span className={styles.bar} />
        <span className={`${styles.bar} ${styles.barTurn}`} />
      </span>
    </button>
  );
}

/** One word, one span per letter, each carrying its position for the stagger. */
function Word({ text, className }: { text: string, className: string }) {
  return (
    <span className={`${styles.word} ${className}`}>
      {[...text].map((char, i) => (
        <span key={i} className={styles.char} style={{ "--i": i } as React.CSSProperties}>
          {char}
        </span>
      ))}
    </span>
  );
}
