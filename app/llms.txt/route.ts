import { llmsTxt } from '../lib/agentReadable';
import { chromeAssetUrlIfPresent } from '../lib/chromeAsset';
import { loadProfileData } from '../lib/contentLoader';
import { markdownImages } from '../lib/contentTypes';
import { loadConversation, readConversationFile } from '../lib/conversationLoader';
import { hasGalleryItems } from '../lib/galleryLoader';

/**
 * /llms.txt — who this is, their work with direct links, the home page's conversation, and how to
 * reach them, as plain markdown for language models. What goes in it, and why every word is derived
 * from the content rather than written here, is in `lib/agentReadable.ts`.
 *
 * **A route handler, and neither of the two obvious alternatives.** A file in `public/` would be a
 * second copy of the CV. A file written after the export by `npm run build` would never ship:
 * Cloudflare's build command is `npx next build`, which runs no npm lifecycle script — the way an
 * `X-Robots-Tag` injection once reached no deploy at all. `next build` itself writes this
 * handler's response to `out/llms.txt`.
 *
 * Required by `output: 'export'`, like `robots.ts` and `sitemap.ts`: the exporter refuses a
 * handler that has not committed to being static.
 */
export const dynamic = 'force-static';

export async function GET() {
  const [cv, showGallery, conversation, markdown] = await Promise.all([
    loadProfileData(),
    hasGalleryItems(),
    loadConversation(),
    readConversationFile(),
  ]);
  // The first alt a file is written with names it; a picture shown twice keeps one name.
  const alts: Record<string, string> = {};
  for (const { alt, file } of markdownImages(markdown ?? '')) alts[file] ??= alt;

  // This header only reaches `next dev`. The export keeps the body and drops the headers, and
  // Cloudflare Pages types the file by its extension — `text/plain; charset=utf-8` for `.txt`,
  // which is how the live robots.txt is already served.
  const body = llmsTxt(cv, {
    showGallery,
    cvUrl: chromeAssetUrlIfPresent('cv.pdf'),
    messages: conversation.messages,
    media: conversation.media,
    alts,
  });
  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
