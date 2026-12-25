export interface TextSegment {
  text: string;
  bold: boolean;
}

/**
 * Safely parse inline **bold** spans into plain text segments for React Native <Text> rendering.
 * Never outputs HTML and leaves unclosed "**" markers as literal text.
 */
export function parseInlineBold(input: string): TextSegment[] {
  if (!input) return [];
  const segments: TextSegment[] = [];
  let cursor = 0;

  while (cursor < input.length) {
    const start = input.indexOf('**', cursor);
    if (start === -1) {
      segments.push({ text: input.slice(cursor), bold: false });
      break;
    }
    const end = input.indexOf('**', start + 2);
    if (end === -1) {
      segments.push({ text: input.slice(cursor), bold: false });
      break;
    }
    if (start > cursor) {
      segments.push({ text: input.slice(cursor, start), bold: false });
    }
    const inner = input.slice(start + 2, end);
    if (inner.length > 0) {
      segments.push({ text: inner, bold: true });
    }
    cursor = end + 2;
  }

  return segments;
}
