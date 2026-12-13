import type { Nodes, Parent, PhrasingContent, Root, Text } from 'mdast';
import { iconTokenPattern } from './conversation';

/**
 * `[file.svg]` in a conversation message becomes a `<span data-chat-icon="file.svg">`, which the
 * conversation's renderer swaps for the pool image. It also keeps a pill's trailing punctuation on
 * its line — see `glue`.
 *
 * The same shape as `remarkInsertions`: only `text` nodes are rewritten, so a token inside inline
 * code stays literal, and the emitted node is an `emphasis` carrying `data.hName` because
 * mdast-util-to-hast only honours `hName` on a node type it already converts. It works inside a
 * link's text too — `[[logo.svg] InstaDeep](url)` parses as a link whose text is the literal
 * `[logo.svg] InstaDeep`, since an undefined `[logo.svg]` is not a reference — which is how a pill
 * gets its icon.
 */
export default function remarkChatIcons() {
  return (tree: Root) => {
    rewrite(tree);
  };
}

/** Punctuation that must not start a line: a comma, a colon or a full stop after a pill. */
const TRAILING = /^[,.:;!?)\]…]+/;

function rewrite(parent: Parent): void {
  const children: Nodes[] = [];
  for (const child of parent.children as Nodes[]) {
    if (child.type === 'text') {
      children.push(...split(child));
    } else {
      if ('children' in child) rewrite(child);
      children.push(child);
    }
  }
  const glued = glue(children);
  (parent as { children: Nodes[] }).children = glued;
  // A tile takes a little room before it, to balance the room after it — except at the very start of
  // a paragraph, where that room would read as an indent. Mark whatever leads one, so it can skip it.
  if (parent.type === 'paragraph' && glued[0] && glued[0].type !== 'text') {
    const lead = glued[0] as Nodes & { data?: { hProperties?: Record<string, unknown> } };
    lead.data = { ...lead.data, hProperties: { ...lead.data?.hProperties, dataLead: '' } };
  }
}

/**
 * A pill and a thumbnail are atomic inline boxes, and a line may break after one even when what
 * follows is a comma — so "…for [DeepPCB]: an AI platform" could leave the colon starting the next
 * line. A link or image followed by punctuation is wrapped with that punctuation in a
 * `<span data-chat-nowrap>`, which the renderer keeps on one line.
 */
function glue(children: Nodes[]): Nodes[] {
  const result: Nodes[] = [];
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const next = children[i + 1];
    const atomic = child.type === 'link' || child.type === 'image';
    const match = atomic && next?.type === 'text' ? TRAILING.exec(next.value) : null;
    if (!match) {
      result.push(child);
      continue;
    }
    result.push({
      type: 'emphasis',
      data: { hName: 'span', hProperties: { dataChatNowrap: '' } },
      children: [child as PhrasingContent, { type: 'text', value: match[0] }],
    });
    const rest = (next as Text).value.slice(match[0].length);
    if (rest) result.push({ type: 'text', value: rest });
    i++;
  }
  return result;
}

function split(node: Text): PhrasingContent[] {
  const parts: PhrasingContent[] = [];
  let last = 0;
  for (const match of node.value.matchAll(iconTokenPattern())) {
    const at = match.index ?? 0;
    if (at > last) parts.push({ type: 'text', value: node.value.slice(last, at) });
    parts.push({
      type: 'emphasis',
      data: { hName: 'span', hProperties: { dataChatIcon: match[1] } },
      children: [],
    });
    last = at + match[0].length;
  }
  if (last === 0) return [node];
  if (last < node.value.length) parts.push({ type: 'text', value: node.value.slice(last) });
  return parts;
}
