/**
 * Release notes are untrusted Markdown. They are reduced to plain-text blocks (no HTML, no links, no
 * images) which the UI renders as ordinary React text.
 */
export interface NoteBlock {
  kind: 'heading' | 'item' | 'text';
  text: string;
}

const MAX_BLOCKS = 200;

function plain(line: string): string {
  return line
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<\/?[a-zA-Z][^<>]*>/g, '')
    .replace(/(\*\*|__|`)/g, '')
    .trim();
}

export function parseNotes(markdown: string): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  for (const raw of markdown.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    if (blocks.length >= MAX_BLOCKS) break;
    const heading = /^\s*#{1,6}\s+(.*)$/.exec(raw);
    const item = /^\s*(?:[-*+]|\d+\.)\s+(.*)$/.exec(raw);
    const text = plain(heading?.[1] ?? item?.[1] ?? raw);
    if (!text || /^[-=*_`]{3,}/.test(text)) continue;
    blocks.push({ kind: heading ? 'heading' : item ? 'item' : 'text', text });
  }
  return blocks;
}
