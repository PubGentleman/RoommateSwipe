import React from 'react';

/**
 * True inside the web tab navigators' scene area when the tab bar is the desktop sidebar (components/WebSidebar).
 * Pages rendered inside a tab (e.g. the renter Roommates tab renders WebRoommatesScreen, which uses WebPage) must then NOT
 * draw their own sidebar or narrow top bar, or two sidebars stack on top of each other (duplicate sidebar bug, Dec 14 2026).
 */
export const InsideTabSidebarContext = React.createContext(false);
export const useInsideTabSidebar = () => React.useContext(InsideTabSidebarContext);

/** Wraps a tab navigator. `active` = the tab bar is currently the sidebar (desktop web). */
export function TabSidebarProvider({ active, children }: { active: boolean; children: React.ReactNode }) {
  return <InsideTabSidebarContext.Provider value={active}>{children}</InsideTabSidebarContext.Provider>;
}
