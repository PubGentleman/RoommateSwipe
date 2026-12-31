/**
 * Native Shared Media (Batch 4 Spec — R23).
 * Delegates to the shared Batch 4 Shared Media screen (Photos, Files, Links) so
 * mobile web, desktop web, iOS, and Android render one identical component.
 */
import React from 'react';
import { SafeAreaView } from 'react-native';
import WebSharedMediaScreen from '../web/WebSharedMediaScreen';

export default function ConversationMediaScreen() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#F2F3F5' }}>
      <WebSharedMediaScreen />
    </SafeAreaView>
  );
}
