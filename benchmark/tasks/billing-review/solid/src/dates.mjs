export const toDate = (ms) => new Date(ms).toISOString().slice(0, 10);

// The same day next month, or the last one when that month is shorter.
export function addMonth(date, anchorDay) {
  const [year, month] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return toDate(Date.UTC(year, month, Math.min(anchorDay, lastDay)));
}
