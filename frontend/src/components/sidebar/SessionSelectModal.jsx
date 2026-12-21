import React, { useState, useMemo, useReducer } from 'react';
import { Modal } from '@0resuto/ui-kit';
import { useHistoryQuery } from '../../api/queries';
import { useAppStore } from '../../store/useAppStore';
import { SessionSelectFilters } from './SessionSelectFilters';
import { SessionSelectTable } from './SessionSelectTable';
import { SessionSelectLaps } from './SessionSelectLaps';
import { SessionSelectMobile } from './SessionSelectMobile';
import {
  MOBILE_STEPS,
  buildSessionRows,
  deriveFilterOptions,
  buildFilterSelectOptions,
  hasActiveFilters,
  filterAndSortSessions,
  getActiveSessionId,
  getActiveSessionLaps,
  buildSelectedLap,
  mobileStepReducer
} from './sessionSelectUtils';

export function SessionSelectModal({ isOpen, onClose }) {
  const { data: rawPlayers = [] } = useHistoryQuery();
  const selectedLap = useAppStore(state => state.selectedLap);
  const setSelectedLap = useAppStore(state => state.setSelectedLap);
  const showOutlapsStore = useAppStore(state => state.showOutlaps);

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTrack, setFilterTrack] = useState('all');
  const [filterDriver, setFilterDriver] = useState('all');
  const [filterCar, setFilterCar] = useState('all');
  const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'oldest' | 'fastest' | 'track_asc'
  const [showOutlaps, setShowOutlaps] = useState(showOutlapsStore);

  // Selected Session State for Master-Detail (null = auto-derived from selected lap or first item)
  const [userSelectedSessionId, setUserSelectedSessionId] = useState(null);

  // Mobile Drill-down step: 'sessions' | 'laps'
  const [mobileStep, dispatchMobileStep] = useReducer(mobileStepReducer, MOBILE_STEPS.SESSIONS);

  // Normalize all sessions into a flat tabular dataset
  const allSessions = useMemo(() => buildSessionRows(rawPlayers), [rawPlayers]);

  // Unique filter lists
  const { trackOptions, driverOptions, carOptions } = useMemo(
    () => deriveFilterOptions(allSessions),
    [allSessions]
  );

  // Options for custom Select dropdowns
  const {
    trackSelectOptions,
    driverSelectOptions,
    carSelectOptions,
    sortSelectOptions
  } = useMemo(
    () => buildFilterSelectOptions({ trackOptions, driverOptions, carOptions }),
    [trackOptions, driverOptions, carOptions]
  );

  // Filtered & Sorted Sessions
  const filterState = { searchQuery, filterTrack, filterDriver, filterCar };
  const filteredSessions = useMemo(
    () => filterAndSortSessions(allSessions, { searchQuery, filterTrack, filterDriver, filterCar }, sortBy),
    [allSessions, searchQuery, filterTrack, filterDriver, filterCar, sortBy]
  );

  // Derive active session ID: user-selected, or matched to current selectedLap, or first filtered item
  const activeSessionId = useMemo(
    () => getActiveSessionId(filteredSessions, selectedLap, userSelectedSessionId),
    [userSelectedSessionId, filteredSessions, selectedLap]
  );

  // Active session object
  const activeSession = useMemo(
    () => allSessions.find(s => s.id === activeSessionId) || null,
    [allSessions, activeSessionId]
  );

  // Laps list of active session
  const activeSessionLaps = useMemo(
    () => getActiveSessionLaps(activeSession, showOutlaps),
    [activeSession, showOutlaps]
  );

  // Handler: select lap
  const handleSelectLap = (lap, session) => {
    const sess = session || activeSession;
    const payload = buildSelectedLap(lap, sess);
    if (!payload) return;

    setSelectedLap(payload);
    onClose();
  };

  // Handler: quick select best lap of a session
  const handleSelectBestLap = (session, e) => {
    if (e) e.stopPropagation();
    if (!session?.bestLap) return;
    handleSelectLap(session.bestLap, session);
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setFilterTrack('all');
    setFilterDriver('all');
    setFilterCar('all');
  };

  const handleMobileSelectSession = (sessionId) => {
    setUserSelectedSessionId(sessionId);
    dispatchMobileStep({ type: 'select-session' });
  };

  const handleMobileBack = () => {
    dispatchMobileStep({ type: 'back' });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Select Track & Session"
      description="Browse recorded telemetry sessions and select a lap to analyze."
      size="full"
      fill
      scrollable={false}
    >
      <div className="flex flex-col gap-3 h-full w-full min-h-0 min-w-0 overflow-hidden">

        <SessionSelectFilters
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          filterTrack={filterTrack}
          onFilterTrackChange={setFilterTrack}
          filterDriver={filterDriver}
          onFilterDriverChange={setFilterDriver}
          filterCar={filterCar}
          onFilterCarChange={setFilterCar}
          sortBy={sortBy}
          onSortChange={setSortBy}
          showOutlaps={showOutlaps}
          onShowOutlapsChange={setShowOutlaps}
          trackSelectOptions={trackSelectOptions}
          driverSelectOptions={driverSelectOptions}
          carSelectOptions={carSelectOptions}
          sortSelectOptions={sortSelectOptions}
          showReset={hasActiveFilters(filterState)}
          onReset={handleResetFilters}
        />

        {/* DESKTOP VIEW (Master-Detail Side-by-Side Tables) */}
        <div className="hidden md:flex flex-row gap-3 flex-1 min-h-0 min-w-0 overflow-hidden">
          <SessionSelectTable
            sessions={filteredSessions}
            activeSessionId={activeSessionId}
            selectedLap={selectedLap}
            onSelectSession={setUserSelectedSessionId}
            onSelectBestLap={handleSelectBestLap}
          />
          <SessionSelectLaps
            activeSession={activeSession}
            laps={activeSessionLaps}
            selectedLap={selectedLap}
            onSelectLap={handleSelectLap}
          />
        </div>

        <SessionSelectMobile
          mobileStep={mobileStep}
          sessions={filteredSessions}
          activeSession={activeSession}
          activeLaps={activeSessionLaps}
          selectedLap={selectedLap}
          onSelectSession={handleMobileSelectSession}
          onBack={handleMobileBack}
          onSelectLap={handleSelectLap}
          onSelectBestLap={handleSelectBestLap}
        />

      </div>
    </Modal>
  );
}
