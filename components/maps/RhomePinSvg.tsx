import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { MAP_PIN_SVGS, type MapPinGlyphKey } from '../../constants/mapPinSpec';

/**
 * Renders Designer's verbatim pixel-snapped SVG pin (28x28 mini POI pin or 40x50 coral π hero pin)
 * as pure vector graphics at device pixel ratio across mobile web, desktop web, iOS, and Android.
 */
export function RhomePinSvg({
  glyph,
  selected = false,
  testID,
}: {
  glyph: MapPinGlyphKey;
  selected?: boolean;
  testID?: string;
}) {
  const spec = MAP_PIN_SVGS[glyph] ?? MAP_PIN_SVGS.fallback;
  const isHero = glyph === 'hero-pi';

  const svgNode = (
    <Svg width={spec.width} height={spec.height} viewBox={`0 0 ${spec.width} ${spec.height}`}>
      {spec.heroPath ? (
        <Path
          d={spec.heroPath.d}
          fill={spec.heroPath.fill}
          stroke={spec.heroPath.stroke}
          strokeWidth={spec.heroPath.strokeWidth}
        />
      ) : null}
      {spec.outerCircles.map((c, idx) => (
        <Circle key={'oc-' + idx} cx={c.cx} cy={c.cy} r={c.r} fill={c.fill} />
      ))}
      <G x={spec.glyphOffset[0]} y={spec.glyphOffset[1]}>
        {spec.glyphPaths.map((p, idx) => (
          <Path
            key={'gp-' + idx}
            d={p.d}
            fill={p.fill ?? '#111111'}
            fillRule={p.fillRule}
            stroke={p.stroke}
            strokeWidth={p.strokeWidth}
          />
        ))}
        {spec.glyphCircles.map((c, idx) => (
          <Circle key={'gc-' + idx} cx={c.cx} cy={c.cy} r={c.r} fill={c.fill} />
        ))}
      </G>
    </Svg>
  );

  if (isHero) {
    return (
      <View style={{ width: 40, height: 50 }} pointerEvents="none" testID={testID ?? 'minimap-home-pin'}>
        {svgNode}
      </View>
    );
  }

  // Selected state: 2px white gap + 2px #111111 outer ring (36x36 halo box) outside the 28x28 pin.
  if (selected) {
    return (
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          borderWidth: 2,
          borderColor: '#111111',
          backgroundColor: '#FFFFFF',
          alignItems: 'center',
          justifyContent: 'center',
        }}
        pointerEvents="none"
        testID={testID}
      >
        {svgNode}
      </View>
    );
  }

  return (
    <View style={{ width: 28, height: 28 }} pointerEvents="none" testID={testID}>
      {svgNode}
    </View>
  );
}
