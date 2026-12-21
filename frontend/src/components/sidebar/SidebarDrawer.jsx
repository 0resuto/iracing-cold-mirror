import React from 'react';
import { AlertCircle, RefreshCw, Table2 } from 'lucide-react';
import { Button, Drawer } from '@0resuto/ui-kit';

import { LiveStreamPanel } from './LiveStreamPanel';
import { SystemPanel } from './SystemPanel';
import { FilterControls } from './FilterControls';
import { PlayerItem } from './PlayerItem';
import { SectorsWidget } from './SectorsWidget';
import { SessionSelectModal } from './SessionSelectModal';
import { getNextPlayerOverride } from './sidebarModel';

export function SidebarDrawer({
  isOpen,
  onClose,
  title,
  subtitle,
  isHistory,
  isLive,
  isSystem,
  isSelectModalOpen,
  onOpenSelectModal,
  onCloseSelectModal,
  history,
}) {
  const {
    rawPlayers = [],
    processedPlayers = [],
    uniquePlayers = [],
    uniqueTracks = [],
    uniqueCars = [],
    searchQuery = '',
    setSearchQuery,
    filterPlayer = 'all',
    setFilterPlayer,
    filterTrack = 'all',
    setFilterTrack,
    filterCar = 'all',
    setFilterCar,
    sortBy = 'newest',
    setSortBy,
    isLoading = false,
    isError = false,
    error = null,
    refetch,
    isFetching = false,
    effectiveOpenPlayerId = null,
    selectedLapId = null,
    selectedLap = null,
    idealLap = null,
    setPlayerOverride,
    setSelectedLap,
    onSelectLap,
  } = history;

  return (
    <>
      <Drawer
        isOpen={isOpen}
        onClose={onClose}
        title={title}
        subtitle={subtitle}
        footerText="Cold Mirror Telemetry"
      >
        {isHistory ? (
          <div className="flex flex-col gap-4">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Table2 size={13} className="text-brand-30" />}
              onClick={onOpenSelectModal}
              className="w-full justify-center text-xs font-semibold h-8"
            >
              Open Table View
            </Button>

            <FilterControls
              processedPlayers={processedPlayers}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              filterPlayer={filterPlayer}
              setFilterPlayer={setFilterPlayer}
              filterTrack={filterTrack}
              setFilterTrack={setFilterTrack}
              filterCar={filterCar}
              setFilterCar={setFilterCar}
              sortBy={sortBy}
              setSortBy={setSortBy}
              uniquePlayers={uniquePlayers}
              uniqueTracks={uniqueTracks}
              uniqueCars={uniqueCars}
            />

            {/* History Tree List */}
            <div className="flex flex-col min-w-0">
              {isLoading ? (
                <div className="flex flex-col items-center justify-center py-8 px-4 space-y-2 text-center">
                  <div className="w-5 h-5 border-2 border-purple-500 border-t-transparent rounded-full animate-spin" />
                  <span className="text-xs text-brand-10/50 animate-pulse">Loading history tree...</span>
                </div>
              ) : isError ? (
                <div className="p-3.5 bg-red-950/20 border border-red-500/30 rounded-xl space-y-2 text-center">
                  <div className="flex items-center justify-center gap-1.5 text-accent-red font-semibold text-xs">
                    <AlertCircle size={15} />
                    <span>Failed to load history</span>
                  </div>
                  <p className="text-[11px] text-brand-10/70 line-clamp-2">
                    {error?.message || 'Could not connect to backend server'}
                  </p>
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => refetch()}
                    isLoading={isFetching}
                    leftIcon={<RefreshCw size={12} />}
                    className="mt-1"
                  >
                    Retry Connection
                  </Button>
                </div>
              ) : processedPlayers.length === 0 ? (
                <div className="text-xs text-brand-10/40 text-center py-6 border border-dashed border-brand-60 rounded-lg">
                  No matching sessions found
                </div>
              ) : (
                <div className="flex flex-col gap-3.5 min-w-0">
                  {processedPlayers.map(player => (
                    <PlayerItem
                      key={player.id}
                      player={player}
                      isOpen={effectiveOpenPlayerId === player.id}
                      onToggle={() => setPlayerOverride(getNextPlayerOverride(selectedLapId, effectiveOpenPlayerId, player.id))}
                      selectedLapId={selectedLapId}
                      setSelectedLap={setSelectedLap}
                      onSelectLap={onSelectLap}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Ideal Lap Section */}
            {idealLap && (
              <div className="border border-brand-60/80 rounded-xl bg-black/20 p-3 flex justify-between items-center min-w-0">
                <h3 className="text-xs uppercase tracking-wider text-brand-10/60 font-semibold m-0 truncate">Theoretical Best</h3>
                <span className="font-mono font-bold text-purple-400 text-xs flex-none">
                  {idealLap.ideal_lap_time.toFixed(2)}s
                </span>
              </div>
            )}

            {/* Sectors Widget */}
            <SectorsWidget selectedLap={selectedLap} players={rawPlayers} />
          </div>
        ) : isLive ? (
          <LiveStreamPanel />
        ) : isSystem ? (
          <SystemPanel />
        ) : null}
      </Drawer>
      <SessionSelectModal
        isOpen={isSelectModalOpen}
        onClose={onCloseSelectModal}
      />
    </>
  );
}
