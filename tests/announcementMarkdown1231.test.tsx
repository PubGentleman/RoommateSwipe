import React from 'react';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('../components/announcements/announcementLinks', () => ({ openAnnouncementLink: vi.fn() }));
import AnnouncementBody from '../components/announcements/AnnouncementBody';
import { announcementMarkdownLink, announcementPlainText, parseAnnouncementMarkdown } from '../supabase/functions/_shared/announcementMarkdown.ts';

describe('announcement markdown', () => {
  it('renders the reported live message with bold text', () => {
    expect(parseAnnouncementMarkdown('Testing in-app announcements on **rhomeapp.io**.')).toEqual([
      { text: 'Testing in-app announcements on ' },
      { text: 'rhomeapp.io', bold: true },
      { text: '.' },
    ]);
  });

  it('supports italic, nested formatting, links and line breaks', () => {
    expect(parseAnnouncementMarkdown('*Hello* **very _new_ places**\r\nSecond line\n\n[Open](https://rhomeapp.io/discover)')).toEqual([
      { text: 'Hello', italic: true },
      { text: ' ' },
      { text: 'very ', bold: true },
      { text: 'new', bold: true, italic: true },
      { text: ' places', bold: true },
      { text: '\nSecond line\n\n' },
      { text: 'Open', path: '/discover' },
    ]);
  });

  it('only links to Rhome', () => {
    for (const u of ['https://rhomeapp.io', 'https://www.rhomeapp.io/places', 'rhomeapp.io/groups', '/notifications']) {
      expect(announcementMarkdownLink(u), u).not.toBeNull();
    }
    for (const u of [
      'https://example.com', 'https://rhomeapp.io.evil.com', 'https://evilrhomeapp.io',
      'https://rhomeapp.io@evil.com', 'javascript:alert(1)', 'data:text/html,hi',
      '//evil.com', '/\\evil.com', 'http://rhomeapp.io', 'https://sub.rhomeapp.io',
    ]) {
      expect(announcementMarkdownLink(u), u).toBeNull();
      const runs = parseAnnouncementMarkdown('[Click](' + u + ')');
      expect(runs.some((r) => r.path), u).toBe(false);
    }
  });

  it('strips unsupported syntax and keeps snake_case and URLs intact', () => {
    const md = '# Title\n> quote\n- item\n~~old~~ \x60code\x60 **unclosed\n![Photo](https://example.com/a.png)\n---\n[External](https://example.com) snake_case [My link](/discover?ref=my_id)';
    const text = announcementPlainText(md);
    expect(text).toBe('Title\nquote\nitem\nold code unclosed\nPhoto\nExternal snake_case My link');
    expect(parseAnnouncementMarkdown('[My link](/discover?ref=my_id)')).toEqual([{ text: 'My link', path: '/discover?ref=my_id' }]);
  });

  it('never injects HTML', () => {
    const body = '<script>alert(1)</script><img src=x onerror=alert(1)><b>Hello</b> **there** 1 < 2';
    const html = renderToStaticMarkup(<AnnouncementBody body={body} />);
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('onerror');
    expect(announcementPlainText(body)).toBe('Hello there 1 < 2');
    const encoded = renderToStaticMarkup(<AnnouncementBody body={'< 3 & 4 > 2'} />);
    expect(encoded).toContain('&lt; 3 &amp; 4 &gt; 2');
  });

  it('renders bold and italic styles in the shared component', () => {
    const html = renderToStaticMarkup(<AnnouncementBody body="**Bold** and *italic* [link](/places)" />);
    expect(html).toContain('font-weight:700');
    expect(html).toContain('font-style:italic');
    expect(html).toContain('role="link"');
    expect(html).not.toContain('**');
  });

  it('is used by the shared host/renter card, notifications and admin preview', () => {
    const read = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');
    expect(read('components/announcements/AnnouncementBanner.tsx')).toContain('<AnnouncementBody body={item.body}');
    expect(read('components/host/HostDashboardD3.tsx')).toContain('<AnnouncementBanner');
    expect(read('components/announcements/AnnouncementNotificationRows.tsx')).toContain('<AnnouncementBody body={x.body}');
    expect(read('components/admin/AdminAnnouncements.tsx')).toContain('<AnnouncementBody body={d.body}');
  });
});
