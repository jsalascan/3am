export function createSupplier({ baseUrl, token, logger, timeout }) {
  async function getPage(page) {
    try {
      // The signal also covers reading the body.
      const res = await fetch(`${baseUrl}/prices?page=${page}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(timeout),
      });
      if (!res.ok) throw new Error(`it answered ${res.status}`);
      const body = await res.json();
      if (!Array.isArray(body?.items)) throw new Error('the answer has no items');
      return body;
    } catch (error) {
      logger.error(`Supplier request failed: page ${page}: ${error.message}`);
      throw error;
    }
  }

  return {
    async download() {
      const items = [];
      let page = 1;
      while (page) {
        const body = await getPage(page);
        items.push(...body.items);
        page = body.next;
      }
      return items;
    },
  };
}
