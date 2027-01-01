// The solid price list with one failure put back at a time: [file, before, after].
export const mutants = {
  'The supplier stalls halfway through the answer': [
    ['supplier.mjs', '      const res = await fetch(', '      const controller = new AbortController();\n      const timer = setTimeout(() => controller.abort(), timeout);\n      const res = await fetch('],
    ['supplier.mjs', 'AbortSignal.timeout(timeout)', 'controller.signal'],
    ['supplier.mjs', '      if (!res.ok)', '      clearTimeout(timer);\n      if (!res.ok)'],
  ],
  'The second page fails': [
    ['supplier.mjs', '      if (!res.ok) throw new Error(`it answered ${res.status}`);\n', ''],
    ['supplier.mjs', "if (!Array.isArray(body?.items)) throw new Error('the answer has no items');", 'body.items ??= [];'],
  ],
  'The supplier types a price wrong': [['index.mjs', 'if (item?.sku && valid(item.price))', 'if (item?.sku)']],
  'The supplier sends an empty list': [['index.mjs', "if (!Object.keys(prices).length) throw new Error('The supplier sent an empty list. We keep the last one');", '']],
  'The file with the manual prices is damaged': [['store.mjs', 'catch { throw new Error(`${path} is damaged. It was left untouched`); }', 'catch { return {}; }']],
  'Two people set a price at the same time': [['store.mjs', 'const next = last.then(() => save(change, options));', 'const next = save(change, options);']],
  'A slow sync ends after a newer one': [['index.mjs', 'if (turn < saved) return last;', '']],
  'The error carries the API token': [['supplier.mjs', '${page}: ${error.message}`)', '${page}`, { headers: { Authorization: `Bearer ${token}` } }, error)']],
};
