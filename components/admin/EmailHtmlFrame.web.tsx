import React from 'react';

export default function EmailHtmlFrame({ html, mobile }: { html: string; mobile: boolean }) {
  return React.createElement('iframe', {
    title: 'Email preview', srcDoc: html, sandbox: '',
    style: { width: mobile ? 390 : '100%', maxWidth: '100%', height: 640, border: '1px solid rgba(17,17,17,0.08)', borderRadius: 12, background: '#F2F3F5' },
  });
}
