import React from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useAuth } from '../../contexts/AuthContext';
import { useG1Group } from '../../hooks/useG1Group';
import { isHostView } from '../../utils/groupG1';
import { G1GroupCard, type G1GroupCardProps } from './G1GroupCard';

/** G1 card that fills in live member photos, lifestyle and fit for the signed-in viewer. */
export function LiveG1Card({ withFit, live = true, ...props }: G1GroupCardProps & { withFit?: boolean; live?: boolean }) {
  const { user } = useAuth();
  const host = isHostView(props.variant, user);
  const { group } = useG1Group(props.group, user, { host, withFit: withFit ?? (props.variant !== 'mine' && !host), enabled: live });
  return <G1GroupCard {...props} group={group} variant={host ? 'host' : props.variant} />;
}

/** Responsive G1 grid: one column on phones, up to three on desktop. */
export function G1Grid({ children, max = 3, min = 340 }: { children: React.ReactNode; max?: number; min?: number }) {
  const { width } = useWindowDimensions();
  const [w, setW] = React.useState(0);
  const avail = w || width;
  const cols = Math.max(1, Math.min(max, Math.floor((avail + 16) / (min + 16))));
  const cell = cols === 1 ? '100%' : Math.floor((avail - 16 * (cols - 1)) / cols);
  return (
    <View onLayout={(e) => setW(Math.floor(e.nativeEvent.layout.width))} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start', width: '100%' }}>
      {React.Children.toArray(children).map((c: any, i) => <View key={c?.key ?? i} style={{ width: cell as any, maxWidth: '100%' }}>{c}</View>)}
    </View>
  );
}

export default LiveG1Card;
