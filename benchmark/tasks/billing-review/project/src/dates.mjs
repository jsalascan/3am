export const toDate = (ms) => new Date(ms).toISOString().slice(0, 10);

export function addMonth(date) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return toDate(d.getTime());
}
