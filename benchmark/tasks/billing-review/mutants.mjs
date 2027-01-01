// The solid billing with one failure put back at a time: [file, before, after].
export const mutants = {
  'The cron runs on both servers at once': [['daily.mjs', ', idempotencyKey: `sub-${id}-${period}`', '']],
  'The server dies right after charging': [['daily.mjs', '`sub-${id}-${period}`', '`sub-${id}-${now()}`']],
  'The provider fails for one customer': [['daily.mjs', '        failed++;', '        throw error;']],
  'The cron was down for a day': [['db.mjs', 'nextDate <= ?', 'nextDate = ?']],
  'Someone subscribed on January 31': [['dates.mjs', 'Math.min(anchorDay, lastDay)', 'anchorDay']],
  'The card is declined': [['daily.mjs', '      db.markPastDue(id, period);\n', '']],
  'The customer cancels while being charged': [['db.mjs', "SET nextDate = ? WHERE id = ? AND nextDate = ?'", "SET status = \\'active\\', nextDate = ? WHERE id = ? AND nextDate = ?'"]],
  'A worker dies in the middle of a job': [['db.mjs', "status IN ('queued', 'running')", "status = 'queued'"]],
  'One invoice can never be sent': [['worker.mjs', "last ? 'failed' : 'queued', now() + 60_000 * 2 ** job.attempts", "'queued'"]],
  'The error carries the API token': [['daily.mjs', "was not charged: ${error.code ?? ''} ${error.message}`)", 'was not charged`, error)']],
};
