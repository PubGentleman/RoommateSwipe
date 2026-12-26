import React, { useState, useRef, useCallback } from 'react';
import { View, Text, Pressable, StyleSheet, Modal, Switch, Linking, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import * as Haptics from 'expo-haptics';
import { captureRef } from 'react-native-view-shot';
import { Feather } from './VectorIcons';
import { ProfileShareCard } from './ProfileShareCard';
import { supabase } from '../lib/supabase';
import { useConfirm } from '../contexts/ConfirmContext';
import { getProfileShareLink, trackProfileShare, togglePublicProfile, type PublicProfile } from '../services/socialProfileService';
import { generateResumeText } from '../utils/roommateResume';
import { normalizeRenterPlan } from '../constants/renterPlanLimits';
import { createErrorHandler } from '../utils/errorLogger';
import { useTheme } from '@/hooks/useTheme';

import { palette } from '../constants/tokens';
interface Props {
  visible: boolean;
  onClose: () => void;
  profile: PublicProfile;
  userId: string;
  userPlan?: string;
}

const SHARE_OPTIONS = [
  { key: 'copy', icon: 'copy', label: 'Copy Link', color: '#3b82f6', gated: false },
  { key: 'card', icon: 'image', label: 'Share Card', color: palette.coral, gated: true, minPlan: 'plus' },
  { key: 'sms', icon: 'message-circle', label: 'iMessage', color: '#22C55E', gated: false },
  { key: 'whatsapp', icon: 'phone', label: 'WhatsApp', color: '#25D366', gated: false },
  { key: 'twitter', icon: 'globe', label: 'Twitter/X', color: '#1DA1F2', gated: false },
  { key: 'resume', icon: 'file-text', label: 'Resume', color: palette.amber, gated: true, minPlan: 'plus' },
];

function isPlanAtLeast(current: string, required: string): boolean {
  const order = ['basic', 'plus', 'elite'];
  return order.indexOf(current) >= order.indexOf(required);
}

export function ShareProfileSheet({ visible, onClose, profile, userId, userPlan }: Props) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const [publicEnabled, setPublicEnabled] = useState(false);
  const { alert: showAlert } = useConfirm();
  const plan = normalizeRenterPlan(userPlan);

  React.useEffect(() => {
    if (visible) {
      supabase.from('users').select('public_profile_enabled').eq('id', userId).single().then(({ data }) => {
        if (data) setPublicEnabled(!!data.public_profile_enabled);
      });
    }
  }, [visible, userId]);
  const cardRef = useRef<View>(null);
  const shareLink = getProfileShareLink(profile.slug);
  const shareMessage = `Check out my roommate profile on Rhome: ${shareLink}`;

  const handleCopyLink = useCallback(async () => {
    try {
      await Clipboard.setStringAsync(shareLink);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(createErrorHandler('ShareProfileSheet', 'notificationAsync'));
      trackProfileShare(userId, 'link', 'copy_link').catch(createErrorHandler('ShareProfileSheet', 'trackProfileShare'));
      await showAlert({ title: 'Copied!', message: 'Profile link copied to clipboard' });
    } catch {
      await showAlert({ title: 'Error', message: 'Failed to copy link' });
    }
  }, [shareLink, userId]);

  const handleShareCard = useCallback(async () => {
    if (!isPlanAtLeast(plan, 'plus')) {
      await showAlert({ title: 'Optional upgrades', message: 'Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.' });
      return;
    }
    try {
      if (!cardRef.current) return;
      const uri = await captureRef(cardRef, { format: 'png', quality: 0.9 });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, { mimeType: 'image/png' });
        trackProfileShare(userId, 'card_image', 'share_card').catch(createErrorHandler('ShareProfileSheet', 'trackProfileShare'));
      }
    } catch {
      await showAlert({ title: 'Error', message: 'Failed to generate share card' });
    }
  }, [userId, plan]);

  const handleShareSMS = useCallback(async () => {
    try {
      const url = Platform.OS === 'ios'
        ? `sms:&body=${encodeURIComponent(shareMessage)}`
        : `sms:?body=${encodeURIComponent(shareMessage)}`;
      const canOpen = await Linking.canOpenURL(url);
      if (canOpen) {
        await Linking.openURL(url);
        trackProfileShare(userId, 'link', 'sms').catch(createErrorHandler('ShareProfileSheet', 'trackProfileShare'));
      } else {
        await Clipboard.setStringAsync(shareMessage);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(createErrorHandler('ShareProfileSheet', 'notificationAsync'));
        await showAlert({ title: 'Copied!', message: 'Message copied to clipboard' });
        trackProfileShare(userId, 'link', 'sms').catch(createErrorHandler('ShareProfileSheet', 'trackProfileShare'));
      }
    } catch {
      await Clipboard.setStringAsync(shareMessage);
      await showAlert({ title: 'Copied!', message: 'Message copied to clipboard' });
    }
  }, [shareLink, userId, shareMessage]);

  const handleShareWhatsApp = useCallback(async () => {
    try {
      const url = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;
      const canOpen = await Linking.canOpenURL(url);
      if (canOpen) {
        await Linking.openURL(url);
        trackProfileShare(userId, 'link', 'whatsapp').catch(createErrorHandler('ShareProfileSheet', 'trackProfileShare'));
      } else {
        await showAlert({ title: 'WhatsApp not available', message: 'WhatsApp is not installed on this device.' });
      }
    } catch {
      await showAlert({ title: 'Error', message: 'Failed to open WhatsApp' });
    }
  }, [shareMessage, userId]);

  const handleShareTwitter = useCallback(async () => {
    try {
      const text = `Check out my roommate profile on @RhomeApp`;
      const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareLink)}`;
      await Linking.openURL(url);
      trackProfileShare(userId, 'link', 'twitter').catch(createErrorHandler('ShareProfileSheet', 'trackProfileShare'));
    } catch {
      await showAlert({ title: 'Error', message: 'Failed to open Twitter' });
    }
  }, [shareLink, userId]);

  const handleShareResume = useCallback(async () => {
    if (!isPlanAtLeast(plan, 'plus')) {
      await showAlert({ title: 'Optional upgrades', message: 'Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.' });
      return;
    }
    try {
      const resumeText = generateResumeText(profile);
      await Clipboard.setStringAsync(resumeText);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(createErrorHandler('ShareProfileSheet', 'notificationAsync'));
      trackProfileShare(userId, 'link', 'resume_text').catch(createErrorHandler('ShareProfileSheet', 'trackProfileShare'));
      await showAlert({ title: 'Copied!', message: 'Roommate resume copied to clipboard' });
    } catch {
      await showAlert({ title: 'Error', message: 'Failed to generate resume' });
    }
  }, [profile, userId, plan]);

  const handleTogglePublic = async (val: boolean) => {
    setPublicEnabled(val);
    try {
      await togglePublicProfile(userId, val);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(createErrorHandler('ShareProfileSheet', 'impactAsync'));
    } catch {
      setPublicEnabled(!val);
    }
  };

  const handleOptionPress = (key: string) => {
    switch (key) {
      case 'copy': handleCopyLink(); break;
      case 'card': handleShareCard(); break;
      case 'sms': handleShareSMS(); break;
      case 'whatsapp': handleShareWhatsApp(); break;
      case 'twitter': handleShareTwitter(); break;
      case 'resume': handleShareResume(); break;
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>Share Your Profile</Text>

          <ProfileShareCard profile={profile} compact />

          <View style={styles.linkRow}>
            <Text style={styles.linkText} numberOfLines={1}>{shareLink}</Text>
            <Pressable onPress={handleCopyLink} style={styles.copyBtn}>
              <Feather name="copy" size={14} color={palette.coral} />
            </Pressable>
          </View>

          <View style={styles.optionsGrid}>
            {SHARE_OPTIONS.map(opt => {
              const locked = opt.gated && opt.minPlan && !isPlanAtLeast(plan, opt.minPlan);
              return (
                <Pressable key={opt.key} style={styles.optionItem} onPress={() => handleOptionPress(opt.key)}>
                  <View style={[styles.optionIcon, { backgroundColor: `${opt.color}20` }]}>
                    <Feather name={opt.icon} size={20} color={locked ? '#555' : opt.color} />
                    {locked ? (
                      <View style={styles.lockBadge}>
                        <Feather name="lock" size={8} color="#fff" />
                      </View>
                    ) : null}
                  </View>
                  <Text style={[styles.optionLabel, locked ? { color: '#555' } : null]}>{opt.label}</Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.toggleRow}>
            <View style={styles.toggleInfo}>
              <Text style={styles.toggleTitle}>Public Profile</Text>
              <Text style={styles.toggleDesc}>Anyone with the link can see your profile</Text>
            </View>
            <Switch
              value={publicEnabled}
              onValueChange={handleTogglePublic}
              trackColor={{ false: theme.borderLight, true: 'rgba(255,107,91,0.4)' }}
              thumbColor={publicEnabled ? palette.coral : '#666'}
            />
          </View>

          <View style={{ position: 'absolute', left: -9999 }}>
            <ProfileShareCard ref={cardRef} profile={profile} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  sheet: {
    backgroundColor: theme.background,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 40,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignSelf: 'center',
    marginBottom: 16,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 16,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.card,
    borderRadius: 12,
    padding: 12,
    marginTop: 12,
    gap: 8,
  },
  linkText: {
    flex: 1,
    fontSize: 13,
    color: theme.textSecondary,
  },
  copyBtn: {
    padding: 6,
  },
  optionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 20,
    gap: 12,
  },
  optionItem: {
    width: '30%',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  optionIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  optionLabel: {
    fontSize: 11,
    color: theme.textSecondary,
    textAlign: 'center',
  },
  lockBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#555',
    justifyContent: 'center',
    alignItems: 'center',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  toggleInfo: {
    flex: 1,
    marginRight: 12,
  },
  toggleTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.text,
  },
  toggleDesc: {
    fontSize: 12,
    color: theme.textSecondary,
    marginTop: 2,
  },
});
