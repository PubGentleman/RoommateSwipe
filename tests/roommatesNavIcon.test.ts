import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { featherSvgData } from '../constants/featherPaths';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('Roommates navigation icon', () => {
  it('uses Feather users across renter and host navigation and keeps the Groups icon', () => {
    expect(featherSvgData.users).toContain('M17 21v-2');
    expect(read('navigation/HostTabNavigator.tsx')).toContain("Roommates: { icon: 'users', label: 'Roommates' }");
    expect(read('navigation/RenterTabNavigator.tsx')).toContain("Roommates: { icon: 'users'");
    expect(read('screens/web/host/_shell.tsx')).toContain("WebHostBrowseRenters: 'users'");
    const sidebar = read('components/web/SidebarPanel.tsx');
    expect(sidebar).toContain("WebHostBrowseRenters: 'users'");
    expect(sidebar).toContain("size={label === 'Roommates' ? 24 : 17}");
    const bar = read('components/navigation/RhomeTabBar.tsx');
    expect(bar).toContain('name="users" size={24}');
    expect(bar).toContain('width:24px;height:24px;');
    const icons = read('components/navigation/RhomeGlassTabIcons.tsx');
    expect(icons).not.toContain('M2.4 9.1');
    expect(icons).toContain('M8.9 8.3a3.1 3.1 0 1 0 6.2 0');
    expect(icons).toContain('M2.7 7.2a2.3 2.3 0 1 0 4.6 0');
    expect(icons).toContain('M16.7 7.2a2.3 2.3 0 1 0 4.6 0');
  });
});
