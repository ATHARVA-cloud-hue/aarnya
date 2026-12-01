/**
 * Number and null formatting.
 *
 * One rule runs through all of it: a missing value renders as an explicit
 * "no data", never as 0 and never as a blank cell. Section 10 of the build
 * brief makes that a hard requirement -- four cells have no NDVI measurement
 * and showing 0 there would assert something the data does not support.
 */

export const NO_DATA = 'no data';

const intFmt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/** Thousands-separated integer, Indian digit grouping. */
export function int(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return NO_DATA;
  return intFmt.format(Math.round(value));
}

/** Fixed-precision decimal. */
export function dec(
  value: number | null | undefined,
  places = 2,
): string {
  if (value == null || !Number.isFinite(value)) return NO_DATA;
  return value.toFixed(places);
}

/** Signed decimal -- used for NDVI change, where the sign carries meaning. */
export function signed(
  value: number | null | undefined,
  places = 3,
): string {
  if (value == null || !Number.isFinite(value)) return NO_DATA;
  const s = value.toFixed(places);
  return value > 0 ? `+${s}` : s;
}

/** A 0-1 share as a whole-number percentage. */
export function pct(
  value: number | null | undefined,
  places = 0,
): string {
  if (value == null || !Number.isFinite(value)) return NO_DATA;
  return `${(value * 100).toFixed(places)}%`;
}

/** Compact population: 6.2 M, 54.6 k, 980. */
export function compact(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return NO_DATA;
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)} M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(abs >= 10_000 ? 0 : 1)} k`;
  return int(value);
}

/** Distance in kilometres. */
export function km(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return NO_DATA;
  if (value < 1) return `${(value * 1000).toFixed(0)} m`;
  return `${value.toFixed(value < 10 ? 2 : 1)} km`;
}

/** A WGS84 coordinate pair, 4 dp (about 11 m). */
export function coord(lon: number, lat: number): string {
  return `${lat.toFixed(4)}°N ${lon.toFixed(4)}°E`;
}

/** ISO timestamp to a short readable form. Never throws on a bad string. */
export function timestamp(iso: string | null | undefined): string {
  if (!iso) return NO_DATA;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** "2024-03" or "2024-03-29" to "Mar 2024" / "29 Mar 2024". */
export function monthLabel(value: string): string {
  const parts = value.split('-');
  const year = parts[0];
  const month = parts[1];
  if (!year || !month) return value;
  const names = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const name = names[Number(month) - 1] ?? month;
  const day = parts[2];
  return day ? `${Number(day)} ${name} ${year}` : `${name} ${year}`;
}

/** Ordinal suffix, for stating percentile bases in the UI. */
export function ordinal(n: number): string {
  const rounded = Math.round(n);
  const mod100 = rounded % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${rounded}th`;
  switch (rounded % 10) {
    case 1:
      return `${rounded}st`;
    case 2:
      return `${rounded}nd`;
    case 3:
      return `${rounded}rd`;
    default:
      return `${rounded}th`;
  }
}
