/**
 * Settings: optional Pi chat-learning opt-in toggle (QA Pass 14 Bug #3).
 * ConsentGate promises "You can change this any time in Settings."
 * Reads users.pi_chat_learning_opt_in via get_my_user() and writes via public.set_pi_chat_learning(boolean).
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Switch } from 'react-native';
import { useAuth } from '../contexts/AuthContext';
import { fetchMyUserRow } from '../lib/publicColumns';
import { supabase } from '../lib/supabase';
import { SETTINGS_TOGGLE_COLORS } from '../constants/settingsToggleColors';

export function PiLearningSettingsToggle({ ink = '#111111', muted = '#4B5563', onChange }: { ink?: string; muted?: string; onChange?: (on: boolean) => void }) {
  const { user } = useAuth();
  const [on, setOn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!user?.id) { setLoading(false); return; }
    setLoading(true);
    setError(null);
    fetchMyUserRow()
      .then(({ data }) => {
        if (!cancelled && data) { setOn(data.pi_chat_learning_opt_in === true); onChange?.(data.pi_chat_learning_opt_in === true); }
      })
      .catch(() => { /* leave default OFF */ })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [user?.id]);

  if (!user?.id) return null;

  const flip = async (next: boolean) => {
    const prev = on;
    setOn(next);
    setSaving(true);
    setError(null);
    try {
      const { error: rpcErr } = await (supabase as any).rpc('set_pi_chat_learning', { p_on: next });
      if (rpcErr) throw rpcErr;
      onChange?.(next);
    } catch {
      setOn(prev);
      setError('Could not save this setting. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View testID="settings-pi-learning" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, minHeight: 44 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: ink }}>Let Pi learn from my chats</Text>
        <Text style={{ fontSize: 14, color: muted, marginTop: 2, lineHeight: 20 }}>
          Optional, and off unless you turn it on. Separate from accepting the Terms. Lets Pi learn from your chats to give better suggestions when that feature launches. Pi does not read chats today. Turn it off here any time.
        </Text>
        {error ? <Text style={{ fontSize: 14, color: '#B91C1C', marginTop: 4 }}>{error}</Text> : null}
      </View>
      <View style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Switch
        testID="settings-pi-learning-toggle"
        value={on}
        disabled={loading || saving}
        onValueChange={(v) => { void flip(v); }}
        trackColor={{ false: SETTINGS_TOGGLE_COLORS.trackOff, true: SETTINGS_TOGGLE_COLORS.trackOn }}
        thumbColor={SETTINGS_TOGGLE_COLORS.thumb}
        {...({ activeThumbColor: SETTINGS_TOGGLE_COLORS.thumb } as any)}
        accessibilityLabel="Let Pi learn from my chats"
      />
      </View>
    </View>
  );
}
