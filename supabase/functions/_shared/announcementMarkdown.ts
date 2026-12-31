/** Small, data-only markdown parser shared by the app and the announcement sender. Never produces HTML. */
export interface MarkdownRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  path?: string;
}

export function announcementMarkdownLink(url: string): string | null {
  const t = url.trim();
  if (/[\\\s]/.test(t)) return null;
  if (t.startsWith('/')) {
    if (t.startsWith('//')) return null;
    return /^\/[A-Za-z0-9/_?=&.%#~+,:@!-]*$/.test(t) ? t : null;
  }
  const m = /^(?:https:\/\/)?(?:www\.)?rhomeapp\.io(\/[A-Za-z0-9/_?=&.%#~+,:@!-]*|\?[A-Za-z0-9/_?=&.%#~+,:@!-]*|#[A-Za-z0-9/_?=&.%#~+,:@!-]*)?$/i.exec(t);
  if (!m) return null;
  const rest = m[1] || '/';
  return rest.startsWith('/') ? rest : '/' + rest;
}

type Style = { bold?: boolean; italic?: boolean; path?: string };

function inline(src: string, out: MarkdownRun[], style: Style, depth: number): void {
  const add = (text: string) => {
    if (!text) return;
    const prev = out[out.length - 1];
    if (prev && !!prev.bold === !!style.bold && !!prev.italic === !!style.italic && prev.path === style.path) prev.text += text;
    else out.push({ text, ...style });
  };
  if (depth > 8) { add(src.replace(/[*\x60~]/g, '')); return; }

  // Images, links, bold/italic, unsupported code and strikethrough.
  const token = /!\[([^\]\n]*)\]\(([^)\n]*)\)|\[([^\]\n]+)\]\(([^)\n]*)\)|\[([^\]\n]+)\]\[[^\]\n]*\]|\*\*\*([^\n]+?)\*\*\*|\*\*([^\n]+?)\*\*|__([^\n]+?)__|\*([^*\n]+?)\*|(^|[^\w])_([^_\n]+?)_(?![\w])|~~([^~\n]+?)~~|\x60([^\x60\n]+)\x60/g;
  let last = 0;
  let m: RegExpExecArray | null;
  const plain = (s: string) => {
    add(s
      .replace(/\*+/g, '')
      .replace(/~~|\x60+/g, '')
      .replace(/(^|[\s(])__?(?=\S)|__+(?=\s|$|[.,!?;:])/g, '$1'));
  };
  while ((m = token.exec(src)) !== null) {
    plain(src.slice(last, m.index));
    last = token.lastIndex;
    if (m[1] !== undefined) {
      inline(m[1], out, style, depth + 1);
    } else if (m[3] !== undefined) {
      const path = announcementMarkdownLink(m[4]);
      inline(m[3], out, path && !style.path ? { ...style, path } : style, depth + 1);
    } else if (m[5] !== undefined) {
      inline(m[5], out, style, depth + 1);
    } else if (m[6] !== undefined) {
      inline(m[6], out, { ...style, bold: true, italic: true }, depth + 1);
    } else if (m[7] !== undefined || m[8] !== undefined) {
      inline(m[7] ?? m[8], out, { ...style, bold: true }, depth + 1);
    } else if (m[9] !== undefined) {
      inline(m[9], out, { ...style, italic: true }, depth + 1);
    } else if (m[11] !== undefined) {
      add(m[10]);
      inline(m[11], out, { ...style, italic: true }, depth + 1);
    } else if (m[12] !== undefined) {
      inline(m[12], out, style, depth + 1);
    } else if (m[13] !== undefined) {
      add(m[13]);
    }
    if (m[0].length === 0) token.lastIndex++;
  }
  plain(src.slice(last));
}

export function parseAnnouncementMarkdown(input: string | null | undefined): MarkdownRun[] {
  let s = (input ?? '').replace(/\r\n?/g, '\n');
  s = s
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:[a-zA-Z][a-zA-Z0-9-]*)(?:\s[^<>]*|\/?)>/g, '')
    .replace(/<(https?:\/\/[^<>\s]+)>/gi, '$1');

  const lines: string[] = [];
  for (let line of s.split('\n')) {
    if (/^\s*(?:\x60{3,}|~{3,}).*$/.test(line)) continue;
    if (/^\s{0,3}(?:[-*_]\s*){3,}$/.test(line)) continue;
    if (/^\s*\[[^\]]+\]:\s*\S+.*$/.test(line)) continue;
    line = line
      .replace(/^\s{0,3}(?:#{1,6}\s+)/, '')
      .replace(/^\s{0,3}(?:>\s?)+/, '')
      .replace(/^\s*[-*+]\s+(?:\[[ xX]\]\s*)?/, '');
    lines.push(line);
  }
  const out: MarkdownRun[] = [];
  inline(lines.join('\n'), out, {}, 0);
  return out;
}

export function announcementPlainText(input: string | null | undefined): string {
  return parseAnnouncementMarkdown(input).map((r) => r.text).join('');
}
