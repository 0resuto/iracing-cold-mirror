import React, { useMemo } from 'react';
import { Timer, Radio, Settings, Map, ChevronLeft, Menu } from 'lucide-react';
import { Rail } from '@0resuto/ui-kit';
import { SIDEBAR_NAV_ITEMS, getToggleActionTitle } from './sidebarModel';

const NAV_ICONS = {
  history: Timer,
  live: Radio,
  tracks: Map,
  system: Settings,
};

export function SidebarRail({
  isDrawerOpen,
  hasDrawerContent,
  isHistory,
  isLive,
  isTracks,
  isSystem,
  navigate,
  toggleSidebar,
  setSidebarOpen,
}) {
  // Rail Top Navigation Actions
  const topActions = useMemo(() => {
    const activeByKey = { isHistory, isLive, isTracks, isSystem };

    return [
      {
        icon: isDrawerOpen ? ChevronLeft : Menu,
        title: getToggleActionTitle(isDrawerOpen),
        active: false,
        onClick: () => {
          if (!hasDrawerContent) {
            navigate('/history');
            setSidebarOpen(true);
          } else {
            toggleSidebar();
          }
        },
      },
      ...SIDEBAR_NAV_ITEMS.map(item => ({
        icon: NAV_ICONS[item.key],
        title: item.title,
        active: activeByKey[item.activeKey],
        divider: Boolean(item.divider),
        onClick: () => {
          navigate(item.path);
        },
      })),
    ];
  }, [isDrawerOpen, hasDrawerContent, isHistory, isLive, isTracks, isSystem, navigate, toggleSidebar, setSidebarOpen]);

  return (
    <Rail
      topActions={topActions}
      isDrawerOpen={isDrawerOpen}
    />
  );
}
