import React from 'react';
const Icon = ({ name, testID }: any) => React.createElement('span', { 'data-icon': name, 'data-testid': testID, 'aria-hidden': true });
export const Feather: any = Object.assign(Icon, { glyphMap: {} });
export const Ionicons: any = Icon;
export const MaterialIcons: any = Icon;
export const MaterialCommunityIcons: any = Icon;
export default { Feather };
