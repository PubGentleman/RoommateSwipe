import { ScrollViewProps, StyleSheet } from "react-native";
import Animated from "react-native-reanimated";

import { useTheme } from "@/hooks/useTheme";
import { useScreenInsets } from "@/hooks/useScreenInsets";
import { Spacing } from "@/constants/theme";
import { useTabBarScrollHandler } from "@/contexts/TabBarVisibilityContext";

export function ScreenScrollView({
  children,
  contentContainerStyle,
  style,
  onScroll,
  ...scrollViewProps
}: ScrollViewProps) {
  const { theme } = useTheme();
  const { paddingTop, paddingBottom, scrollInsetBottom } = useScreenInsets();
  const scrollHandler = useTabBarScrollHandler();

  return (
    <Animated.ScrollView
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
      {...scrollViewProps}
    >
      {children}
    </Animated.ScrollView>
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
