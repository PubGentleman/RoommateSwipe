import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform, type LayoutChangeEvent } from 'react-native';
import { EXISTING_SIGNUP_MESSAGE } from '../../utils/authRecoveryGuidance';

/**
 * Designer spec (Dec 30 2026) for the existing-account box on the sign-up screen.
 * Shared by web and native so both platforms match.
 */
const INTER = Platform.OS === 'web'
  ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any)
  : ({ fontFamily: 'Inter-Regular' } as any);
const INTER_600 = Platform.OS === 'web'
  ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any)
  : ({ fontFamily: 'Inter-SemiBold' } as any);

const webUnderline = Platform.OS === 'web'
  ? ({ textDecorationThickness: '1px', textUnderlineOffset: '3px' } as any)
  : null;

function ActionLink({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  const [focused, setFocused] = React.useState(false);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ hovered, pressed }: any) => [
        s.link,
        focused && Platform.OS === 'web' ? s.linkFocusArea : null,
        // keep hover/pressed colour on the text via child style below
        (hovered || pressed) ? s.linkActive : null,
      ]}
    >
      {({ hovered, pressed }: any) => (
        <Text style={[s.linkText, INTER_600, webUnderline, focused && Platform.OS === 'web' ? s.linkFocused : null, (hovered || pressed) ? s.linkTextActive : null]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function ExistingAccountNotice({ onLogIn, onResetPassword, onLayout }: { onLogIn: () => void; onResetPassword: () => void; onLayout?: (e: LayoutChangeEvent) => void }) {
  return (
    <View testID="signup-existing-account-actions" style={s.box} onLayout={onLayout}>
      <Text
        accessibilityRole="alert"
        {...(Platform.OS === 'web' ? ({ role: 'alert' } as any) : { accessibilityLiveRegion: 'polite' as const })}
        style={[s.message, INTER]}
      >
        {EXISTING_SIGNUP_MESSAGE}
      </Text>
      <View style={s.row}>
        <ActionLink label="Log in" onPress={onLogIn} testID="signup-existing-login" />
        <ActionLink label="Reset password" onPress={onResetPassword} testID="signup-existing-reset" />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  box: {
    width: '100%',
    alignSelf: 'stretch',
    backgroundColor: '#FFF1EF',
    borderWidth: 1,
    borderColor: 'rgba(198,47,40,0.30)',
    borderRadius: 12,
    paddingTop: 12,
    paddingHorizontal: 16,
    paddingBottom: 4,
    marginTop: 24,
    marginBottom: 16,
  },
  message: {
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 20,
    color: '#111111',
    textAlign: 'left',
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    alignItems: 'center',
    columnGap: 16,
  },
  link: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    alignItems: 'flex-start',
    borderRadius: 6,
  },
  linkActive: {},
  linkFocusArea: {
    outlineStyle: 'none',
  } as any,
  linkFocused: {
    outlineStyle: 'solid',
    outlineWidth: 2,
    outlineColor: '#111111',
    outlineOffset: 4,
    borderRadius: 6,
  } as any,
  linkText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#C62F28',
    textDecorationLine: 'underline',
    textAlign: 'left',
  },
  linkTextActive: {
    color: '#111111',
  },
});
