import type { Nodes, Parent, PhrasingContent, Root, Text } from 'mdast';

/**
 * `^[words]` in a case study's prose becomes an `<ins>`, which `Insertion.tsx` draws as an editor's
 * handwritten insertion: the words written above the line, a caret pointing down to where they go.
 *
 * The syntax is the proofreader's own mark — a caret means "insert here" — so the file still reads
 * as intended in any other markdown viewer, where it is left as the literal `^[in progress]`.
 *
 * It is an `<ins>` rather than a styled span because that is what the words are: text inserted into
 * a sentence. Copied, or read aloud, the sentence comes out whole ("This is the in progress story"),
 * where a picture of handwriting would leave a hole in it.
 *
 * A remark plugin, run only where `RichText` is given images (a case study), so nothing about the
 * CV's or the About's prose changes. It rewrites text nodes alone, which is what keeps a `^[` inside
 * inline code or a fence literal: those are `inlineCode` and `code` nodes, never `text`. The emitted
 * node is an `emphasis` carrying `data.hName`, because mdast-util-to-hast applies `hName` to any
 * node it already knows how to convert, and an unknown node type would come out as a `div`.
 */
export default function remarkInsertions() {
  return (tree: Root) => {
    rewrite(tree);
  };
}

const INSERTION = /\^\[([^\]\n]+)\]/g;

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
  (parent as { children: Nodes[] }).children = children;
}

function split(node: Text): PhrasingContent[] {
  const parts: PhrasingContent[] = [];
  let last = 0;
  for (const match of node.value.matchAll(INSERTION)) {
    const at = match.index ?? 0;
    if (at > last) parts.push({ type: 'text', value: node.value.slice(last, at) });
    parts.push({
      type: 'emphasis',
      data: { hName: 'ins' },
      children: [{ type: 'text', value: match[1].trim() }],
    });
    last = at + match[0].length;
  }
  if (last === 0) return [node];
  if (last < node.value.length) parts.push({ type: 'text', value: node.value.slice(last) });
  return parts;
}
