import Link from "next/link";
import Arrow12 from "../../Arrow12";
import ArrowRight12 from "../../ArrowRight12";
import { ProseImageViewer } from "../../ProseImage";
import RichText from "../../RichText";
import SectionNumber from "../../SectionNumber";
import cards from "../../CaseStudies.module.css";
import glow from "../../EdgeGlow.module.css";
import layout from "../../layout.module.css";
import profile from "../../Profile.module.css";
import styles from "./CaseStudy.module.css";
import type { CaseStudyDoc } from "../../lib/caseStudyDoc";
import { FALLBACK_FOLDER_COLOR } from "../../lib/resolveContent";
import type { ResolvedCaseStudy, ResolvedMedia } from "../../lib/contentTypes";

/**
 * A case study, rendered as the CV is: a title block, then numbered sections with sticky titles.
 *
 * **The section chrome is the CV's own, imported rather than restated** — `Profile.module.css`'s
 * `.profileSection` and `.sectionHeader`, and `SectionNumber` itself. That is the same reuse the
 * Studio's canvas makes, and for the same reason: these are the site's section titles, so they
 * should be *the* section titles. It buys the sticky handover for free too, which depends on the
 * section box using `padding-bottom` rather than a margin so consecutive boxes touch.
 *
 * The ordinal is derived from position, never from the markdown. The draft numbers its own
 * headings ("## 1. Board Viewer…") because it was written as one flat document; `parseCaseStudy`
 * strips that, so there is no way for the printed numeral and an authored one to disagree.
 */

type CaseStudyProps = {
  study: ResolvedCaseStudy,
  doc: CaseStudyDoc,
  /** Pool media for the `![alt](file)` references in the prose, keyed by filename. */
  images: Record<string, ResolvedMedia>,
};

const CaseStudy: React.FC<CaseStudyProps> = ({ study, doc, images }) => (
  /* The viewer is a client boundary wrapping server-rendered children — the supported shape, and
     what keeps `RichText` and this component on the server. See `ProseImage.tsx`. */
  <ProseImageViewer>
    {/* `display: contents`, so it adds no box and nothing about the layout or the sticky sections
        changes; it exists to hand `--study-color` down to the prose, where an insertion mark
        (`Insertion.tsx`) draws in it. A custom property inherits through the DOM, boxes or not. */}
    <div
      className={styles.study}
      style={study.color !== FALLBACK_FOLDER_COLOR
        ? { '--study-color': study.color } as React.CSSProperties
        : undefined}
    >
    {/* The page glow, in the study's colour, fading in from the site's own on load. It is here
        rather than in `(study)/layout.tsx` because a layout is not told which study it wraps.
        The brand layer is skipped for a study with no valid colour of its own: the fallback is the
        page's ink, and a glow in the ink would be a grey smudge where the site's sweep is the
        better default. See `.topGradientBrand`. */}
    <div className={layout.topGradient} aria-hidden="true">
      <div className={layout.topGradientBand}>
        {study.color !== FALLBACK_FOLDER_COLOR ? (
          <div
            className={`${layout.topGradientBrand} ${layout.topGradientArrive}`}
            style={{ '--glow-brand': study.color } as React.CSSProperties}
          />
        ) : null}
      </div>
    </div>

    <header className={styles.head}>
      {/* Above the title, which is where a way out belongs: it is the first thing in the reading
          order and the first thing Tab reaches, so it is answerable before the document starts.

          `next/link` rather than the plain `<a>` the 404 needs. That page *replaces* the root
          layout and so has no app tree for the router to reconcile into; this route has one — it
          simply has a different root layout, which Next handles by doing a full page load. The
          arrow is `ArrowRight12` mirrored in CSS rather than a second path: see `.backArrow`. */}
      <Link href="/" className={styles.back}>
        <span className={styles.backArrow} aria-hidden="true"><ArrowRight12 /></span>
        Back
      </Link>

      <div className={styles.titleRow}>
        {/* The study's mark, in the study's own colour. Only rendered when there is one — the
            title takes the whole row otherwise, rather than leaving an empty square. */}
        {study.logoUrl ? <Badge study={study} /> : null}
        {/* The title and the subtitle as one block beside the mark: the arrangement the CV's
            item icon and the folder card both use, so the card the reader pressed and the page
            it opens name the study the same way. */}
        <div className={styles.titleText}>
          {/* The page's only `h1`. `ProfileHeader`'s is not rendered on this route, so there is
              nothing here for it to compete with. */}
          <h1 className={styles.title}>{study.title}</h1>
          {study.subtitle ? <p className={styles.subtitle}>{study.subtitle}</p> : null}
        </div>
      </div>
    </header>

    {/* Anything between the `h1` and the first `h2`, which is usually nothing. It is also what
        catches a study written as one stretch of prose with no `##` headings at all: the route is
        derived from the directory rather than from the document, so such a file has to render
        rather than come out blank. */}
    {doc.intro ? (
      <div className={styles.intro}>
        <RichText text={doc.intro} images={images} />
      </div>
    ) : null}

    {doc.sections.map((section, index) => (
      // Index keys: the list is derived from the markdown and rebuilt whenever the file changes,
      // so there is no identity to preserve across renders — the same call `headingSegments`
      // makes in `Profile.tsx`.
      <section key={index} className={profile.profileSection}>
        <div className={profile.sectionHeader}>
          {/* In the study's colour, as the badge and the glow are. A study on the fallback ink
              keeps the numeral's own orange rather than turning it into a second heading. */}
          <SectionNumber
            index={index}
            color={study.color !== FALLBACK_FOLDER_COLOR ? study.color : undefined}
          />
          <h2>{section.label}</h2>
        </div>
        <div className={styles.body}>
          <RichText text={section.body} images={images} />
        </div>
      </section>
    ))}

    {study.demo ? <DemoSection study={study} demo={study.demo} index={doc.sections.length} /> : null}
    </div>
  </ProseImageViewer>
);

/** The study's mark on a tile of its own colour. See `.badge` for why it is two boxes. */
const Badge: React.FC<{ study: ResolvedCaseStudy }> = ({ study }) => (
  <span
    className={styles.badge}
    aria-hidden="true"
    style={{
      '--badge-color': study.color,
      '--logo-url': `url("${study.logoUrl}")`,
    } as React.CSSProperties}
  />
);

/**
 * The live demo, as the document's last numbered section — after the full write-up, or after the
 * short version a `<!-- draft -->` marker leaves showing, so it closes the page either way and its
 * ordinal simply continues the markdown's.
 *
 * The link is the CV's case study card, imported from `CaseStudies.module.css` rather than
 * restated: a raised control on the page's ground, the same object a reader pressed to get here,
 * lit at the edge like every other hairline. It reads as a link preview — the study's mark, the
 * host it opens, the CV's ↗ — and `demo.note` underneath, which is where "desktop only" goes so it
 * is read before the press rather than discovered after it.
 *
 * The section's label is chrome, like "Back": it names what the section is for, and the authored
 * part is the note.
 */
const DemoSection: React.FC<{
  study: ResolvedCaseStudy,
  demo: NonNullable<ResolvedCaseStudy['demo']>,
  index: number,
}> = ({ study, demo, index }) => (
  <section className={profile.profileSection}>
    <div className={profile.sectionHeader}>
      <SectionNumber
        index={index}
        color={study.color !== FALLBACK_FOLDER_COLOR ? study.color : undefined}
      />
      <h2>Try the demo</h2>
    </div>
    {/* `.demo`, not `.body`: `.body a` paints prose links blue and would win over the card's own
        ink, being the more specific rule. */}
    <div className={styles.demo}>
      <a className={`${cards.card} ${glow.ring} ${glow.onBorder}`} href={demo.url} target="_blank">
        {study.logoUrl ? <Badge study={study} /> : null}
        <span className={cards.text}>
          <span className={cards.title}>
            {new URL(demo.url).host}
            <span className={profile.linkArrow}>&#xfeff;<Arrow12 /></span>
          </span>
          {demo.note ? <span className={cards.subtitle}>{demo.note}</span> : null}
        </span>
      </a>
    </div>
  </section>
);

export default CaseStudy;
