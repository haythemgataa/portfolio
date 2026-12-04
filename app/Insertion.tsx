import styles from "./Insertion.module.css";

/**
 * An editor's insertion mark: the inserted words handwritten above the line, and a caret drawn
 * down into the gap where they belong. Rendered for `^[words]` in a case study (see
 * `lib/remarkInsertions.ts`), as the `<ins>` that syntax produces.
 *
 * The `<ins>` is a zero-size box at the insertion point, and both marks hang off it absolutely, so
 * the sentence lays out exactly as if the words were not there — the line keeps its height, its
 * wrapping and its spacing — while the words are still in the DOM, in reading order, for copying
 * and for a screen reader. Nothing here moves a glyph of the prose around it.
 *
 * The caret is a path rather than a glyph: a font's `^` or `⌄` is a typeset character, and the
 * point of the mark is that it was drawn by hand, in the same pen as the words.
 */
const Insertion: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <ins className={styles.insertion}>
    {/* Two spans: the outer one is a zero-size inline-block (it stays inline, so text extraction
        keeps the sentence on one line), the inner one carries the transform, whose percentages
        need a box as wide as the words. */}
    <span className={styles.words}><span className={styles.ink}>{children}</span></span>
    <svg className={styles.caret} viewBox="0 0 14 10" aria-hidden="true">
      <path d="M1.4 1.6C3.4 3.5 5.3 5.9 6.9 8.5 8.6 5.6 10.4 3.4 12.7 1.2" />
    </svg>
  </ins>
);

export default Insertion;
