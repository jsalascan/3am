export function createWorker({ db, mailer, logger }) {
  const handlers = {
    'invoice-email': ({ to, invoiceId }) => mailer.send({ to, subject: `Your invoice ${invoiceId}` }),
  };

  return async function work() {
    const job = db.takeJob();
    if (!job) return false;
    try {
      await handlers[job.type](job.payload);
      db.setJobStatus(job.id, 'done');
    } catch (error) {
      logger.warn(`Job ${job.id} failed, it goes back to the queue: ${error.message}`);
      db.setJobStatus(job.id, 'queued');
    }
    return true;
  };
}
