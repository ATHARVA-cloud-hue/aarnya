import { create } from 'zustand';
import type { Theme } from '@/components/CellMap';
import type { Tier } from './schema';

/**
 * UI state only. Nothing here is data -- the register lives in the processed
 * files and the database, and this store holds just what the operator has
 * chosen to look at.
 */

interface UiState {
  /** Active thematic map layer. */
  theme: Theme;
  setTheme: (theme: Theme) => void;

  /** Raster basemap on or off. The cells render either way. */
  basemap: boolean;
  toggleBasemap: () => void;

  /** Documented interaction sites shown on the map. */
  sites: boolean;
  toggleSites: () => void;

  /** The cell an operator has clicked, by cell id. */
  selectedCell: string | null;
  selectCell: (cellId: string | null) => void;

  /** Register filters, shared between /command and /register. */
  tierFilter: Tier[];
  toggleTier: (tier: Tier) => void;
  clearTierFilter: () => void;
}

export const useUi = create<UiState>((set) => ({
  theme: 'tier',
  setTheme: (theme) => set({ theme }),

  basemap: true,
  toggleBasemap: () => set((s) => ({ basemap: !s.basemap })),

  sites: true,
  toggleSites: () => set((s) => ({ sites: !s.sites })),

  selectedCell: null,
  selectCell: (selectedCell) => set({ selectedCell }),

  tierFilter: [],
  toggleTier: (tier) =>
    set((s) => ({
      tierFilter: s.tierFilter.includes(tier)
        ? s.tierFilter.filter((t) => t !== tier)
        : [...s.tierFilter, tier],
    })),
  clearTierFilter: () => set({ tierFilter: [] }),
}));
