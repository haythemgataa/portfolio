import type { Metadata } from "next";
import Conversation from "../Conversation";
import { drawMessages } from "../ConversationText";
import Hero from "../Hero";
import { personJsonLd } from "../lib/agentReadable";
import { loadProfileData } from "../lib/contentLoader";
import { loadConversation } from "../lib/conversationLoader";
import { loadGalleryItems } from "../lib/galleryLoader";
import { isAddressContact } from "../lib/contentTypes";

// Title and description are inherited from the root layout, which names the person and the role. The
// canonical has to be declared per route rather than there — see the note in `layout.tsx`.
export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

export default async function Home() {
  const [cv, conversation, gallery] = await Promise.all([loadProfileData(), loadConversation(), loadGalleryItems()]);
  // The opening's carousel is the gallery's pictures, in its order: each one's URL and shape. Videos
  // are left out — a poster standing still in a row of pictures reads as a picture that will not
  // load. Only what the carousel draws crosses to the client, not captions or tags.
  const slides = gallery.flatMap((item) => (item.type === 'image'
    ? [{ id: item.id, url: item.url, width: item.width, height: item.height }]
    : []));

  return (
    <>
      {/* Who this page is about, said in words for software that reads the HTML: the name is
          drawn, and the contact row's marks are just marks. See `agentReadable.ts`.

          Rendered by this server component, so it is in the HTML whether or not the reader runs
          JavaScript, and on `/` only — the layout would hand it to `/gallery` as well. Not
          inside `Conversation`, which is a client component: the serialiser would then ship to every
          browser for a block only the HTML needs. It changes nothing on screen: a script is
          `display: none`, and one typed as data is never run. React knows that too — it
          exempts data blocks from the warning it gives a script rendered on the client, which
          a navigation back to `/` does. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: personJsonLd(cv) }}
      />
      <Hero profile={cv.profile} slides={slides} />
      <Conversation
        // Each message's markdown is rendered here, on the server: see `ConversationText.tsx`.
        conversation={{ ...conversation, messages: drawMessages(conversation.messages) }}
        contactEmail={cv.contact.items.find(isAddressContact)?.handle}
        photoUrl={cv.profile.profilePhoto}
        name={cv.profile.displayName.split(/\s+/)[0] || cv.profile.displayName}
      />
    </>
  );
}
