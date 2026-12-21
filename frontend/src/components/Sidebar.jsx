import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useAppStore } from '../store/useAppStore';
import { useHistoryQuery, useIdealLapQuery } from '../api/queries';
import { useNavigate, useLocation } from 'react-router-dom';
import { SidebarRail } from './sidebar/SidebarRail';
import { SidebarDrawer } from './sidebar/SidebarDrawer';
import {
  getSidebarRouteFlags,
  getDrawerHeader,
  collectUniqueFilters,
  filterAndSortPlayers,
  findActivePlayerId,
  resolveEffectiveOpenPlayerId,
  findAutoSelectLap,
} from './sidebar/sidebarModel';

export const Sidebar = React.memo(function Sidebar() {
  const navigate = useNavigate();
  const location = useLocation();

  const { isHistory, isLive, isTracks, isSystem, hasDrawerContent } = useMemo(
    () => getSidebarRouteFlags(location.pathname),
    [location.pathname]
  );

  const selectedLap = useAppStore(state => state.selectedLap);
  const setSelectedLap = useAppStore(state => state.setSelectedLap);
  const isOpen = useAppStore(state => state.isSidebarOpen);
  const toggleSidebar = useAppStore(state => state.toggleSidebar);
  const setSidebarOpen = useAppStore(state => state.setSidebarOpen);
  const closeSidebar = useAppStore(state => state.closeSidebar);
  const selectedLapId = selectedLap?.id || null;

  // Filter & Search State
  const [isSelectModalOpen, setIsSelectModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterPlayer, setFilterPlayer] = useState('all');
  const [filterTrack, setFilterTrack] = useState('all');
  const [filterCar, setFilterCar] = useState('all');
  const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'oldest' | 'fastest'

  const { data: rawPlayers = [], isLoading, isError, error, refetch, isFetching } = useHistoryQuery();
  const { data: idealLap } = useIdealLapQuery(selectedLap?.player_id, selectedLap?.track_name);

  // Accordion state for players: null = auto-follow selected lap; else { selectedLapId, value } override
  const [playerOverride, setPlayerOverride] = useState(null);

  const activePlayerId = useMemo(
    () => findActivePlayerId(rawPlayers, selectedLapId),
    [selectedLapId, rawPlayers]
  );

  const effectiveOpenPlayerId = resolveEffectiveOpenPlayerId(playerOverride, selectedLapId, activePlayerId);

  // Auto-close sidebar on mobile when selecting a lap
  const handleSelectLapMobile = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768 && isOpen) {
      closeSidebar();
    }
  }, [isOpen, closeSidebar]);

  // Extract unique players, tracks, and cars (only from valid sessions with complete laps)
  const { uniquePlayers, uniqueTracks, uniqueCars } = useMemo(
    () => collectUniqueFilters(rawPlayers),
    [rawPlayers]
  );

  // Filter and Sort Data (excludes garbage sessions with no complete laps)
  const processedPlayers = useMemo(
    () => filterAndSortPlayers(rawPlayers, { searchQuery, filterPlayer, filterTrack, filterCar, sortBy }),
    [rawPlayers, filterPlayer, filterTrack, filterCar, sortBy, searchQuery]
  );

  // Auto-select first complete lap of the latest uploaded session on load
  useEffect(() => {
    const autoSelection = findAutoSelectLap(rawPlayers, selectedLapId);
    if (autoSelection) {
      setSelectedLap(autoSelection);
    }
  }, [rawPlayers, selectedLapId, setSelectedLap]);

  const isDrawerOpen = isOpen && hasDrawerContent;

  const { title: drawerTitle, subtitle: drawerSubtitle } = useMemo(
    () => getDrawerHeader({ isHistory, isLive, isSystem }),
    [isHistory, isLive, isSystem]
  );

  return (
    <>
      <SidebarRail
        isDrawerOpen={isDrawerOpen}
        hasDrawerContent={hasDrawerContent}
        isHistory={isHistory}
        isLive={isLive}
        isTracks={isTracks}
        isSystem={isSystem}
        navigate={navigate}
        toggleSidebar={toggleSidebar}
        setSidebarOpen={setSidebarOpen}
      />
      <SidebarDrawer
        isOpen={isDrawerOpen}
        onClose={closeSidebar}
        title={drawerTitle}
        subtitle={drawerSubtitle}
        isHistory={isHistory}
        isLive={isLive}
        isSystem={isSystem}
        isSelectModalOpen={isSelectModalOpen}
        onOpenSelectModal={() => setIsSelectModalOpen(true)}
        onCloseSelectModal={() => setIsSelectModalOpen(false)}
        history={{
          rawPlayers,
          processedPlayers,
          uniquePlayers,
          uniqueTracks,
          uniqueCars,
          searchQuery,
          setSearchQuery,
          filterPlayer,
          setFilterPlayer,
          filterTrack,
          setFilterTrack,
          filterCar,
          setFilterCar,
          sortBy,
          setSortBy,
          isLoading,
          isError,
          error,
          refetch,
          isFetching,
          effectiveOpenPlayerId,
          selectedLapId,
          selectedLap,
          idealLap,
          setPlayerOverride,
          setSelectedLap,
          onSelectLap: handleSelectLapMobile,
        }}
      />
    </>
  );
});
