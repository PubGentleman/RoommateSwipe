import React from "react";
import { FlatListProps, StyleSheet, FlatList } from "react-native";
import Animated from "react-native-reanimated";

import { useTheme } from "@/hooks/useTheme";
import { useScreenInsets } from "@/hooks/useScreenInsets";
import { Spacing } from "@/constants/theme";
import { useTabBarScrollHandler } from "@/contexts/TabBarVisibilityContext";

const AnimatedFlatList = Animated.createAnimatedComponent(FlatList) as unknown as <T>(
  props: FlatListProps<T> & { onScroll?: any; scrollEventThrottle?: number }
) => React.ReactElement;

export function ScreenFlatList<T>({
  contentContainerStyle,
  style,
  onScroll,
  ...flatListProps
}: FlatListProps<T>) {
  const { theme } = useTheme();
  const { paddingTop, paddingBottom, scrollInsetBottom } = useScreenInsets();
  const scrollHandler = useTabBarScrollHandler();

  return (
    <AnimatedFlatList<T>
      style={[
        styles.container,
        { backgroundColor: theme.backgroundRoot },
        style,
      ]}
      contentContainerStyle={[
        {
          paddingTop,
          paddingBottom,
        },
        styles.contentContainer,
        contentContainerStyle,
      ]}
      scrollIndicatorInsets={{ bottom: scrollInsetBottom }}
      onScroll={onScroll ?? scrollHandler}
      scrollEventThrottle={16}
      {...flatListProps}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: Spacing.xl,
  },
});
