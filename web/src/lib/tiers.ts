import type { Tier } from './schema';

/**
 * Tier colours and doctrine. The colours are the section 7 tokens; they are
 * duplicated here as hex because MapLibre paint expressions need literal
 * values, not Tailwind class names.
 */

export const TIER_COLOR: Record<Tier, string> = {
  green: '#3FA55F',
  yellow: '#E3BC4A',
  orange: '#E08A3C',
  red: '#D6473C',
};

export const TIER_LABEL: Record<Tier, string> = {
  green: 'Normal',
  yellow: 'Watch',
  orange: 'Elevated',
  red: 'Priority',
};

/** Ascending severity, for ordering legends and summaries. */
export const TIER_ORDER: Tier[] = ['green', 'yellow', 'orange', 'red'];

/** Descending severity, for ranked lists where the worst comes first. */
export const TIER_ORDER_DESC: Tier[] = ['red', 'orange', 'yellow', 'green'];

/** One line of doctrine per tier (build brief section 3). */
export const TIER_DOCTRINE: Record<Tier, string> = {
  green: 'Nobody notified. Silence is the correct response.',
  yellow: 'Forest guard and local volunteer only. No public alert.',
  orange: 'Residents and Primary Response Team. Calm instructions, not alarm.',
  red: 'Full rescue protocol. Crowd control happens first.',
};

export const TIER_CONDITION: Record<Tier, string> = {
  green: 'Leopard deep inside the park',
  yellow: 'At a pinch point, moving cityward',
  orange: 'Inside a settlement buffer',
  red: 'Confined in a building, well or biogas pit, or an injury has occurred',
};

/**
 * Tailwind utility sets per tier. Returned as a string rather than composed
 * dynamically so Tailwind's content scanner can see every class literal.
 */
export const TIER_CHIP: Record<Tier, string> = {
  green: 'border-tier-green/45 text-tier-green bg-tier-green/10',
  yellow: 'border-tier-yellow/45 text-tier-yellow bg-tier-yellow/10',
  orange: 'border-tier-orange/45 text-tier-orange bg-tier-orange/10',
  red: 'border-tier-red/50 text-tier-red bg-tier-red/10',
};

export const TIER_BAR: Record<Tier, string> = {
  green: 'bg-tier-green',
  yellow: 'bg-tier-yellow',
  orange: 'bg-tier-orange',
  red: 'bg-tier-red',
};

export const TIER_TEXT: Record<Tier, string> = {
  green: 'text-tier-green',
  yellow: 'text-tier-yellow',
  orange: 'text-tier-orange',
  red: 'text-tier-red',
};
