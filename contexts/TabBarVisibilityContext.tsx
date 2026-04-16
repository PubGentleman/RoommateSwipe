import React, { createContext, useContext, useMemo } from 'react';
import { Platform, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import {
  useSharedValue,
  withTiming,
  SharedValue,
  useAnimatedScrollHandler,
} from 'react-native-reanimated';

const HIDE_OFFSET = 120;
const SCROLL_THRESHOLD = 6;

type TabBarVisibilityValue = {
  offset: SharedValue<number>;
  show: () => void;
  hide: () => void;
};

const TabBarVisibilityContext = createContext<TabBarVisibilityValue | null>(null);

export function TabBarVisibilityProvider({ children }: { children: React.ReactNode }) {
  const offset = useSharedValue(0);

  const value = useMemo<TabBarVisibilityValue>(
    () => ({
      offset,
      show: () => {
        offset.value = withTiming(0, { duration: 180 });
      },
      hide: () => {
        offset.value = withTiming(HIDE_OFFSET, { duration: 180 });
      },
    }),
    [offset],
  );

  return (
    <TabBarVisibilityContext.Provider value={value}>
      {children}
    </TabBarVisibilityContext.Provider>
  );
}

export function useTabBarVisibility(): TabBarVisibilityValue | null {
  return useContext(TabBarVisibilityContext);
}

/**
 * Returns a Reanimated scroll handler that hides the tab bar when the user
 * scrolls down and reveals it again when they scroll up or stop near the top.
 * Safe to call outside of a provider — falls back to a no-op handler.
 */
export function useTabBarScrollHandler() {
  const ctx = useContext(TabBarVisibilityContext);
  const lastY = useSharedValue(0);

  const handler = useAnimatedScrollHandler({
    onScroll: (event) => {
      if (!ctx) return;
      const y = event.contentOffset.y;
      const dy = y - lastY.value;
      if (y <= 0) {
        ctx.offset.value = withTiming(0, { duration: 180 });
      } else if (dy > SCROLL_THRESHOLD) {
        ctx.offset.value = withTiming(HIDE_OFFSET, { duration: 180 });
      } else if (dy < -SCROLL_THRESHOLD) {
        ctx.offset.value = withTiming(0, { duration: 180 });
      }
      lastY.value = y;
    },
    onBeginDrag: (event) => {
      lastY.value = event.contentOffset.y;
    },
    onEndDrag: (event) => {
      if (!ctx) return;
      if (event.contentOffset.y <= 0) {
        ctx.offset.value = withTiming(0, { duration: 180 });
      }
    },
  });

  return handler;
}

/**
 * Non-worklet fallback for non-Reanimated scroll views (e.g. plain RN ScrollView
 * passed an onScroll prop). Drives the same shared value with JS callbacks.
 */
export function useTabBarOnScroll() {
  const ctx = useContext(TabBarVisibilityContext);
  const last = React.useRef(0);
  return React.useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!ctx) return;
      const y = e.nativeEvent.contentOffset.y;
      const dy = y - last.current;
      if (y <= 0) {
        ctx.offset.value = withTiming(0, { duration: 180 });
      } else if (dy > SCROLL_THRESHOLD) {
        ctx.offset.value = withTiming(HIDE_OFFSET, { duration: 180 });
      } else if (dy < -SCROLL_THRESHOLD) {
        ctx.offset.value = withTiming(0, { duration: 180 });
      }
      last.current = y;
    },
    [ctx],
  );
}

// Avoid unused import warning on platforms that don't need it
void Platform;
