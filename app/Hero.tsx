import styles from "./Hero.module.css";
import profileStyles from "./ProfileHeader.module.css";
import Signature from "./Signature";
import About from "./About";
import { HeroCompanies, HeroMorph, HeroSlideshow, type HeroSlide } from "./HeroParts";
import { SIGNATURE } from "./lib/signature";
import type { ResolvedProfile } from "./lib/contentTypes";

/**
 * The home page's opening, above the conversation: the old portfolio's signature and introduction,
 * the companies, and the gallery as a carousel — air before the chat starts, which the page
 * had lost when the conversation became the whole of it.
 *
 * **The print is not here; it is in the header.** At the top of the page the header is only the
 * page switch and the CV on the right, and its avatar is drawn as the old print, large, in the
 * corner the hero starts from — so it reads as the hero's. Scrolling turns it into the capsule's
 * small round avatar, and the capsule forms around it (`HeroMorph`). Kept in the sticky header,
 * the print never has to be moved against the scroll, which is what makes the change smooth.
 *
 * The signature crosses the print's lower edge as it always did: it is laid out from the print's
 * position (`.hero`'s offset) and painted above the header. It fades as the page scrolls, since by
 * then the capsule says the name.
 */
const Hero: React.FC<{ profile: ResolvedProfile; slides: HeroSlide[] }> = ({ profile, slides }) => (
  <section className={styles.hero} aria-label="Introduction">
    <h1
      className={`${profileStyles.name} ${styles.name}`}
      data-hero-name=""
      style={{ '--signature-pad': `${SIGNATURE.pad}px` } as React.CSSProperties}
    >
      <Signature label={profile.displayName} />
    </h1>
    <div className={styles.about}>
      <About about={profile.about} />
    </div>
    <HeroCompanies companies={profile.companies} />
    <HeroSlideshow slides={slides} />
    <HeroMorph />
  </section>
);

export default Hero;
