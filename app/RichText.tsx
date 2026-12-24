import { Children, isValidElement, memo } from "react";
import Markdown from 'react-markdown';
import type { Element } from 'hast';
import ChatThread from "./ChatThread";
import Insertion from "./Insertion";
import ProseImage, { ProseImageGroup } from "./ProseImage";
import { parseChat } from "./lib/chatBlock";
import remarkInsertions from "./lib/remarkInsertions";
import type { ResolvedMedia } from "./lib/contentTypes";

type Components = Partial<{
  [TagName in keyof React.JSX.IntrinsicElements]: React.FunctionComponent<React.JSX.IntrinsicElements[TagName]>
}>;

type RichTextProps = {
  text: string,
  /**
   * Pool media, keyed by the filename a `![alt](filename.webp)` in the text names.
   *
   * Plain data rather than a component override, and that is forced rather than chosen: a server
   * component cannot hand a *function* across the boundary to a client one, and `RichText` is
   * rendered from both sides. So the caller resolves the filenames — which is where the registry
   * and the warning belong anyway — and `ProseImage` owns the markup.
   *
   * Omitted where prose carries no images, which is everywhere but a case study today. Without it
   * an `![...]()` falls through to react-markdown's plain `<img>`.
   */
  images?: Record<string, ResolvedMedia>,
  /**
   * Draws the text's `**bold**`, for About, whose opening claim thickens into it (`Embolden`).
   * A component is fine to pass here where `images` could not be one: About is a server component,
   * so this never crosses to the client. Every other caller gets a plain `<strong>`.
   */
  strong?: Components['strong'],
};

const Link: React.FC<React.JSX.IntrinsicElements['a']> = memo(({ href, children }) => {
  return <a href={href} target='_blank'>{children}</a>;
});
Link.displayName = 'Link';

const baseComponents: Components = {
  a: Link,
};

/** Syntax only a case study's prose takes — `^[words]` (`lib/remarkInsertions.ts`). */
const caseStudyPlugins = [remarkInsertions];

const RichText: React.FC<RichTextProps> = ({
  text,
  images,
  strong,
}) => {
  // Rebuilt per render only when there are images to resolve, so every other caller keeps the
  // module-level constant and the memoised `Link` with it.
  let components: Components = baseComponents;
  if (images) {
    const Image: Components['img'] = ({ src, alt, title }) => {
      const media = typeof src === 'string' ? images[src] : undefined;
      if (!media) {
        // The author's own src, left exactly as written so a bad reference fails visibly.
        // Rendering nothing would make a typo look like a feature that silently does not
        // work — the call `resolveHeading` already makes for an unresolved `[token]`.
        // eslint-disable-next-line @next/next/no-img-element -- see above
        return <img src={src} alt={alt ?? ''} title={title} />;
      }
      return <ProseImage media={media} alt={alt ?? ''} title={title} />;
    };

    components = {
      ...baseComponents,
      // A paragraph that is only images is unwrapped, so no figure is nested inside a `<p>` it
      // cannot legally live in — see `imageRun`. Two or more become one group, which is the
      // authoring syntax for one: consecutive `![…]()` lines with no blank line between them.
      // Every other paragraph is untouched, which keeps an image used *inline* in a sentence
      // working.
      p: ({ children }) => {
        const run = imageRun(children, Image!);
        if (run === null) return <p>{children}</p>;
        const items = run.map(({ src, alt, title }) => ({
          media: typeof src === 'string' ? images[src] : undefined,
          alt: alt ?? '',
          title,
        }));
        // A group with an unresolved reference falls back to the pictures one by one, so the bad
        // one still shows as the author's own broken `<img>` rather than vanishing from a set.
        if (items.length < 2 || items.some((item) => !item.media)) return <>{children}</>;
        return <ProseImageGroup items={items as React.ComponentProps<typeof ProseImageGroup>['items']} />;
      },
      img: Image,
      // A ```chat fence becomes a drawn conversation (`lib/chatBlock.ts`). The override is on
      // `pre`, not `code`: a fence is `<pre><code>`, and a `<figure>` swapped in for the `code`
      // would sit inside a `<pre>` it cannot legally live in — the `<p><figure>` hydration failure
      // `isLoneImage` documents, in a new place. Read off the syntax tree (`node`), never off the
      // rendered children, whose element type is whatever override happens to be registered.
      pre: (props) => {
        const source = chatSource((props as { node?: Element }).node);
        return source === null
          ? <pre>{props.children}</pre>
          : <ChatThread messages={parseChat(source)} images={images} />;
      },
      // `^[words]`, which `remarkInsertions` turned into an `<ins>`.
      ins: ({ children }) => <Insertion>{children}</Insertion>,
    };
  }

  if (strong) components = { ...components, strong };

  return (
    <Markdown components={components as any} remarkPlugins={images ? caseStudyPlugins : undefined}>
      {text}
    </Markdown>
  )
}

type ImageProps = { src?: unknown, alt?: string, title?: string };

/**
 * The images a paragraph holds, if it holds nothing else — or null for any paragraph with text.
 *
 * **A markdown image on its own line is still a paragraph**, so react-markdown emits
 * `<p><img></p>` — and a `<figure>` is flow content, which cannot legally be a descendant of `<p>`.
 * The parser then closes the paragraph early and hoists the figure out, so the DOM the browser
 * builds does not match the one React rendered: nine invalid `<p><figure>` pairs in the export and
 * a hydration failure that made React throw away the server HTML and re-render the whole page.
 *
 * Caught only because the dev overlay counts these; nothing about the page *looked* wrong, because
 * the browser's recovery happens to put the figure in a sensible place.
 *
 * Whitespace-only text nodes are ignored: markdown leaves them around an image inside a paragraph
 * and they would otherwise make a lone image look like mixed content — or, between the images of a
 * group, the line breaks that separate them.
 */
function imageRun(
  children: React.ReactNode,
  imageComponent: React.ElementType,
): ImageProps[] | null {
  const real = Children.toArray(children).filter(
    (child) => typeof child !== 'string' || child.trim() !== ''
  );
  if (real.length === 0) return null;
  // Compared against the override itself, not against `ProseImage` or the string `'img'`.
  // react-markdown builds the tree from the `components` map, so the child of a `<p>` is an
  // element whose `type` *is* the function below — never the component it happens to return.
  // Getting that wrong is silent: the test simply never matches and the nesting stays broken.
  const props: ImageProps[] = [];
  for (const child of real) {
    if (!isValidElement(child) || child.type !== imageComponent) return null;
    props.push(child.props as ImageProps);
  }
  return props;
}

/** The text of a `<pre>` whose code block is tagged `chat`, or null for any other `<pre>`. */
function chatSource(pre: Element | undefined): string | null {
  const code = pre?.children.find((child): child is Element => child.type === 'element');
  if (!code || code.tagName !== 'code') return null;
  const classes = code.properties?.className;
  if (!Array.isArray(classes) || !classes.includes('language-chat')) return null;
  return code.children.map((child) => (child.type === 'text' ? child.value : '')).join('');
}

export default RichText;
