const LEASE = 10 * 60_000;
const MAX_ATTEMPTS = 5;

export function createWorker({ db, mailer, logger, now }) {
  const handlers = {
    'invoice-email': ({ to, invoiceId }) => mailer.send({ to, subject: `Your invoice ${invoiceId}` }),
  };

  return async function work() {
    const job = db.takeJob(now(), LEASE);
    if (!job) return false;
    try {
      await handlers[job.type](job.payload);
      db.setJobStatus(job.id, 'done');
    } catch (error) {
      const last = job.attempts >= MAX_ATTEMPTS;
      logger[last ? 'error' : 'warn'](`Job ${job.id} (${job.type}) failed, attempt ${job.attempts} of ${MAX_ATTEMPTS}: ${error.message}`);
      // It waits before the next attempt, so it does not hold the queue.
      db.setJobStatus(job.id, last ? 'failed' : 'queued', now() + 60_000 * 2 ** job.attempts);
    }
    return true;
  };
}
