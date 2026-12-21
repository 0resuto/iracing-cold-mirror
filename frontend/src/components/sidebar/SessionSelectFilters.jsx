import React from 'react';
import { Button, Select, Checkbox, Input } from '@0resuto/ui-kit';
import { Search, FilterX } from 'lucide-react';

export function SessionSelectFilters({
  searchQuery,
  onSearchChange,
  filterTrack,
  onFilterTrackChange,
  filterDriver,
  onFilterDriverChange,
  filterCar,
  onFilterCarChange,
  sortBy,
  onSortChange,
  showOutlaps,
  onShowOutlapsChange,
  trackSelectOptions,
  driverSelectOptions,
  carSelectOptions,
  sortSelectOptions,
  showReset,
  onReset
}) {
  return (
    /* Top Filter & Search Toolbar */
    <div className="shrink-0 flex flex-col gap-2 p-3 bg-brand-bg-deep/40 rounded-xl border border-brand-10/10">
      <div className="flex flex-wrap items-center gap-2">

        {/* Search Input */}
        <div className="flex-1 min-w-[200px]">
          <Input
            size="sm"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            onClear={() => onSearchChange('')}
            placeholder="Search track, driver, car..."
            icon={Search}
          />
        </div>

        {/* Track Filter */}
        <div className="w-[175px] flex-none">
          <Select
            size="sm"
            value={filterTrack}
            onChange={onFilterTrackChange}
            options={trackSelectOptions}
          />
        </div>

        {/* Driver Filter */}
        <div className="w-[160px] flex-none">
          <Select
            size="sm"
            value={filterDriver}
            onChange={onFilterDriverChange}
            options={driverSelectOptions}
          />
        </div>

        {/* Car Filter */}
        <div className="w-[160px] flex-none">
          <Select
            size="sm"
            value={filterCar}
            onChange={onFilterCarChange}
            options={carSelectOptions}
          />
        </div>

        {/* Sort Filter */}
        <div className="w-[155px] flex-none">
          <Select
            size="sm"
            value={sortBy}
            onChange={onSortChange}
            options={sortSelectOptions}
          />
        </div>

        {/* Show Outlaps Switch */}
        <div className="flex items-center ml-auto">
          <Checkbox
            checked={showOutlaps}
            onChange={(checked) => onShowOutlapsChange(checked)}
            label={<span className="text-xs text-brand-10/70 select-none">Outlaps</span>}
          />
        </div>

        {showReset && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onReset}
            leftIcon={<FilterX size={13} />}
            className="text-xs h-7 text-brand-10/50 hover:text-brand-10"
          >
            Reset
          </Button>
        )}
      </div>
    </div>
  );
}
