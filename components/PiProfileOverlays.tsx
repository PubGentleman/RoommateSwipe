import React, { useEffect, useMemo, useState } from 'react';
import { View, Platform } from 'react-native';
import { useAuth } from '../contexts/AuthContext';
import { getMyPiProfileSettings } from '../services/piProfileService';
import { isPiProfileCollectionActive } from '../constants/piProfileStrings';
import { setPiProfileTrackingEnabled } from '../utils/piProfileTracking';
import { canShowPiAiPrompt, snoozePiAiPrompt } from '../utils/piAiPromptSnooze';
import PiAiSummaryPromptModal from './PiAiSummaryPromptModal';
import PiNoticeBanner from './PiNoticeBanner';
import { NotificationToast, type ToastNotification } from './NotificationToast';

export interface PiProfileOverlaysProps {
  waitingOnGate: boolean;
  onOpenPrivacyPolicy: () => void;
}

export const PI_AI_SAVE_FAILED_MESSAGE = "We couldn't save your choice. You can change it later in Settings › Privacy.";

export default function PiProfileOverlays({ waitingOnGate, onOpenPrivacyPolicy }: PiProfileOverlaysProps) {
  const { user } = useAuth();
  const [availableFor, setAvailableFor] = useState<string | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setAvailableFor(null);
    setShowPrompt(false);
    setSaveFailed(false);
    if (!user?.id || waitingOnGate || user.role === 'admin' || user.role === 'support') {
      setPiProfileTrackingEnabled(false);
      return;
    }
    const userId = user.id;
    const unavailable = () => {
      if (!alive) return;
      setPiProfileTrackingEnabled(false);
      setAvailableFor(null);
      setShowPrompt(false);
    };
    getMyPiProfileSettings().then(async (s) => {
      if (!alive) return;
      if (!s || s.available !== true) {
        unavailable();
        return;
      }
      const eligible = isPiProfileCollectionActive() && s.piAiSummaryAllowed === null;
      const unsnoozed = eligible ? await canShowPiAiPrompt(userId) : false;
      if (!alive) return;
      setPiProfileTrackingEnabled(s.piLearningEnabled);
      setAvailableFor(userId);
      // Ask only after launch, and only when the server explicitly reports an unanswered choice.
      setShowPrompt(eligible && unsnoozed && isPiProfileCollectionActive());
    }).catch(unavailable);
    return () => { alive = false; };
  }, [user?.id, user?.role, waitingOnGate]);

  const toast = useMemo<ToastNotification | null>(() => saveFailed ? {
    id: 'pi-ai-save-failed',
    title: 'Choice not saved',
    body: PI_AI_SAVE_FAILED_MESSAGE,
    type: 'system',
  } : null, [saveFailed]);

  if (!user || waitingOnGate || availableFor !== user.id) return null;

  const promptVisible = showPrompt && isPiProfileCollectionActive();
  return (
    <View pointerEvents="box-none" style={Platform.OS === 'web' ? { width: '100%' } : undefined}>
      {!promptVisible ? (
        <PiNoticeBanner signedIn={Boolean(user)} onReviewChanges={onOpenPrivacyPolicy} />
      ) : null}
      <PiAiSummaryPromptModal
        visible={promptVisible}
        onAnswered={() => setShowPrompt(false)}
        onDismiss={() => {
          void snoozePiAiPrompt(user.id);
          setShowPrompt(false);
        }}
        onSaveFailed={() => {
          void snoozePiAiPrompt(user.id);
          setShowPrompt(false);
          setSaveFailed(true);
        }}
      />
      {toast ? <NotificationToast notification={toast} onDismiss={() => setSaveFailed(false)} /> : null}
    </View>
  );
}
