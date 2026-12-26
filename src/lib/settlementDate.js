const holidayCalendarCache = new Map();
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export async function fetchNigeriaPublicHolidays(year) {
  if (!holidayCalendarCache.has(year)) {
    const request = fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/NG`)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Nigeria holiday calendar returned HTTP ${response.status}.`);
        }
        const holidays = await response.json();
        if (!Array.isArray(holidays) || holidays.some((holiday) => (
          !holiday
          || typeof holiday.date !== 'string'
          || !DATE_PATTERN.test(holiday.date)
          || !Array.isArray(holiday.types)
        ))) {
          throw new Error('Nigeria holiday calendar returned invalid data.');
        }
        return new Set(holidays
          .filter((holiday) => holiday.types.includes('Public'))
          .map((holiday) => holiday.date));
      })
      .catch((error) => {
        holidayCalendarCache.delete(year);
        throw error;
      });
    holidayCalendarCache.set(year, request);
  }
  return holidayCalendarCache.get(year);
}

function nigeriaDateString(instant) {
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) throw new RangeError('Payment confirmation date is invalid.');
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function incrementDate(dateString) {
  const date = new Date(`${dateString}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

export async function expectedNigeriaSettlementDate(paidAt, loadHolidays = fetchNigeriaPublicHolidays) {
  let date = nigeriaDateString(paidAt);
  for (let offset = 0; offset < 14; offset += 1) {
    date = incrementDate(date);
    const day = new Date(`${date}T00:00:00Z`).getUTCDay();
    if (day === 0 || day === 6) continue;

    const holidays = await loadHolidays(Number(date.slice(0, 4)));
    if (!holidays.has(date)) return date;
  }
  throw new Error('Could not find a business day for the settlement estimate.');
}

export function formatNigeriaSettlementDate(dateString) {
  return new Date(`${dateString}T12:00:00Z`).toLocaleDateString('en-NG', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Africa/Lagos',
  });
}
