import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { INVITE_COPY } from '../../constants/boostDraftStrings';
import { BODY, T } from './BoostKit';

export default function InviteQr({ link }: { link: string }) {
  const [qr, setQr] = useState<{ link: string; size: number; path: string } | null>(null);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    let live = true;
    if (!link) return;
    setFailed('');
    void import('uqr').then(({ encode }) => {
      const result = encode(link, { ecc: 'M', border: 4, boostEcc: false });
      let path = '';
      result.data.forEach((row, y) => row.forEach((dark, x) => { if (dark) path += 'M' + x + ' ' + y + 'h1v1h-1z'; }));
      if (live) setQr({ link, size: result.size, path });
    }).catch(() => { if (live) setFailed(link); });
    return () => { live = false; };
  }, [link]);

  if (link && failed === link) return <Text style={[BODY, { width: 160, fontSize: 14, lineHeight: 21, color: T.ink2 }]}>{INVITE_COPY.qrError}</Text>;
  if (!link || !qr || qr.link !== link) return <View aria-hidden style={{ width: 160, height: 160, borderRadius: 8, backgroundColor: T.track }} />;
  return (
    <View accessible accessibilityRole="image" aria-label={INVITE_COPY.a11yQr} style={{ width: 160, height: 160, backgroundColor: '#FFFFFF', borderRadius: 8, overflow: 'hidden' }}>
      <Svg width={160} height={160} viewBox={'0 0 ' + qr.size + ' ' + qr.size}>
        <Rect x={0} y={0} width={qr.size} height={qr.size} fill="#FFFFFF" />
        <Path d={qr.path} fill="#111111" {...({ shapeRendering: "crispEdges" } as object)} />
      </Svg>
    </View>
  );
}
