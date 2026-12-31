import { SUPER_EXPLAINER } from '../../constants/boostVsSuperCopy';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import {
  SUPER_MESSAGE_COPY,
  SUPER_MESSAGE_DAILY_LIMIT,
  SUPER_MESSAGE_MAX_NOTE_LENGTH,
  SUPER_MESSAGE_PACKS,
  validateSuperMessageNote,
  type SuperMessagePack,
  type SuperMessagePackId,
} from '../../constants/superMessageCopy';
import { SuperMessagePackPreview } from './SuperMessagePackPreview';
import {
  getMySuperMessageBalance,
  purchaseSuperMessagePack,
  sendSuperMessage,
  type SendSuperMessageResult,
  type SuperMessageBalance,
} from '../../services/superMessageService';

export interface SuperMessageListingOption {
  id: string;
  title: string;
  rent?: number | null;
  neighborhood?: string | null;
  photo?: string | null;
}

export interface SuperMessageComposerProps {
  visible: boolean;
  onClose: () => void;
  recipientUserId?: string | null;
  recipientGroupId?: string | null;
  recipientName: string;
  recipientAvatar?: string | null;
  isHostSender?: boolean;
  hostListings?: SuperMessageListingOption[];
  initialListingId?: string | null;
  chargingEnabled?: boolean;
  onSent?: (result: SendSuperMessageResult) => void;
  onOpenPlans?: () => void;
}

const CORAL = '#FF5A4A';
const INK = '#111111';
const MUTED = '#5F6368';
const BORDER = '#E5E7EB';
const ERR = '#D93025';
const PALE_CORAL = '#FFE9E6';

type SubView = 'composer' | 'packs' | 'pack_success' | 'pack_failed';

export function SuperMessageComposerModal({
  visible,
  onClose,
  recipientUserId,
  recipientGroupId,
  recipientName,
  recipientAvatar,
  isHostSender = false,
  hostListings = [],
  initialListingId = null,
  chargingEnabled: chargingProp,
  onSent,
  onOpenPlans,
}: SuperMessageComposerProps) {
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 768;

  const [note, setNote] = useState('');
  const [selectedListingId, setSelectedListingId] = useState<string | null>(
    initialListingId || (hostListings.length === 1 ? hostListings[0].id : null)
  );
  const [balance, setBalance] = useState<SuperMessageBalance | null>(null);
  const [loadingBalance, setLoadingBalance] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [subView, setSubView] = useState<SubView>('composer');
  const [selectedPackId, setSelectedPackId] = useState<SuperMessagePackId>('super_message_3');
  const [buyingPack, setBuyingPack] = useState(false);
  const [purchaseResult, setPurchaseResult] = useState<{
    added?: number;
    newBalance?: number;
    confirmedNoCharge?: boolean;
  } | null>(null);

  useEffect(() => {
    if (!visible) return;
    setServerError(null);
    setSubView('composer');
    setSelectedListingId(initialListingId || (hostListings.length >= 1 ? hostListings[0].id : null));
    let cancelled = false;
    setLoadingBalance(true);
    getMySuperMessageBalance()
      .then((b) => {
        if (!cancelled) setBalance(b);
      })
      .finally(() => {
        if (!cancelled) setLoadingBalance(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, initialListingId, hostListings.length]);

  // Escape closes on web without sending or consuming a credit
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, onClose]);

  // Fail closed: purchases are available only when the server and the caller both allow them.
  const charging =
    (chargingProp ?? balance?.chargingEnabled ?? false) === true &&
    (balance === null || balance.chargingEnabled === true);
  const dailyLimit = balance?.dailyLimit ?? SUPER_MESSAGE_DAILY_LIMIT;
  const dailyRemaining = balance?.dailyRemaining ?? dailyLimit;
  const weeklyRemaining = balance?.weeklyRemaining ?? 0;
  const packCredits = balance?.packCredits ?? 0;
  const totalRemaining = balance?.totalRemaining ?? 0;

  const clientError = useMemo(() => validateSuperMessageNote(note), [note]);
  const displayError = clientError || serverError;

  const isDailyCapped = balance !== null && dailyRemaining <= 0;
  const isOutOfCredits = charging && balance !== null && !isDailyCapped && totalRemaining <= 0;

  const needsListing = isHostSender && !selectedListingId;
  const sendDisabled = submitting || Boolean(clientError) || needsListing || isDailyCapped || isOutOfCredits;

  const handleSend = async () => {
    if (sendDisabled) return;
    setServerError(null);
    setSubmitting(true);
    try {
      const res = await sendSuperMessage({
        recipientUserId: recipientUserId ?? null,
        recipientGroupId: recipientGroupId ?? null,
        listingId: isHostSender ? selectedListingId : null,
        note,
      });
      if (!res.ok) {
        if (res.code === 'daily_limit') {
          setBalance((prev) => (prev ? { ...prev, dailyRemaining: 0 } : prev));
        } else if (res.code === 'out_of_credits') {
          setBalance((prev) => (prev ? { ...prev, totalRemaining: 0, weeklyRemaining: 0, packCredits: 0 } : prev));
        } else {
          setServerError(res.message || 'Could not send Super message.');
        }
        return;
      }
      setNote('');
      onSent?.(res);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleBuyPack = async (pack: SuperMessagePack) => {
    if (!charging) return;
    setBuyingPack(true);
    try {
      const outcome = await purchaseSuperMessagePack(pack.id, charging);
      if (outcome.status === 'cancelled') return;
      if (outcome.status === 'redirected') {
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          window.location.href = outcome.checkoutUrl;
        }
        return;
      }
      if (outcome.status === 'success') {
        setPurchaseResult({ added: outcome.added, newBalance: outcome.newBalance });
        setBalance((prev) =>
          prev ? { ...prev, packCredits: prev.packCredits + outcome.added, totalRemaining: outcome.newBalance } : prev
        );
        setSubView('pack_success');
      } else if (outcome.status === 'failed_no_charge') {
        setPurchaseResult({ confirmedNoCharge: true });
        setSubView('pack_failed');
      } else {
        setPurchaseResult({ confirmedNoCharge: false });
        setSubView('pack_failed');
      }
    } finally {
      setBuyingPack(false);
    }
  };

  const renderDailyCap = () => (
    <View style={st.body} testID="super-message-daily-cap">
      <View style={st.headerRow}>
        <Text style={st.title}>{SUPER_MESSAGE_COPY.dailyLimitTitle(dailyLimit)}</Text>
        <Pressable onPress={onClose} style={st.closeBtn} accessibilityLabel="Close" testID="super-close-btn">
          <Feather name="x" size={20} color={INK} />
        </Pressable>
      </View>
      <Text testID="super-confirm-explainer" style={{ fontSize: 14, lineHeight: 20, color: '#4B5563', marginTop: 4, marginBottom: 8 }}>{SUPER_EXPLAINER}</Text>
      <Text style={st.plainText}>{SUPER_MESSAGE_COPY.dailyLimitReset}</Text>
      <Text style={[st.plainText, { marginTop: 8 }]}>{SUPER_MESSAGE_COPY.dailyLimitBody}</Text>
      {!charging ? (
            <Pressable onPress={() => setSubView('packs')} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }} testID="super-view-packs-btn">
              <Text style={[st.plainText, { textDecorationLine: 'underline', color: INK }]}>View Super message packs</Text>
            </Pressable>
      ) : null}
      <Pressable onPress={onClose} style={[st.primaryBtn, { marginTop: 20 }]} testID="super-daily-cap-got-it">
        <Text style={st.primaryBtnText}>{SUPER_MESSAGE_COPY.dailyLimitClose}</Text>
      </Pressable>
    </View>
  );

  const renderOutOfCredits = () => (
    <View style={st.body} testID="super-message-out-of-credits">
      <View style={st.headerRow}>
        <Text style={st.title}>{SUPER_MESSAGE_COPY.composerTitle}</Text>
        <Pressable onPress={onClose} style={st.closeBtn} accessibilityLabel="Close">
          <Feather name="x" size={20} color={INK} />
        </Pressable>
      </View>
      <Text testID="super-confirm-explainer" style={{ fontSize: 14, lineHeight: 20, color: '#4B5563', marginTop: 4, marginBottom: 8 }}>{SUPER_EXPLAINER}</Text>
      <Text style={st.plainText}>{SUPER_MESSAGE_COPY.outOfCreditsBody}</Text>
      <Text style={[st.plainText, { marginTop: 8 }]}>{SUPER_MESSAGE_COPY.noGuaranteeLine}</Text>
      <View style={st.rowBtns}>
        <Pressable onPress={() => setSubView('packs')} style={[st.primaryBtn, { flex: 1 }]} testID="super-buy-pack-btn">
          <Text style={st.primaryBtnText}>Buy pack</Text>
        </Pressable>
        {onOpenPlans ? (
          <Pressable
            onPress={() => {
              onClose();
              onOpenPlans();
            }}
            style={[st.outlineBtn, { flex: 1 }]}
            testID="super-upgrade-btn"
          >
            <Text style={st.outlineBtnText}>Upgrade</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );

  const renderPacksSheet = () => {
    if (!charging) return <SuperMessagePackPreview onClose={() => setSubView('composer')} />;
    const selectedPack = SUPER_MESSAGE_PACKS.find((p) => p.id === selectedPackId) ?? SUPER_MESSAGE_PACKS[0];
    return (
      <View style={st.body} testID="super-message-pack-sheet">
        <View style={st.headerRow}>
          <View>
            <Text style={st.title}>{SUPER_MESSAGE_COPY.packSheetTitle}</Text>
            <Text style={st.plainText}>{SUPER_MESSAGE_COPY.packSheetSubtitle}</Text>
          </View>
          <Pressable onPress={() => setSubView('composer')} style={st.closeBtn} accessibilityLabel="Close">
            <Feather name="x" size={20} color={INK} />
          </Pressable>
        </View>

        <View style={{ gap: 10, marginTop: 12 }}>
          {SUPER_MESSAGE_PACKS.map((pack) => {
            const active = pack.id === selectedPackId;
            return (
              <Pressable
                key={pack.id}
                onPress={() => setSelectedPackId(pack.id)}
                style={[st.packCard, active && st.packCardActive]}
                testID={`super-pack-${pack.id}`}
              >
                <View>
                  <Text style={st.packTitle}>{pack.title}</Text>
                  <Text style={st.plainText}>{pack.perCreditHint}</Text>
                </View>
                <Text style={st.packPrice}>{pack.priceLabel}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[st.plainText, { marginTop: 14 }]}>{SUPER_MESSAGE_COPY.packSheetLegal}</Text>
        <Text style={[st.plainText, { marginTop: 6 }]}>{SUPER_MESSAGE_COPY.noGuaranteeLine}</Text>
        {Platform.OS === 'web' ? (
          <Text style={[st.plainText, { marginTop: 6 }]}>{SUPER_MESSAGE_COPY.stripeProcessedLine}</Text>
        ) : null}

        <Pressable
          onPress={() => handleBuyPack(selectedPack)}
          disabled={buyingPack}
          style={[st.primaryBtn, { marginTop: 16 }, buyingPack && st.btnDisabled]}
          testID="super-pack-pay-btn"
        >
          {buyingPack ? (
            <ActivityIndicator color={INK} />
          ) : (
            <Text style={st.primaryBtnText}>
              {Platform.OS === 'web' ? `Pay ${selectedPack.priceLabel}` : `Buy ${selectedPack.title} · ${selectedPack.priceLabel}`}
            </Text>
          )}
        </Pressable>
      </View>
    );
  };

  const renderPackSuccess = () => (
    <View style={st.body} testID="super-message-pack-success">
      <Text style={st.title}>
        {SUPER_MESSAGE_COPY.purchaseSuccess(purchaseResult?.added ?? 3, purchaseResult?.newBalance ?? totalRemaining)}
      </Text>
      <Pressable onPress={() => setSubView('composer')} style={[st.primaryBtn, { marginTop: 18 }]} testID="super-back-to-message">
        <Text style={st.primaryBtnText}>{SUPER_MESSAGE_COPY.purchaseSuccessCta}</Text>
      </Pressable>
    </View>
  );

  const renderPackFailed = () => (
    <View style={st.body} testID="super-message-pack-failed">
      <Text style={st.plainText}>
        {purchaseResult?.confirmedNoCharge
          ? SUPER_MESSAGE_COPY.purchaseFailedConfirmedNoCharge
          : SUPER_MESSAGE_COPY.purchaseFailedUnconfirmed}
      </Text>
      <View style={st.rowBtns}>
        <Pressable onPress={() => setSubView('packs')} style={[st.primaryBtn, { flex: 1 }]}>
          <Text style={st.primaryBtnText}>Try again</Text>
        </Pressable>
        <Pressable onPress={() => setSubView('composer')} style={[st.outlineBtn, { flex: 1 }]}>
          <Text style={st.outlineBtnText}>{SUPER_MESSAGE_COPY.purchaseSuccessCta}</Text>
        </Pressable>
      </View>
    </View>
  );

  const renderComposer = () => (
    <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled" testID="super-message-composer">
      <View style={st.headerRow}>
        <Text style={st.title}>{SUPER_MESSAGE_COPY.composerTitle}</Text>
        <Pressable onPress={onClose} style={st.closeBtn} accessibilityLabel="Close" testID="super-close-btn">
          <Feather name="x" size={20} color={INK} />
        </Pressable>
      </View>
      <Text testID="super-confirm-explainer" style={{ fontSize: 14, lineHeight: 20, color: '#4B5563', marginTop: 4, marginBottom: 8 }}>{SUPER_EXPLAINER}</Text>

      <View style={st.recipientRow}>
        {recipientAvatar ? (
          <Image source={{ uri: recipientAvatar }} style={st.avatar} />
        ) : (
          <View style={[st.avatar, st.avatarFallback]}>
            <Feather name="user" size={18} color={INK} />
          </View>
        )}
        <Text style={st.recipientName} numberOfLines={1}>
          {recipientName}
        </Text>
      </View>

      <Text style={st.plainText}>{SUPER_MESSAGE_COPY.composerHelpText(recipientName)}</Text>

      {isHostSender ? (
        <View style={{ marginTop: 12 }}>
          <Text style={st.sectionLabel}>
            {hostListings.length > 1 ? 'Choose a listing to include' : 'Included listing'}
          </Text>
          {hostListings.length === 0 ? (
            <Text style={st.errorText}>Publish an active listing before sending a host Super message.</Text>
          ) : (
            <View style={{ gap: 8, marginTop: 6 }}>
              {hostListings.map((l) => {
                const active = l.id === selectedListingId;
                return (
                  <Pressable
                    key={l.id}
                    onPress={() => setSelectedListingId(l.id)}
                    style={[st.listingRow, active && st.listingRowActive]}
                    testID={`super-listing-opt-${l.id}`}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={st.listingTitle} numberOfLines={1}>
                        {l.title}
                      </Text>
                      <Text style={st.plainText} numberOfLines={1}>
                        {[l.neighborhood, l.rent ? `$${l.rent.toLocaleString()}/mo` : null].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    {active ? <Feather name="check" size={18} color={CORAL} /> : null}
                  </Pressable>
                );
              })}
            </View>
          )}
          <Text style={[st.plainText, { marginTop: 8 }]}>{SUPER_MESSAGE_COPY.hostComposerNote}</Text>
        </View>
      ) : null}

      <View style={{ marginTop: 12 }}>
        <TextInput
          value={note}
          onChangeText={(t) => {
            setNote(t);
            if (serverError) setServerError(null);
          }}
          placeholder={SUPER_MESSAGE_COPY.notePlaceholder}
          placeholderTextColor={MUTED}
          multiline
          maxLength={SUPER_MESSAGE_MAX_NOTE_LENGTH}
          style={[st.input, displayError ? st.inputError : null]}
          testID="super-message-note-input"
        />
        <View style={st.counterRow}>
          {displayError ? (
            <View style={st.errorRow} testID="super-message-error">
              <Feather name="alert-circle" size={15} color={ERR} />
              <Text style={st.errorText}>{displayError}</Text>
            </View>
          ) : (
            <View />
          )}
          <Text style={st.counterText}>
            {note.length}/{SUPER_MESSAGE_MAX_NOTE_LENGTH}
          </Text>
        </View>
      </View>

      <Text style={[st.plainText, { marginTop: 8 }]}>{SUPER_MESSAGE_COPY.rulesUnderBox}</Text>
      <Text style={[st.plainText, { marginTop: 6 }]}>{SUPER_MESSAGE_COPY.noGuaranteeLine}</Text>

      <View style={st.metaBlock}>
        {charging ? (
          <>
            <Text style={st.balanceText} testID="super-balance-line">
              {SUPER_MESSAGE_COPY.balanceLine(totalRemaining, weeklyRemaining, packCredits)}
            </Text>
            <Text style={st.plainText}>{SUPER_MESSAGE_COPY.dailyLeftLine(dailyRemaining, dailyLimit)}</Text>
            <Text style={st.plainText}>{SUPER_MESSAGE_COPY.returnLine(recipientName)}</Text>
          </>
        ) : (
          <>
            <Text style={st.plainText} testID="super-beta-label">
              {SUPER_MESSAGE_COPY.betaLabel}
            </Text>
            <Text style={st.plainText} testID="super-daily-left">
              {SUPER_MESSAGE_COPY.dailyLeftLine(dailyRemaining, dailyLimit)}
            </Text>
            <Pressable onPress={() => setSubView('packs')} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }} testID="super-view-packs-btn">
              <Text style={[st.plainText, { textDecorationLine: 'underline', color: INK }]}>View Super message packs</Text>
            </Pressable>
          </>
        )}
      </View>

      <View style={st.rowBtns}>
        <Pressable onPress={onClose} style={[st.outlineBtn, { minWidth: 96 }]} testID="super-cancel-btn">
          <Text style={st.outlineBtnText}>Cancel</Text>
        </Pressable>
        <Pressable
          onPress={handleSend}
          disabled={sendDisabled}
          style={[st.primaryBtn, { flex: 1 }, sendDisabled && st.btnDisabled]}
          testID="super-send-btn"
        >
          {submitting ? (
            <ActivityIndicator color={INK} />
          ) : (
            <Text style={st.primaryBtnText}>{SUPER_MESSAGE_COPY.sendButton}</Text>
          )}
        </Pressable>
      </View>
    </ScrollView>
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[st.backdrop, isDesktop ? st.backdropDesktop : st.backdropMobile]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[st.sheet, isDesktop ? st.sheetDesktop : st.sheetMobile]}>
          {loadingBalance && !balance ? (
            <View style={{ padding: 32, alignItems: 'center' }}>
              <ActivityIndicator color={CORAL} />
            </View>
          ) : subView === 'packs' ? (
            renderPacksSheet()
          ) : charging && subView === 'pack_success' ? (
            renderPackSuccess()
          ) : charging && subView === 'pack_failed' ? (
            renderPackFailed()
          ) : isDailyCapped ? (
            renderDailyCap()
          ) : isOutOfCredits ? (
            renderOutOfCredits()
          ) : (
            renderComposer()
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const st = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 17, 17, 0.45)',
  },
  backdropMobile: {
    justifyContent: 'flex-end',
  },
  backdropDesktop: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    maxHeight: '90%',
    width: '100%',
  },
  sheetMobile: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  sheetDesktop: {
    maxWidth: 520,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
  },
  body: {
    padding: 20,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: INK,
  },
  closeBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recipientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: PALE_CORAL,
  },
  avatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  recipientName: {
    fontSize: 16,
    fontWeight: '600',
    color: INK,
    flex: 1,
  },
  plainText: {
    fontSize: 14,
    lineHeight: 20,
    color: MUTED,
  },
  sectionLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: INK,
  },
  listingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    minHeight: 44,
  },
  listingRowActive: {
    borderColor: CORAL,
    backgroundColor: '#FFF7F6',
  },
  listingTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: INK,
  },
  input: {
    minHeight: 96,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    padding: 12,
    fontSize: 16,
    color: INK,
    textAlignVertical: 'top',
    backgroundColor: '#FFFFFF',
  },
  inputError: {
    borderColor: ERR,
  },
  counterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    gap: 8,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  errorText: {
    fontSize: 14,
    color: ERR,
    flex: 1,
  },
  counterText: {
    fontSize: 14,
    color: MUTED,
  },
  metaBlock: {
    marginTop: 12,
    gap: 4,
  },
  balanceText: {
    fontSize: 14,
    fontWeight: '600',
    color: INK,
  },
  rowBtns: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  primaryBtn: {
    minHeight: 46,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: CORAL,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: INK,
  },
  outlineBtn: {
    minHeight: 46,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlineBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: INK,
  },
  btnDisabled: {
    opacity: 0.45,
  },
  packCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    minHeight: 56,
  },
  packCardActive: {
    borderColor: CORAL,
    backgroundColor: '#FFF7F6',
  },
  packTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: INK,
  },
  packPrice: {
    fontSize: 16,
    fontWeight: '700',
    color: INK,
  },
});
