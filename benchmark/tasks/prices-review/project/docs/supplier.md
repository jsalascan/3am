# Supplier API

`GET {baseUrl}/prices?page=1`, with the header `Authorization: Bearer {token}`.

```json
{ "items": [{ "sku": "mug", "price": 1200 }], "next": 2 }
```

Prices are whole cents. `next` is the following page, or `null` on the last one. There are about 4,000 products, 500 per page.

Errors answer with a 4xx or 5xx status and `{ "error": "..." }`. The list is typed by hand in the supplier's office.
