import React from 'react';
import { View } from 'react-native';
export const LinearGradient = ({ colors, start, end, ...p }: any) => React.createElement(View, { ...p, 'data-gradient': (colors || []).join(',') } as any);
