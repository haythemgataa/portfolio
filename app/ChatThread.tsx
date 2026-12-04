import styles from "./ChatThread.module.css";
import { cloudflareImageUrl } from "./lib/cloudflareImage";
import type { ChatMessage } from "./lib/chatBlock";
import type { ResolvedMedia } from "./lib/contentTypes";

/** The avatar's CSS box. The Cloudflare request and the stylesheet both derive from it. */
const AVATAR_SIZE = 36;

/**
 * A ```` ```chat ```` fence from a case study, drawn as the conversation it quotes — see
 * `lib/chatBlock.ts` for the syntax and for why it is not a screenshot.
 *
 * It borrows a chat client's anatomy (a rounded-square avatar, a bold name over the message, a
 * reaction pill) and nothing of its branding, in the page's own typeface and tokens, so it reads
 * as the conversation rather than as a picture of an app — and follows the theme for free.
 *
 * Static markup with no client code: it renders inside `RichText` on the server, so a case study
 * page still ships none of it as JavaScript.
 */
const ChatThread: React.FC<{
  messages: ChatMessage[],
  /** The page's resolved pool media, which holds the avatars too (`caseStudyImageFiles`). */
  images: Record<string, ResolvedMedia>,
}> = ({ messages, images }) => (
  <figure className={styles.thread} aria-label="Chat">
    <ol className={styles.messages}>
      {messages.map((message, i) => {
        const avatar = message.avatar ? images[message.avatar] : undefined;
        return (
          <li key={i} className={styles.message}>
            {avatar ? (
              // A fixed 36px box through the site's own Cloudflare helper, like every image here.
              // eslint-disable-next-line @next/next/no-img-element -- next/image adds nothing to it
              <img
                className={styles.avatar}
                src={cloudflareImageUrl(avatar.url, { width: AVATAR_SIZE, height: AVATAR_SIZE, fit: 'cover' })}
                width={AVATAR_SIZE}
                height={AVATAR_SIZE}
                alt=""
                draggable={false}
              />
            ) : (
              <span className={`${styles.avatar} ${styles.initial}`} aria-hidden="true">
                {message.name.slice(0, 1)}
              </span>
            )}
            <div className={styles.content}>
              <strong className={styles.name}>{message.name}</strong>
              {message.lines.map((line, j) => (
                <p key={j} className={styles.text}>{line}</p>
              ))}
              {message.reactions.length ? (
                <ul className={styles.reactions}>
                  {message.reactions.map((reaction) => (
                    <li
                      key={reaction.emoji}
                      className={styles.reaction}
                      aria-label={`${reaction.count} ${reaction.emoji} reaction${reaction.count === 1 ? '' : 's'}`}
                    >
                      <span className={styles.emoji} aria-hidden="true">{reaction.emoji}</span>
                      <span aria-hidden="true">{reaction.count}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  </figure>
);

export default ChatThread;
