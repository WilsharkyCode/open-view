/** A selectable clock timezone for the status-bar settings. */
export interface TimeZoneOption {
  id: string;
  label: string;
  /** IANA zone; omitted for the browser's local time. */
  zone?: string;
}

export const TIME_ZONE_OPTIONS: TimeZoneOption[] = [
  { id: 'local', label: 'Local time' },
  { id: 'utc', label: 'UTC', zone: 'UTC' },
  { id: 'exchange', label: 'Exchange · New York', zone: 'America/New_York' },
  { id: 'manila', label: 'Manila · UTC+8', zone: 'Asia/Manila' },
  { id: 'singapore', label: 'Singapore · UTC+8', zone: 'Asia/Singapore' },
  { id: 'tokyo', label: 'Tokyo · UTC+9', zone: 'Asia/Tokyo' },
  { id: 'london', label: 'London', zone: 'Europe/London' },
  { id: 'losangeles', label: 'Los Angeles', zone: 'America/Los_Angeles' },
];

export const TIME_ZONE_STORAGE_KEY = 'openview_clock_zone_v1';

/** `HH:MM:SS UTC±H` in 24-hour format, like a trading terminal's status bar. */
export function formatClock(date: Date, zone?: string): string {
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    ...(zone ? { timeZone: zone } : {}),
  }).format(date);

  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      ...(zone ? { timeZone: zone } : {}),
      timeZoneName: 'shortOffset',
    }).formatToParts(date);
    const name = parts.find((part) => part.type === 'timeZoneName')?.value ?? '';
    let offset = name.replace('GMT', 'UTC');
    if (offset === 'UTC') offset = 'UTC+0';
    return offset ? `${time} ${offset}` : time;
  } catch {
    return time;
  }
}
