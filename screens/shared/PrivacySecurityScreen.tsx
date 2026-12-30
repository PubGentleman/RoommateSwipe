import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useState, useEffect } from 'react';
import { View, StyleSheet, Pressable, TextInput, Switch, Modal, Platform, KeyboardAvoidingView } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { ProfileStackParamList } from '../../navigation/ProfileStackNavigator';
import { ScreenScrollView } from '../../components/ScreenScrollView';
import { ThemedText } from '../../components/ThemedText';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { Spacing, BorderRadius, Typography } from '../../constants/theme';
import { StorageService } from '../../utils/storage';
import { supabase } from '../../lib/supabase';
import { ModeSwitchToggle } from '../../components/ModeSwitchToggle';
import { DELETION_COPY, deleteConfirmText, APPLE_MANAGE_SUBSCRIPTIONS_URL } from '../../constants/deletionCopy';
import { SUPER_MESSAGE_COPY } from '../../constants/superMessageCopy';
import { getMySuperMessageBalance, setAcceptSuperMessages } from '../../services/superMessageService';

import { palette } from '../../constants/tokens';
type PrivacySecurityScreenNavigationProp = NativeStackNavigationProp<ProfileStackParamList, 'PrivacySecurity'>;

export const PrivacySecurityScreen = () => {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { user, logout, updateUser, softDeleteAccount, resetPassword, activeMode, canSwitchMode, isFirstTimeHost } = useAuth();
  const { alert: showAlert } = useConfirm();
  const navigation = useNavigation<PrivacySecurityScreenNavigationProp>();
  
  const [showPasswordSection, setShowPasswordSection] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  
  
  const [acceptAgentOffers, setAcceptAgentOffers] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [dontAcceptSuper, setDontAcceptSuper] = useState(false);
  const [superToggleBusy, setSuperToggleBusy] = useState(false);
  useEffect(() => {
    getMySuperMessageBalance().then((b) => { if (b) setDontAcceptSuper(!b.acceptSuperMessages); }).catch(() => undefined);
  }, []);
  const handleToggleDontAcceptSuper = async (nextVal: boolean) => {
    setDontAcceptSuper(nextVal);
    setSuperToggleBusy(true);
    try { await setAcceptSuperMessages(!nextVal); }
    catch { setDontAcceptSuper(!nextVal); }
    finally { setSuperToggleBusy(false); }
  };
  const [showPasswordSuccessModal, setShowPasswordSuccessModal] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  useEffect(() => {
    if (user?.privacySettings) {
    }
    setAcceptAgentOffers(user?.acceptAgentOffers ?? false);
  }, [user]);

  const handleToggleAgentOffers = async (value: boolean) => {
    if (!user?.id) return;
    setAcceptAgentOffers(value);

    const { error } = await supabase
      .from('users')
      .update({ accept_agent_offers: value })
      .eq('id', user.id);

    if (error) {
      setAcceptAgentOffers(!value);
      await showAlert({ title: 'Error', message: 'Could not update preference. Please try again.' });
      return;
    }

    await updateUser({ acceptAgentOffers: value });

    if (!value) {
      supabase
        .from('agent_shortlists')
        .delete()
        .eq('renter_id', user.id)
        .then(() => {})
        .catch((e: any) => console.warn('[Privacy] delete shortlists failed:', e));

      supabase
        .from('company_shortlisted_renters')
        .delete()
        .eq('renter_id', user.id)
        .then(() => {})
        .catch((e: any) => console.warn('[Privacy] delete company shortlists failed:', e));

      // C-5: 'cancelled' is not an allowed status and renters cannot update agent invites directly; decline each pending
      // invite through the respond_to_invite RPC instead.
      supabase
        .from('agent_group_invites')
        .select('id')
        .eq('renter_id', user.id)
        .eq('status', 'pending')
        .then(async ({ data }) => {
          for (const inv of data || []) {
            const { error } = await supabase.rpc('respond_to_invite', { p_invite_id: inv.id, p_status: 'declined' });
            if (error) console.warn('[Privacy] decline invite failed:', error.message);
          }
        })
        .catch((e: any) => console.warn('[Privacy] decline invites failed:', e));
    }
  };

  // Profile audit P0-2 (Wave 1): this used to show a success modal without changing anything (the password was dropped by updateUser).
  // Now: re-check the current password with Supabase, then supabase.auth.updateUser. Real errors are shown.
  const [passwordBusy, setPasswordBusy] = useState(false);
  const handleChangePassword = async () => {
    if (!user || passwordBusy) return;
    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordError('Please fill in all password fields');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match');
      return;
    }
    if (!user.email) {
      setPasswordError('Your account has no email address. Use "Email me a reset link" instead.');
      return;
    }
    setPasswordBusy(true);
    try {
      const { error: reauthError } = await supabase.auth.signInWithPassword({ email: user.email, password: currentPassword });
      if (reauthError) {
        setPasswordError('Current password is incorrect. If you signed up with Apple or Google, use "Email me a reset link".');
        return;
      }
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        setPasswordError(error.message || 'Could not update your password. Please try again.');
        return;
      }
      setPasswordError('');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPasswordSection(false);
      setShowPasswordSuccessModal(true);
    } catch (e: any) {
      setPasswordError(e?.message || 'Could not update your password. Please try again.');
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleSendResetEmail = async () => {
    if (!user?.email) {
      await showAlert({ title: 'No email on file', message: 'Contact support@rhomeapp.io to reset your password.', variant: 'warning' });
      return;
    }
    try {
      await resetPassword(user.email);
      await showAlert({ title: 'Check your email', message: 'We sent a password reset link to ' + user.email + '.', variant: 'info' });
    } catch (e: any) {
      await showAlert({ title: 'Could not send reset email', message: e?.message || 'Please try again.', variant: 'warning' });
    }
  };

  const handleDeleteAccount = () => {
    setShowDeleteModal(true);
  };

  const confirmDeleteAccount = async () => {
    if (!user) return;
    setShowDeleteModal(false);
    try {
      await softDeleteAccount();
    } catch (e: any) {
      await showAlert({ title: 'Could not delete account', message: e?.message || 'Your account was not deleted. Please try again.', variant: 'warning' });
    }
  };

  const MenuItem = ({ icon, label, onPress, showArrow = true, rightElement }: any) => (
    <Pressable
      style={[styles.menuItem, { backgroundColor: theme.card, borderColor: theme.border }]}
      onPress={onPress}
    >
      <View style={styles.menuItemLeft}>
        <Feather name={icon} size={20} color={theme.textSecondary} />
        <ThemedText style={[Typography.body, { marginLeft: Spacing.md }]}>
          {label}
        </ThemedText>
      </View>
      {rightElement || (showArrow ? (
        <Feather name="chevron-right" size={20} color={theme.textSecondary} />
      ) : null)}
    </Pressable>
  );

  const SwitchItem = ({ icon, label, value, onValueChange }: any) => (
    <View style={[styles.menuItem, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <View style={styles.menuItemLeft}>
        <Feather name={icon} size={20} color={theme.textSecondary} />
        <ThemedText style={[Typography.body, { marginLeft: Spacing.md }]}>
          {label}
        </ThemedText>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: theme.border, true: theme.primary }}
        thumbColor={theme.backgroundSecondary}
      />
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScreenScrollView style={{ backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ paddingTop: Spacing.lg, backgroundColor: theme.background }}>
      {canSwitchMode ? (
        <View style={[styles.section, { alignItems: 'center' }]}>
          <ThemedText style={[Typography.h3, { marginBottom: Spacing.sm, color: theme.textSecondary }]}>
            Your Mode
          </ThemedText>
          <ModeSwitchToggle />
          <ThemedText style={{ fontSize: 14, color: theme.textSecondary, opacity: 0.6, marginTop: Spacing.sm, textAlign: 'center' }}>
            {activeMode === 'host'
              ? 'Switch to Renter to find your next place'
              : 'Switch to Host to manage your listings'}
          </ThemedText>
        </View>
      ) : isFirstTimeHost ? (
        // "Become a Host" moved to the Profile screen (Dec 25 2026 streamlining); it does not belong in Privacy & Security.
        null
      ) : (user?.hostType === 'agent' || user?.hostType === 'company') ? (
        <View style={[styles.section]}>
          <View style={styles.agentLockNotice}>
            <Feather name="lock" size={16} color={theme.textSecondary} />
            <View style={styles.agentLockTextWrap}>
              <ThemedText style={styles.agentLockTitle}>
                {user?.hostType === 'agent' ? 'Agent Account' : 'Company Account'}
              </ThemedText>
              <ThemedText style={styles.agentLockSub}>
                To browse Rhome as a renter, sign up with a separate renter account.
              </ThemedText>
            </View>
          </View>
        </View>
      ) : null}

      <View style={styles.section}>
        <ThemedText style={[Typography.h3, { marginBottom: Spacing.md, color: theme.textSecondary }]}>
          Account Security
        </ThemedText>
        
        <MenuItem
          icon="lock"
          label="Change Password"
          onPress={() => setShowPasswordSection(!showPasswordSection)}
        />

        {showPasswordSection && (
          <View style={[styles.passwordSection, { backgroundColor: theme.card, borderColor: theme.border }]}>
            {passwordError ? (
              <View style={[styles.errorBox, { backgroundColor: '#FEE2E2', borderColor: '#DC2626' }]}>
                <Feather name="alert-circle" size={16} color="#DC2626" />
                <ThemedText style={[Typography.caption, { color: '#DC2626', marginLeft: Spacing.sm }]}>
                  {passwordError}
                </ThemedText>
              </View>
            ) : null}
            <TextInput
              style={[styles.input, { backgroundColor: theme.cardElevated, color: theme.text, borderColor: theme.border }]}
              placeholder="Current Password"
              placeholderTextColor={theme.textSecondary}
              value={currentPassword}
              onChangeText={(text) => {
                setCurrentPassword(text);
                setPasswordError('');
              }}
              secureTextEntry
              autoCapitalize="none"
            />
            <TextInput
              style={[styles.input, { backgroundColor: theme.cardElevated, color: theme.text, borderColor: theme.border }]}
              placeholder="New Password"
              placeholderTextColor={theme.textSecondary}
              value={newPassword}
              onChangeText={(text) => {
                setNewPassword(text);
                setPasswordError('');
              }}
              secureTextEntry
              autoCapitalize="none"
            />
            <TextInput
              style={[styles.input, { backgroundColor: theme.cardElevated, color: theme.text, borderColor: theme.border }]}
              placeholder="Confirm New Password"
              placeholderTextColor={theme.textSecondary}
              value={confirmPassword}
              onChangeText={(text) => {
                setConfirmPassword(text);
                setPasswordError('');
              }}
              secureTextEntry
              autoCapitalize="none"
            />
            <Pressable
              style={[styles.changePasswordButton, { backgroundColor: '#FF5A4A', opacity: passwordBusy ? 0.6 : 1 }]}
              onPress={handleChangePassword}
              disabled={passwordBusy}
            >
              <ThemedText style={[Typography.body, { color: theme.text, fontWeight: '600' }]}>
                {passwordBusy ? 'Updating...' : 'Update Password'}
              </ThemedText>
            </Pressable>
            <Pressable testID="send-password-reset" onPress={handleSendResetEmail} style={{ paddingVertical: Spacing.sm, alignItems: 'center' }}>
              <ThemedText style={[Typography.caption, { color: theme.primary, fontWeight: '600' }]}>Email me a reset link instead</ThemedText>
            </Pressable>
          </View>
        )}

      </View>

      <View style={styles.section}>
        <ThemedText style={[Typography.h3, { marginBottom: Spacing.md, color: theme.textSecondary }]}>
          Privacy Settings
        </ThemedText>
        
        {user?.role === 'renter' ? (
          <View style={[styles.agentOffersRow, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={styles.agentOffersInfo}>
              <View style={styles.agentOffersLabelRow}>
                <Feather name="briefcase" size={20} color={theme.textSecondary} />
                <ThemedText style={[Typography.body, { marginLeft: Spacing.md, fontWeight: '600' }]}>
                  Receive agent & company offers
                </ThemedText>
              </View>
              <ThemedText style={{ fontSize: 14, lineHeight: 18, color: theme.textSecondary, marginTop: 4, marginLeft: 32 }}>
                Allow licensed agents and property management companies to send you group invites and listing recommendations
              </ThemedText>
            </View>
            <Switch
              value={acceptAgentOffers}
              onValueChange={handleToggleAgentOffers}
              trackColor={{ false: theme.border, true: theme.primary }}
              thumbColor={theme.backgroundSecondary}
            />
          </View>
        ) : null}
      </View>

      <View style={styles.section}>
        <ThemedText style={[Typography.h3, { marginBottom: Spacing.md, color: theme.textSecondary }]}>
          Safety
        </ThemedText>
        
        <MenuItem
          icon="slash"
          label="Blocked Users"
          onPress={() => navigation.navigate('BlockedUsers' as any)}
        />

        <MenuItem
          icon="flag"
          label="My Reports"
          onPress={() => navigation.navigate('MyReports' as any)}
        />

        {user?.role === 'admin' ? (
          <MenuItem
            icon="shield"
            label="Moderation Queue"
            onPress={() => navigation.navigate('ModerationQueue' as any)}
          />
        ) : null}

        {user?.role === 'admin' ? (
          <MenuItem
            icon="tag"
            label="Promotions"
            onPress={() => navigation.navigate('Promotions' as any)}
          />
        ) : null}
      </View>

      <View style={styles.section}>
        <ThemedText style={[Typography.h3, { marginBottom: Spacing.md, color: theme.textSecondary }]}>
          Data & Privacy
        </ThemedText>
        
        <MenuItem
          icon="download"
          label="Download My Data"
          onPress={() => navigation.navigate('DownloadData')}
        />

        <MenuItem
          icon="file-text"
          label="Privacy Policy"
          onPress={() => navigation.navigate('PrivacyPolicy')}
        />
      </View>

      <View style={styles.section}>
        <ThemedText style={[Typography.h3, { marginBottom: Spacing.md, color: theme.textSecondary }]}>
          Danger Zone
        </ThemedText>
        
        <Pressable
          style={[styles.deleteButton, { backgroundColor: theme.card, borderColor: '#DC2626' }]}
          onPress={handleDeleteAccount}
        >
          <Feather name="trash-2" size={20} color="#DC2626" />
          <ThemedText style={[Typography.body, { marginLeft: Spacing.md, color: '#DC2626', fontWeight: '600' }]}>
            Deactivate Account
          </ThemedText>
        </Pressable>
      </View>

      <Modal
        visible={showDeleteModal}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setShowDeleteModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContainer, { backgroundColor: theme.card }]}>
            <View style={styles.modalHeader}>
              <Feather name="alert-triangle" size={32} color="#DC2626" />
            </View>
            
            <View style={styles.modalContent}>
              <ThemedText style={[Typography.h2, { textAlign: 'center', marginBottom: Spacing.sm }]}>
                Deactivate Account
              </ThemedText>
              <ThemedText style={[Typography.body, { textAlign: 'center', color: theme.textSecondary, marginBottom: Spacing.xl }]}>
                {(Platform.OS === 'ios' ? deleteConfirmText(Platform.OS, 'modalBody') + ' ' + APPLE_MANAGE_SUBSCRIPTIONS_URL : deleteConfirmText(Platform.OS, 'modalBody'))}
              </ThemedText>
              
              <View style={styles.modalButtons}>
                <Pressable
                  style={[styles.modalButton, { backgroundColor: theme.cardElevated }]}
                  onPress={() => setShowDeleteModal(false)}
                >
                  <ThemedText style={[Typography.body, { color: theme.text, fontWeight: '600' }]}>
                    Cancel
                  </ThemedText>
                </Pressable>
                
                <Pressable
                  style={[styles.modalButton, styles.deleteModalButton]}
                  onPress={confirmDeleteAccount}
                >
                  <ThemedText style={[Typography.body, { color: theme.text, fontWeight: '600' }]}>
                    Deactivate
                  </ThemedText>
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showPasswordSuccessModal}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setShowPasswordSuccessModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContainer, { backgroundColor: theme.card }]}>
            <View style={styles.modalHeader}>
              <Feather name="check-circle" size={32} color="#166534" />
            </View>
            
            <View style={styles.modalContent}>
              <ThemedText style={[Typography.h2, { textAlign: 'center', marginBottom: Spacing.sm }]}>
                Password Updated
              </ThemedText>
              <ThemedText style={[Typography.body, { textAlign: 'center', color: theme.textSecondary, marginBottom: Spacing.xl }]}>
                Your password has been successfully changed.
              </ThemedText>
              
              <Pressable
                style={[styles.modalButton, { backgroundColor: '#FF5A4A' }]}
                onPress={() => setShowPasswordSuccessModal(false)}
              >
                <ThemedText style={[Typography.body, { color: theme.text, fontWeight: '600' }]}>
                  OK
                </ThemedText>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScreenScrollView></KeyboardAvoidingView>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  section: {
    marginBottom: Spacing.xl,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    marginBottom: Spacing.sm,
    borderWidth: 1,
  },
  menuItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  passwordSection: {
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    marginTop: Spacing.sm,
    marginBottom: Spacing.md,
    borderWidth: 1,
  },
  input: {
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    fontSize: 16,
  },
  changePasswordButton: { minHeight: 44, justifyContent: 'center',
    padding: Spacing.md,
    borderRadius: BorderRadius.sm,
    alignItems: 'center',
    marginTop: Spacing.sm,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.sm,
    borderRadius: BorderRadius.sm,
    marginBottom: Spacing.md,
    borderWidth: 1,
  },
  deleteButton: { minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 2,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  modalContainer: {
    borderRadius: BorderRadius.lg,
    padding: Spacing.xl,
    width: '100%',
    maxWidth: 400,
  },
  modalHeader: {
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  modalContent: {
    alignItems: 'center',
  },
  modalButtons: {
    flexDirection: 'row',
    gap: Spacing.md,
    width: '100%',
  },
  modalButton: { minHeight: 44, justifyContent: 'center',
    flex: 1,
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  deleteModalButton: {
    backgroundColor: '#DC2626',
  },
  becomeHostBtn: { minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(255,90,74,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.2)',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 16,
    width: '100%',
  },
  becomeHostIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: palette.coral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  becomeHostTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 2,
  },
  becomeHostSub: {
    fontSize: 14,
    color: theme.textFaint,
  },
  agentLockNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: theme.surface1,
    borderWidth: 1,
    borderColor: theme.surface2,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  agentLockTextWrap: {
    flex: 1,
  },
  agentLockTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textMuted,
    marginBottom: 3,
  },
  agentOffersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    marginBottom: Spacing.sm,
    borderWidth: 1,
  },
  agentOffersInfo: {
    flex: 1,
    marginRight: 16,
  },
  agentOffersLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  agentLockSub: {
    fontSize: 14,
    color: theme.textFaint,
    lineHeight: 20,
  },
  themeToggleWrap: {
    flexDirection: 'row',
    borderRadius: BorderRadius.medium,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  themeOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: BorderRadius.small,
  },
  themeOptionText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
