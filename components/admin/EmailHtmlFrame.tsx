import React from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';

export default function EmailHtmlFrame({ html, mobile }: { html: string; mobile: boolean }) {
  return (
    <View style={{ width: '100%', maxWidth: mobile ? 390 : '100%', height: 640, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', borderRadius: 12, overflow: 'hidden', backgroundColor: '#F2F3F5' }}>
      <WebView
        accessibilityLabel="Email preview"
        source={{ html }}
        originWhitelist={['*']}
        javaScriptEnabled={false}
        nestedScrollEnabled
        onShouldStartLoadWithRequest={(req) => req.url.startsWith('about:') || req.url.startsWith('data:text/html')}
        style={{ flex: 1, backgroundColor: '#F2F3F5' }}
      />
    </View>
  );
}
