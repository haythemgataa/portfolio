import styles from "./Embolden.module.css";

/**
 * About's bold phrase, which starts at the weight of the sentence around it and thickens into the
 * emphasis a letter at a time, as the signature above it finishes writing.
 *
 * **The words stay ordinary text, and the letters that move are a drawing over them** — the
 * signature's arrangement, for its reasons. Each word is one unbroken text node, set in the bold it
 * ends in, so what is selected, copied, searched and read aloud is the phrase rather than its
 * letters; a phrase split into a span per letter is one some screen readers spell out.
 * The drawn letters are generated content inside an `aria-hidden` box, so they are in no text at all.
 *
 * It is also what keeps the paragraph still. A letter gets wider as it gets heavier, so animating the
 * words themselves would push the rest of the line along and, at some widths, move a word to the
 * next one. The words underneath hold the finished width from the first frame.
 *
 * Per word rather than per phrase, so the drawing stays on its word wherever the line breaks.
 */
const Embolden: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  // Anything but plain text — a link or an icon inside the bold — is left as it is.
  if (typeof children !== 'string') return <strong>{children}</strong>;

  // The words and the spaces between them, each with where it starts in the phrase. The stagger is
  // counted from there rather than per word, so it crosses the phrase at one speed.
  const parts = [...children.matchAll(/\s+|\S+/g)];

  return (
    <strong className={styles.phrase}>
      {parts.map(({ 0: part, index }) =>
        part.trim() === '' ? part : (
          <span key={index} className={styles.word}>
            <span className={styles.letters} aria-hidden="true">
              {[...part].map((letter, i) => (
                <span
                  key={i}
                  className={styles.letter}
                  data-letter={letter}
                  style={{ '--i': index + i } as React.CSSProperties}
                />
              ))}
            </span>
            {part}
          </span>
        )
      )}
    </strong>
  );
};

export default Embolden;
