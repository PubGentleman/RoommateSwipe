import { View, type ViewProps } from "react-native";

import { useTheme } from "@/hooks/useTheme";

export type ThemedViewProps = ViewProps & {
  darkColor?: string;
  lightColor?: string;
};

export function ThemedView({
  style,
  darkColor,
  ...otherProps
}: ThemedViewProps) {
  const { theme } = useTheme();
  const backgroundColor = darkColor || theme.backgroundRoot;

  return <View style={[{ backgroundColor }, style]} {...otherProps} />;
}
