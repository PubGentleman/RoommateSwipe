/** CTO-66: page frame for boost screens on web (WebPage + back/title) and a plain frame on native. */
import React from 'react';
import { View, Text, ScrollView, Pressable, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { WebPage } from './_shell';
import { BODY, DISPLAY, T, useBoostLayout } from '../../components/boost/BoostKit';

export function BoostWebFrame({ title, children, testID }: { title: string; children: React.ReactNode; testID?: string }) {
  const navigation = useNavigation<any>();
  const { desktop } = useBoostLayout();
  const body = (
    <ScrollView style={{ flex: 1, backgroundColor: T.canvas }} contentContainerStyle={{ padding: desktop ? 28 : 16, paddingBottom: 96 }} testID={testID}>
      <View style={{ width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 8 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => { try { if (navigation.canGoBack?.()) navigation.goBack(); else navigation.navigate((Platform.OS === 'web' ? 'WebProfile' : 'ProfileMain') as never); } catch { /* */ } }}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -10 }}
          >
            <Feather name="arrow-left" size={22} color={T.ink} />
          </Pressable>
          <Text accessibilityRole="header" style={[DISPLAY, { fontSize: 22, lineHeight: 28, color: T.ink }]}>{title}</Text>
        </View>
        {children}
      </View>
    </ScrollView>
  );
  return Platform.OS === 'web' ? <WebPage bg={T.canvas}>{body}</WebPage> : body;
}
