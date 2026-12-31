import React from 'react';
import { View, Text, Pressable, ScrollView, Platform, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { WebPage } from '../../screens/web/_shell';
import { B8, DISPLAY, useB8Wide, b8PageStyles as st } from './b8primitives';

export * from './b8primitives';

/** Page frame: web uses the shared WebPage shell (sidebar + top bar); native uses a back header. */
export function B8Page({ title, children, back, testID }: { title: string; children: React.ReactNode; back?: { web: string; native: string }; testID?: string }) {
  const navigation = useNavigation<any>();
  const wide = useB8Wide();
  const goBack = () => {
    try {
      if (navigation.canGoBack?.()) navigation.goBack();
      else navigation.navigate((Platform.OS === 'web' ? back?.web : back?.native) ?? (Platform.OS === 'web' ? 'WebSettings' : 'Settings') as any);
    } catch { /* no-op */ }
  };
  if (Platform.OS === 'web') {
    return (
      <WebPage bg={B8.canvas}>
        <ScrollView style={{ flex: 1, backgroundColor: B8.canvas }} contentContainerStyle={[st.page, wide ? st.pageWide : null]} testID={testID}>
          {wide ? <Text style={[st.h1, DISPLAY]} accessibilityRole="header">{title}</Text> : (
            <View style={st.mobileTitleRow}>
              <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel="Back" style={st.iconBtn} testID="b8-back">
                <Feather name="arrow-left" size={20} color={B8.ink} />
              </Pressable>
              <Text style={[st.mobileTitle, DISPLAY]} accessibilityRole="header">{title}</Text>
            </View>
          )}
          {children}
        </ScrollView>
      </WebPage>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: B8.canvas }} testID={testID}>
      <View style={st.nativeHeader}>
        <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel="Back" style={st.iconBtn} testID="b8-back">
          <Feather name="arrow-left" size={20} color={B8.ink} />
        </Pressable>
        <Text style={[st.mobileTitle, DISPLAY]} accessibilityRole="header" numberOfLines={1}>{title}</Text>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView contentContainerStyle={[st.page, { paddingBottom: 120 }]}>{children}</ScrollView>
    </View>
  );
}

