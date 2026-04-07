import React from 'react';
import { View, StyleSheet, Platform, useWindowDimensions } from 'react-native';

const MAX_CONTENT_WIDTH = 1200;
const SIDEBAR_BREAKPOINT = 1024;

export const useIsWeb = () => Platform.OS === 'web';
export const useIsDesktop = () => {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= 768;
};
export const useIsWideDesktop = () => {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= SIDEBAR_BREAKPOINT;
};

interface WebLayoutProps {
  children: React.ReactNode;
  maxWidth?: number;
  noPadding?: boolean;
}

export function WebLayout({ children, maxWidth = MAX_CONTENT_WIDTH, noPadding }: WebLayoutProps) {
  if (Platform.OS !== 'web') return <>{children}</>;

  return (
    <View style={styles.outer}>
      <View style={[styles.inner, { maxWidth }, noPadding && { paddingHorizontal: 0 }]}>
        {children}
      </View>
    </View>
  );
}

export function WebContentContainer({ children, maxWidth = 600 }: { children: React.ReactNode; maxWidth?: number }) {
  if (Platform.OS !== 'web') return <>{children}</>;

  return (
    <View style={[styles.contentInner, { maxWidth }]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    flex: 1,
    alignItems: 'center',
  },
  inner: {
    flex: 1,
    width: '100%' as any,
    paddingHorizontal: 16,
  },
  contentInner: {
    width: '100%' as any,
    alignSelf: 'center',
  },
});
