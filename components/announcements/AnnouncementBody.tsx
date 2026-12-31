import React, { useMemo } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { parseAnnouncementMarkdown } from '../../supabase/functions/_shared/announcementMarkdown.ts';
import { openAnnouncementLink } from './announcementLinks';

export default function AnnouncementBody({ body, style, numberOfLines, interactive = true, testID }: {
  body: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  interactive?: boolean;
  testID?: string;
}) {
  const runs = useMemo(() => parseAnnouncementMarkdown(body), [body]);
  return (
    <Text style={style} numberOfLines={numberOfLines} testID={testID}>
      {runs.map((r, i) => {
        const format: TextStyle = {
          ...(r.bold ? { fontWeight: '700' as const } : {}),
          ...(r.italic ? { fontStyle: 'italic' as const } : {}),
          ...(r.path ? { color: '#C62F28', textDecorationLine: 'underline' as const } : {}),
        };
        const path = r.path;
        return (
          <Text key={i} style={format}
            accessibilityRole={path ? 'link' : undefined}
            onPress={path && interactive ? (e: any) => { e?.stopPropagation?.(); openAnnouncementLink(path); } : undefined}>
            {r.text}
          </Text>
        );
      })}
    </Text>
  );
}
