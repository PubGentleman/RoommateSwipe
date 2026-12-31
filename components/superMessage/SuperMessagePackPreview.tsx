import React, { useContext, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { NavigationContext } from '@react-navigation/core';
import UpgradeB8Sheet, { UpgradeB8Content } from '../batch8/UpgradeB8Sheet';
import { B8 } from '../batch8/b8primitives';

export function SuperMessagePackPreview({ onClose, inModal = false }: { onClose: () => void; inModal?: boolean }) {
  const navigation = useContext(NavigationContext) as any;
  return (
    <UpgradeB8Content
      onClose={onClose}
      testID={inModal ? 'super-message-plan-pack-sheet' : 'super-message-pack-sheet'}
      closeTestID="super-pack-preview-close"
      onCompare={navigation ? () => {
        onClose();
        navigation.navigate(Platform.OS === 'web' ? 'WebPlans' : 'Plans');
      } : undefined}
    />
  );
}

export function SuperMessagePackPreviewLink() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" style={st.link} testID="super-plan-view-packs">
        <Text style={st.linkText}>View Super message packs</Text>
      </Pressable>
      <UpgradeB8PackModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function UpgradeB8PackModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigation = useContext(NavigationContext) as any;
  return (
    <UpgradeB8Sheet
      visible={open}
      onClose={onClose}
      testID="super-message-plan-pack-sheet"
      closeTestID="super-pack-preview-close"
      onCompare={navigation ? () => {
        onClose();
        navigation.navigate(Platform.OS === 'web' ? 'WebPlans' : 'Plans');
      } : undefined}
    />
  );
}

const st = StyleSheet.create({
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { minHeight: 20, fontSize: 14, fontWeight: '600', color: B8.link, textDecorationLine: 'underline' },
});
