import React, { useEffect, useState, useCallback } from 'react';
import { View, ScrollView, Pressable, TextInput, StyleSheet, ActivityIndicator, RefreshControl, Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Feather } from '../../components/VectorIcons';
import { ThemedText } from '../../components/ThemedText';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { Spacing, BorderRadius } from '../../constants/theme';
import {
  getPromotions,
  createPromotion,
  generateBulkCodes,
  createSinglePromoCode,
  getPromotionCodes,
  updateCodeAssignment,
  togglePromotionActive,
  generateCSVContent,
  type Promotion,
  type PromoCode,
} from '../../services/promoCodeService';
import { AppHeader } from '../../components/AppHeader';

type ScreenView = 'list' | 'create' | 'detail';

export const PromotionsScreen = () => {
  const { theme, isDark } = useTheme();
  const { user } = useAuth();
  const { confirm, alert } = useConfirm();

  const [view, setView] = useState<ScreenView>('list');
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [selectedPromo, setSelectedPromo] = useState<Promotion | null>(null);
  const [promoCodes, setPromoCodes] = useState<(PromoCode & { redeemed_by_email?: string; redeemed_at?: string })[]>([]);
  const [codesLoading, setCodesLoading] = useState(false);
  const [codeFilter, setCodeFilter] = useState<'all' | 'available' | 'redeemed' | 'expired'>('all');

  const [formName, setFormName] = useState('');
  const [formDuration, setFormDuration] = useState('1');
  const [formExpiry, setFormExpiry] = useState('');
  const [formCodeType, setFormCodeType] = useState<'single' | 'bulk'>('bulk');
  const [formSingleCode, setFormSingleCode] = useState('');
  const [formSingleMaxUses, setFormSingleMaxUses] = useState('100');
  const [formBulkCount, setFormBulkCount] = useState('50');
  const [formPrefix, setFormPrefix] = useState('');
  const [creating, setCreating] = useState(false);

  const [editingAssignment, setEditingAssignment] = useState<string | null>(null);
  const [assignmentText, setAssignmentText] = useState('');

  const loadPromotions = useCallback(async () => {
    try {
      const data = await getPromotions();
      setPromotions(data);
    } catch (e) {
      console.error('[Promotions] Load error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadPromotions();
  }, [loadPromotions]);

  const loadCodes = useCallback(async (promoId: string) => {
    setCodesLoading(true);
    try {
      const data = await getPromotionCodes(promoId);
      setPromoCodes(data);
    } catch (e) {
      console.error('[Promotions] Load codes error:', e);
    } finally {
      setCodesLoading(false);
    }
  }, []);

  const handleCreate = async () => {
    if (!formName.trim()) {
      await alert({ title: 'Missing Name', message: 'Please enter a promotion name.', variant: 'warning' });
      return;
    }
    const duration = parseInt(formDuration, 10);
    if (!duration || duration < 1) {
      await alert({ title: 'Invalid Duration', message: 'Duration must be at least 1 month.', variant: 'warning' });
      return;
    }

    setCreating(true);
    try {
      const promo = await createPromotion({
        name: formName.trim(),
        duration_months: duration,
        expires_at: formExpiry ? new Date(formExpiry).toISOString() : null,
        created_by: user?.id || '',
      });

      if (formCodeType === 'single') {
        if (!formSingleCode.trim()) {
          await alert({ title: 'Missing Code', message: 'Please enter a promo code.', variant: 'warning' });
          setCreating(false);
          return;
        }
        await createSinglePromoCode({
          code: formSingleCode.trim(),
          promotion_id: promo.id,
          duration_months: duration,
          max_uses: parseInt(formSingleMaxUses, 10) || 100,
          expires_at: formExpiry ? new Date(formExpiry).toISOString() : null,
        });
        await alert({ title: 'Created', message: `Promotion "${formName}" created with code ${formSingleCode.toUpperCase()}.`, variant: 'success' });
      } else {
        const count = parseInt(formBulkCount, 10);
        if (!count || count < 1 || count > 500) {
          await alert({ title: 'Invalid Count', message: 'Number of codes must be between 1 and 500.', variant: 'warning' });
          setCreating(false);
          return;
        }
        await generateBulkCodes({
          promotion_id: promo.id,
          count,
          prefix: formPrefix.toUpperCase().trim(),
          duration_months: duration,
          expires_at: formExpiry ? new Date(formExpiry).toISOString() : null,
        });
        await alert({ title: 'Created', message: `Promotion "${formName}" created with ${count} unique codes.`, variant: 'success' });
      }

      setFormName('');
      setFormDuration('1');
      setFormExpiry('');
      setFormSingleCode('');
      setFormBulkCount('50');
      setFormPrefix('');
      setView('list');
      loadPromotions();
    } catch (e: any) {
      await alert({ title: 'Error', message: e.message || 'Failed to create promotion.', variant: 'warning' });
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (promo: Promotion) => {
    const action = promo.is_active ? 'disable' : 'enable';
    const ok = await confirm({
      title: `${action.charAt(0).toUpperCase() + action.slice(1)} Promotion`,
      message: `Are you sure you want to ${action} "${promo.name}"? This will ${action} all its codes.`,
      confirmText: action.charAt(0).toUpperCase() + action.slice(1),
      cancelText: 'Cancel',
      variant: promo.is_active ? 'danger' : 'info',
    });
    if (!ok) return;
    try {
      await togglePromotionActive(promo.id, !promo.is_active);
      loadPromotions();
      if (selectedPromo?.id === promo.id) {
        setSelectedPromo({ ...promo, is_active: !promo.is_active });
        loadCodes(promo.id);
      }
    } catch (e: any) {
      await alert({ title: 'Error', message: e.message, variant: 'warning' });
    }
  };

  const handleSaveAssignment = async (codeId: string) => {
    try {
      await updateCodeAssignment(codeId, assignmentText.trim());
      setEditingAssignment(null);
      if (selectedPromo) loadCodes(selectedPromo.id);
    } catch (e: any) {
      await alert({ title: 'Error', message: e.message, variant: 'warning' });
    }
  };

  const handleCopyAll = async () => {
    const allCodes = filteredCodes.map((c) => c.code).join('\n');
    try {
      await Clipboard.setStringAsync(allCodes);
      await alert({ title: 'Copied', message: `${filteredCodes.length} codes copied to clipboard.`, variant: 'success' });
    } catch {
      await alert({ title: 'Error', message: 'Failed to copy.', variant: 'warning' });
    }
  };

  const handleExportCSV = async () => {
    const csv = generateCSVContent(filteredCodes);
    if (Platform.OS === 'web') {
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${selectedPromo?.name || 'promo'}_codes.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } else {
      try {
        await Share.share({ message: csv, title: 'Promo Codes Export' });
      } catch {}
    }
  };

  const filteredCodes = promoCodes.filter((c) => {
    if (codeFilter === 'available') return c.current_uses === 0 && c.is_active;
    if (codeFilter === 'redeemed') return c.current_uses > 0;
    if (codeFilter === 'expired') return !c.is_active || (c.expires_at && new Date(c.expires_at) < new Date());
    return true;
  });

  const cardBg = isDark ? '#1a1a1a' : '#f5f5f5';
  const cardBorder = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
  const inputBg = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)';
  const inputBorder = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)';

  const renderList = () => (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: Spacing.md }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadPromotions(); }} tintColor={theme.text} />}
    >
      <Pressable
        style={[s.createBtn, { backgroundColor: '#ff6b5b' }]}
        onPress={() => setView('create')}
      >
        <Feather name="plus" size={16} color="#fff" />
        <ThemedText style={s.createBtnText}>New Promotion</ThemedText>
      </Pressable>

      {loading ? (
        <ActivityIndicator color={theme.text} style={{ marginTop: 40 }} />
      ) : promotions.length === 0 ? (
        <View style={[s.emptyCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
          <Feather name="tag" size={32} color={isDark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.15)'} />
          <ThemedText style={[s.emptyText, { color: isDark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.4)' }]}>
            No promotions yet. Create your first one.
          </ThemedText>
        </View>
      ) : (
        promotions.map((p) => (
          <Pressable
            key={p.id}
            style={[s.promoCard, { backgroundColor: cardBg, borderColor: cardBorder }]}
            onPress={() => { setSelectedPromo(p); setView('detail'); loadCodes(p.id); }}
          >
            <View style={s.promoCardHeader}>
              <View style={{ flex: 1 }}>
                <ThemedText style={[s.promoName, { color: theme.text }]}>{p.name}</ThemedText>
                <ThemedText style={[s.promoMeta, { color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.5)' }]}>
                  {p.duration_months} month{p.duration_months > 1 ? 's' : ''} premium
                  {p.expires_at ? ` · Expires ${new Date(p.expires_at).toLocaleDateString()}` : ''}
                </ThemedText>
              </View>
              <View style={[s.statusBadge, { backgroundColor: p.is_active ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)' }]}>
                <ThemedText style={{ fontSize: 11, fontWeight: '600', color: p.is_active ? '#22c55e' : '#ef4444' }}>
                  {p.is_active ? 'Active' : 'Disabled'}
                </ThemedText>
              </View>
            </View>
            <View style={s.promoStats}>
              <View style={s.statItem}>
                <ThemedText style={[s.statValue, { color: theme.text }]}>{p.total_codes || 0}</ThemedText>
                <ThemedText style={[s.statLabel, { color: isDark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.4)' }]}>Total</ThemedText>
              </View>
              <View style={s.statItem}>
                <ThemedText style={[s.statValue, { color: '#22c55e' }]}>{p.redeemed_count || 0}</ThemedText>
                <ThemedText style={[s.statLabel, { color: isDark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.4)' }]}>Redeemed</ThemedText>
              </View>
              <View style={s.statItem}>
                <ThemedText style={[s.statValue, { color: '#667eea' }]}>
                  {(p.total_codes || 0) > 0 ? Math.round(((p.redeemed_count || 0) / (p.total_codes || 1)) * 100) : 0}%
                </ThemedText>
                <ThemedText style={[s.statLabel, { color: isDark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.4)' }]}>Rate</ThemedText>
              </View>
            </View>
          </Pressable>
        ))
      )}
      <View style={{ height: 40 }} />
    </ScrollView>
  );

  const renderCreate = () => (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: Spacing.md }}>
      <ThemedText style={[s.fieldLabel, { color: theme.text }]}>Promotion Name</ThemedText>
      <TextInput
        style={[s.input, { backgroundColor: inputBg, borderColor: inputBorder, color: theme.text }]}
        value={formName}
        onChangeText={setFormName}
        placeholder="e.g., Instagram Paid Subscribers"
        placeholderTextColor={isDark ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.3)'}
        autoCorrect={false}
        spellCheck={false}
        textContentType="none"
      />

      <ThemedText style={[s.fieldLabel, { color: theme.text }]}>Duration (months of premium)</ThemedText>
      <TextInput
        style={[s.input, { backgroundColor: inputBg, borderColor: inputBorder, color: theme.text }]}
        value={formDuration}
        onChangeText={setFormDuration}
        placeholder="12"
        placeholderTextColor={isDark ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.3)'}
        keyboardType="number-pad"
        autoCorrect={false}
        spellCheck={false}
        textContentType="none"
      />

      <ThemedText style={[s.fieldLabel, { color: theme.text }]}>Expiration Date (optional)</ThemedText>
      <TextInput
        style={[s.input, { backgroundColor: inputBg, borderColor: inputBorder, color: theme.text }]}
        value={formExpiry}
        onChangeText={setFormExpiry}
        placeholder="YYYY-MM-DD"
        placeholderTextColor={isDark ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.3)'}
        autoCorrect={false}
        spellCheck={false}
        textContentType="none"
      />

      <ThemedText style={[s.fieldLabel, { color: theme.text, marginTop: Spacing.md }]}>Code Type</ThemedText>
      <View style={s.codeTypeRow}>
        <Pressable
          style={[s.codeTypeBtn, formCodeType === 'single' && s.codeTypeBtnActive]}
          onPress={() => setFormCodeType('single')}
        >
          <ThemedText style={[s.codeTypeBtnText, formCodeType === 'single' && { color: '#fff' }]}>
            Single Shared Code
          </ThemedText>
        </Pressable>
        <Pressable
          style={[s.codeTypeBtn, formCodeType === 'bulk' && s.codeTypeBtnActive]}
          onPress={() => setFormCodeType('bulk')}
        >
          <ThemedText style={[s.codeTypeBtnText, formCodeType === 'bulk' && { color: '#fff' }]}>
            Bulk Unique Codes
          </ThemedText>
        </Pressable>
      </View>

      {formCodeType === 'single' ? (
        <>
          <ThemedText style={[s.fieldLabel, { color: theme.text }]}>Promo Code</ThemedText>
          <TextInput
            style={[s.input, { backgroundColor: inputBg, borderColor: inputBorder, color: theme.text }]}
            value={formSingleCode}
            onChangeText={setFormSingleCode}
            placeholder="e.g., GYPSY2026"
            placeholderTextColor={isDark ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.3)'}
            autoCapitalize="characters"
            autoCorrect={false}
            spellCheck={false}
            textContentType="none"
          />
          <ThemedText style={[s.fieldLabel, { color: theme.text }]}>Max Uses</ThemedText>
          <TextInput
            style={[s.input, { backgroundColor: inputBg, borderColor: inputBorder, color: theme.text }]}
            value={formSingleMaxUses}
            onChangeText={setFormSingleMaxUses}
            placeholder="100"
            placeholderTextColor={isDark ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.3)'}
            keyboardType="number-pad"
            autoCorrect={false}
            spellCheck={false}
            textContentType="none"
          />
        </>
      ) : (
        <>
          <ThemedText style={[s.fieldLabel, { color: theme.text }]}>Number of Codes</ThemedText>
          <TextInput
            style={[s.input, { backgroundColor: inputBg, borderColor: inputBorder, color: theme.text }]}
            value={formBulkCount}
            onChangeText={setFormBulkCount}
            placeholder="50"
            placeholderTextColor={isDark ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.3)'}
            keyboardType="number-pad"
            autoCorrect={false}
            spellCheck={false}
            textContentType="none"
          />
          <ThemedText style={[s.fieldLabel, { color: theme.text }]}>Code Prefix (optional)</ThemedText>
          <TextInput
            style={[s.input, { backgroundColor: inputBg, borderColor: inputBorder, color: theme.text }]}
            value={formPrefix}
            onChangeText={setFormPrefix}
            placeholder="e.g., GYPSY"
            placeholderTextColor={isDark ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.3)'}
            autoCapitalize="characters"
            autoCorrect={false}
            spellCheck={false}
            textContentType="none"
          />
          <ThemedText style={[s.fieldHint, { color: isDark ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.35)' }]}>
            Codes will be formatted as PREFIX-XXXX (e.g., GYPSY-A7X2). Leave blank for random 8-character codes.
          </ThemedText>
        </>
      )}

      <Pressable
        style={[s.submitBtn, creating && { opacity: 0.6 }]}
        onPress={handleCreate}
        disabled={creating}
      >
        {creating ? (
          <ActivityIndicator color="#fff" size="small" />
        ) : (
          <>
            <Feather name="check" size={16} color="#fff" />
            <ThemedText style={s.submitBtnText}>Create Promotion</ThemedText>
          </>
        )}
      </Pressable>
      <View style={{ height: 40 }} />
    </ScrollView>
  );

  const renderDetail = () => {
    if (!selectedPromo) return null;
    const available = promoCodes.filter((c) => c.current_uses === 0 && c.is_active).length;
    const redeemed = promoCodes.filter((c) => c.current_uses > 0).length;
    const rate = promoCodes.length > 0 ? Math.round((redeemed / promoCodes.length) * 100) : 0;

    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: Spacing.md }}>
        <View style={[s.detailHeader, { backgroundColor: cardBg, borderColor: cardBorder }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <ThemedText style={[s.promoName, { color: theme.text, fontSize: 18 }]}>{selectedPromo.name}</ThemedText>
            <View style={[s.statusBadge, { backgroundColor: selectedPromo.is_active ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)' }]}>
              <ThemedText style={{ fontSize: 11, fontWeight: '600', color: selectedPromo.is_active ? '#22c55e' : '#ef4444' }}>
                {selectedPromo.is_active ? 'Active' : 'Disabled'}
              </ThemedText>
            </View>
          </View>
          <ThemedText style={[s.promoMeta, { color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.5)', marginTop: 4 }]}>
            {selectedPromo.duration_months} month{selectedPromo.duration_months > 1 ? 's' : ''} premium
            {selectedPromo.expires_at ? ` · Expires ${new Date(selectedPromo.expires_at).toLocaleDateString()}` : ''}
          </ThemedText>

          <View style={[s.promoStats, { marginTop: Spacing.md }]}>
            <View style={s.statItem}>
              <ThemedText style={[s.statValue, { color: theme.text }]}>{promoCodes.length}</ThemedText>
              <ThemedText style={[s.statLabel, { color: isDark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.4)' }]}>Total</ThemedText>
            </View>
            <View style={s.statItem}>
              <ThemedText style={[s.statValue, { color: '#22c55e' }]}>{redeemed}</ThemedText>
              <ThemedText style={[s.statLabel, { color: isDark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.4)' }]}>Redeemed</ThemedText>
            </View>
            <View style={s.statItem}>
              <ThemedText style={[s.statValue, { color: '#667eea' }]}>{available}</ThemedText>
              <ThemedText style={[s.statLabel, { color: isDark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.4)' }]}>Available</ThemedText>
            </View>
            <View style={s.statItem}>
              <ThemedText style={[s.statValue, { color: '#ff6b5b' }]}>{rate}%</ThemedText>
              <ThemedText style={[s.statLabel, { color: isDark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.4)' }]}>Rate</ThemedText>
            </View>
          </View>
        </View>

        <View style={s.actionRow}>
          <Pressable style={[s.actionBtn, { backgroundColor: '#667eea' }]} onPress={handleCopyAll}>
            <Feather name="copy" size={14} color="#fff" />
            <ThemedText style={s.actionBtnText}>Copy All</ThemedText>
          </Pressable>
          <Pressable style={[s.actionBtn, { backgroundColor: '#22c55e' }]} onPress={handleExportCSV}>
            <Feather name="download" size={14} color="#fff" />
            <ThemedText style={s.actionBtnText}>Export CSV</ThemedText>
          </Pressable>
          <Pressable
            style={[s.actionBtn, { backgroundColor: selectedPromo.is_active ? '#ef4444' : '#22c55e' }]}
            onPress={() => handleToggleActive(selectedPromo)}
          >
            <Feather name={selectedPromo.is_active ? 'x-circle' : 'check-circle'} size={14} color="#fff" />
            <ThemedText style={s.actionBtnText}>{selectedPromo.is_active ? 'Disable' : 'Enable'}</ThemedText>
          </Pressable>
        </View>

        <View style={s.filterRow}>
          {(['all', 'available', 'redeemed', 'expired'] as const).map((f) => (
            <Pressable
              key={f}
              style={[s.filterBtn, codeFilter === f && s.filterBtnActive]}
              onPress={() => setCodeFilter(f)}
            >
              <ThemedText style={[s.filterBtnText, codeFilter === f && { color: '#fff' }]}>
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </ThemedText>
            </Pressable>
          ))}
        </View>

        {codesLoading ? (
          <ActivityIndicator color={theme.text} style={{ marginTop: 30 }} />
        ) : filteredCodes.length === 0 ? (
          <ThemedText style={[s.emptyText, { color: isDark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.4)', textAlign: 'center', marginTop: 30 }]}>
            No codes match this filter.
          </ThemedText>
        ) : (
          filteredCodes.map((c) => {
            const isRedeemed = c.current_uses > 0;
            const isExpired = !c.is_active || (c.expires_at && new Date(c.expires_at) < new Date());
            return (
              <View key={c.id} style={[s.codeRow, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                <View style={s.codeRowTop}>
                  <ThemedText style={[s.codeText, { color: theme.text }]}>{c.code}</ThemedText>
                  <View style={[s.statusBadge, {
                    backgroundColor: isRedeemed ? 'rgba(34,197,94,0.15)' : isExpired ? 'rgba(239,68,68,0.15)' : 'rgba(102,126,234,0.15)',
                  }]}>
                    <ThemedText style={{
                      fontSize: 10,
                      fontWeight: '600',
                      color: isRedeemed ? '#22c55e' : isExpired ? '#ef4444' : '#667eea',
                    }}>
                      {isRedeemed ? 'Redeemed' : isExpired ? 'Expired' : 'Available'}
                    </ThemedText>
                  </View>
                </View>
                {editingAssignment === c.id ? (
                  <View style={s.assignRow}>
                    <TextInput
                      style={[s.assignInput, { backgroundColor: inputBg, borderColor: inputBorder, color: theme.text }]}
                      value={assignmentText}
                      onChangeText={setAssignmentText}
                      placeholder="Instagram username or label"
                      placeholderTextColor={isDark ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.3)'}
                      autoCorrect={false}
                      spellCheck={false}
                      textContentType="none"
                      autoFocus
                    />
                    <Pressable style={s.assignSaveBtn} onPress={() => handleSaveAssignment(c.id)}>
                      <Feather name="check" size={14} color="#fff" />
                    </Pressable>
                    <Pressable style={s.assignCancelBtn} onPress={() => setEditingAssignment(null)}>
                      <Feather name="x" size={14} color="#ff6b5b" />
                    </Pressable>
                  </View>
                ) : (
                  <Pressable
                    style={s.assignLabel}
                    onPress={() => { setEditingAssignment(c.id); setAssignmentText(c.assigned_to || ''); }}
                  >
                    <Feather name="user" size={12} color={isDark ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.3)'} />
                    <ThemedText style={[s.assignLabelText, { color: c.assigned_to ? (isDark ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.5)') : (isDark ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.2)') }]}>
                      {c.assigned_to || 'Tap to assign'}
                    </ThemedText>
                  </Pressable>
                )}
                {isRedeemed && c.redeemed_by_email ? (
                  <ThemedText style={[s.redeemedInfo, { color: isDark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.35)' }]}>
                    Redeemed by {c.redeemed_by_email} on {c.redeemed_at ? new Date(c.redeemed_at).toLocaleDateString() : ''}
                  </ThemedText>
                ) : null}
              </View>
            );
          })
        )}
        <View style={{ height: 40 }} />
      </ScrollView>
    );
  };

  const headerTitle = view === 'list' ? 'Promotions' : view === 'create' ? 'New Promotion' : selectedPromo?.name || 'Promotion';

  return (
    <View style={[s.root, { backgroundColor: theme.background }]}>
      <AppHeader
        title={headerTitle}
        mode={view === 'list' ? 'tab' : 'back'}
        onBack={() => {
          if (view === 'detail') { setView('list'); setSelectedPromo(null); }
          else if (view === 'create') { setView('list'); }
        }}
      />
      {view === 'list' ? renderList() : view === 'create' ? renderCreate() : renderDetail()}
    </View>
  );
};

const s = StyleSheet.create({
  root: { flex: 1 },
  createBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: BorderRadius.lg,
    marginBottom: Spacing.md,
  },
  createBtnText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    gap: 12,
  },
  emptyText: { fontSize: 14, textAlign: 'center' },
  promoCard: {
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  promoCardHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  promoName: { fontSize: 16, fontWeight: '700' },
  promoMeta: { fontSize: 13, marginTop: 2 },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  promoStats: {
    flexDirection: 'row',
    marginTop: Spacing.sm,
    gap: Spacing.md,
  },
  statItem: { alignItems: 'center' },
  statValue: { fontSize: 18, fontWeight: '700' },
  statLabel: { fontSize: 11, marginTop: 2 },
  fieldLabel: { fontSize: 14, fontWeight: '600', marginBottom: 6, marginTop: Spacing.sm },
  fieldHint: { fontSize: 12, marginTop: 4 },
  input: {
    height: 46,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  codeTypeRow: { flexDirection: 'row', gap: 8, marginBottom: Spacing.sm },
  codeTypeBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: BorderRadius.md,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  codeTypeBtnActive: { backgroundColor: '#667eea', borderColor: '#667eea' },
  codeTypeBtnText: { fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.6)' },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 50,
    borderRadius: BorderRadius.lg,
    backgroundColor: '#ff6b5b',
    marginTop: Spacing.lg,
  },
  submitBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  detailHeader: {
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  actionRow: { flexDirection: 'row', gap: 8, marginBottom: Spacing.sm },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    borderRadius: BorderRadius.md,
  },
  actionBtnText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  filterRow: { flexDirection: 'row', gap: 6, marginBottom: Spacing.md },
  filterBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  filterBtnActive: { backgroundColor: '#667eea' },
  filterBtnText: { fontSize: 12, fontWeight: '600', color: 'rgba(255,255,255,0.5)' },
  codeRow: {
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    padding: 12,
    marginBottom: 6,
  },
  codeRowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  codeText: { fontSize: 15, fontWeight: '700', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  assignRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  assignInput: {
    flex: 1,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    fontSize: 13,
  },
  assignSaveBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: '#22c55e',
    alignItems: 'center',
    justifyContent: 'center',
  },
  assignCancelBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: 'rgba(255,107,91,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  assignLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  assignLabelText: { fontSize: 12 },
  redeemedInfo: { fontSize: 11, marginTop: 4 },
});
