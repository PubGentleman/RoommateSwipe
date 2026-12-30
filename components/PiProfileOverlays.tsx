import React, { useEffect, useState } from 'react';
import { View, Platform } from 'react-native';
import { useAuth } from '../contexts/AuthContext';
import { getMyPiProfileSettings } from '../services/piProfileService';
import { setPiProfileTrackingEnabled } from '../utils/piProfileTracking';
import PiAiSummaryPromptModal from './PiAiSummaryPromptModal';
import PiNoticeBanner from './PiNoticeBanner';

export interface PiProfileOverlaysProps {
  waitingOnGate: boolean;
  onOpenPrivacyPolicy: () => void;
}

export default function PiProfileOverlays({ waitingOnGate, onOpenPrivacyPolicy }: PiProfileOverlaysProps) {
  const { user } = useAuth();
  const [showPrompt, setShowPrompt] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!user?.id || waitingOnGate || user.role === 'admin' || user.role === 'support') {
      setShowPrompt(false);
      setPiProfileTrackingEnabled(false);
      return;
    }
    getMyPiProfileSettings().then((s) => {
      if (!alive) return;
      setPiProfileTrackingEnabled(s.piLearningEnabled);
      // Show one-time centered dialog to signed-in users whose pi_ai_summary_allowed is still NULL.
      setShowPrompt(s.piAiSummaryAllowed === null);
    }).catch(() => {});
    return () => { alive = false; };
  }, [user?.id, user?.role, waitingOnGate]);

  if (!user || waitingOnGate) return null;

  return (
    <View pointerEvents="box-none" style={Platform.OS === 'web' ? { width: '100%' } : undefined}>
      {!showPrompt ? (
        <PiNoticeBanner signedIn={Boolean(user)} onReviewChanges={onOpenPrivacyPolicy} />
      ) : null}
      <PiAiSummaryPromptModal
        visible={showPrompt}
        onAnswered={() => setShowPrompt(false)}
      />
    </View>
  );
}
