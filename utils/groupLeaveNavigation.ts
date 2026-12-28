/**
 * After leaving a group (web), land on the Groups tab with the left group's pages removed from the stack, so Back or
 * browser history can't reopen the group you just left (it re-rendered as a stale preview and made Groups glitch).
 * The Groups screen reloads on focus, so the left group disappears from "My groups" and reappears in Discover groups.
 */
export function goToGroupsAfterLeave(navigation: any, fallback?: () => void) {
  try {
    const state = navigation.getState?.();
    const routes: any[] = (state?.routes || []).filter((r: any) => r.name !== 'WebGroupInfo' && r.name !== 'WebMyGroup' && r.name !== 'WebRoommateGroupDetail');
    if (typeof navigation.reset === 'function' && Array.isArray(state?.routes)) {
      const idx = routes.map((r: any) => r.name).lastIndexOf('WebGroups');
      const next = idx >= 0 ? routes.slice(0, idx + 1) : [...routes, { name: 'WebGroups' }];
      navigation.reset({
        index: next.length - 1,
        routes: next.map((r: any) => ({ name: r.name, params: r.name === 'WebGroups' ? undefined : r.params })),
      });
      return;
    }
  } catch { /* fall through */ }
  try { navigation.navigate('WebGroups' as any); } catch { fallback?.(); }
}
