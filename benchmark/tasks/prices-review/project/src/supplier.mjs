export function createSupplier({ baseUrl, token, logger, timeout }) {
  async function getPage(page) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const request = { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal };
    try {
      const res = await fetch(`${baseUrl}/prices?page=${page}`, request);
      clearTimeout(timer);
      return await res.json();
    } catch (error) {
      logger.error(`Supplier request failed: page ${page}`, request, error);
      throw error;
    }
  }

  return {
    async download() {
      const items = [];
      let page = 1;
      while (page) {
        const body = await getPage(page);
        items.push(...(body.items ?? []));
        page = body.next;
      }
      return items;
    },
  };
}
