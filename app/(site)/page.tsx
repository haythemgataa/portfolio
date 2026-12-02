import type { Metadata } from "next";
import Profile from "../Profile";
import { personJsonLd } from "../lib/agentReadable";
import { loadProfileData } from "../lib/contentLoader";

// Title and description are inherited from the root layout, which already names the CV. The
// canonical has to be declared per route rather than there — see the note in `layout.tsx`.
export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

export default async function Home() {
  const cv = await loadProfileData();

  return (
    <>
      {/* Who this page is about, said in words for software that reads the HTML: the name is
          drawn, and the contact row's marks are just marks. See `agentReadable.ts`.

          Rendered by this server component, so it is in the HTML whether or not the reader runs
          JavaScript, and on `/` only — the layout would hand it to `/gallery` as well. Not
          inside `Profile`, which is a client component: the serialiser would then ship to every
          browser for a block only the HTML needs. It changes nothing on screen: a script is
          `display: none`, and one typed as data is never run. React knows that too — it
          exempts data blocks from the warning it gives a script rendered on the client, which
          a navigation back to `/` does. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: personJsonLd(cv) }}
      />
      <Profile cv={cv} />
    </>
  );
}
