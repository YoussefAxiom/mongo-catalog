# mongo-catalog

A product catalog API on MongoDB: products and categories, full-text search, filters, pagination,
optimistic concurrency and an archived state. Reads are public; every write needs an API key.
56 integration tests run against a real MongoDB, and CI is green.

[![ci](https://github.com/YoussefAxiom/mongo-catalog/actions/workflows/ci.yml/badge.svg)](https://github.com/YoussefAxiom/mongo-catalog/actions/workflows/ci.yml)

**Live:** https://mongo-catalog.onrender.com - reads are open, `/docs` is the interactive reference.
The demo runs on a free Render instance with a free MongoDB Atlas cluster, so the first request after a
quiet spell waits about 50 seconds while it wakes up.

## What it does

- **Products** - create, read, update, archive and restore. Every product has an SKU (unique), a slug,
  a price in integer cents, stock, tags and a category.
- **Categories** - a real tree (electronics > laptops), created, renamed and deleted only when empty.
  Listing returns a product count per category, and `?tree=true` returns the nested tree.
- **Search** - `?q=` runs a weighted MongoDB text index over name, tags and description.
- **Filters** - category (a parent category includes its children), price range, tag, stock, status,
  five sort orders, and pagination with the total and page count in `meta`.
- **Concurrency** - `PATCH` carries the `version` you last read. Two people editing the same product
  cannot silently overwrite each other: the stale write gets a `409` with the current version.
- **Archive instead of delete** - products leave the default listing but stay addressable, so an order
  that references one never breaks.
- **Stats** - totals, out-of-stock count, inventory value and a per-category breakdown.
- **Docs** - OpenAPI 3.0 at `/openapi.json`, interactive Swagger UI at `/docs`.

![Swagger UI of the live API](docs/screenshots/swagger.png)

## Run it

Needs Node 20+ and a MongoDB. The quickest MongoDB is Docker:

```bash
docker run -d --name catalog-mongo -p 27017:27017 mongo:7
git clone https://github.com/YoussefAxiom/mongo-catalog
cd mongo-catalog
npm install
cp .env.example .env
node --env-file=.env src/server.js
```

The server starts on `http://localhost:3000`, creates its indexes, seeds a demo catalog on the first
run (`SEED_ON_START=true`) and serves the docs at `http://localhost:3000/docs`.

```bash
npm run seed          # seed by hand (add --force to wipe and reseed)
npm test              # 56 integration tests against MongoDB
npm run lint
```

## API

Every response is either `{ "data": ... }` or `{ "error": { code, message, details, requestId } }`.

| method | path | notes |
| --- | --- | --- |
| `GET` | `/health` | database ping, uptime |
| `GET` | `/api/v1/products` | `q`, `category`, `status`, `minPrice`, `maxPrice`, `tag`, `inStock`, `sort`, `page`, `limit` |
| `GET` | `/api/v1/products/:id` | one product |
| `POST` | `/api/v1/products` | API key |
| `PATCH` | `/api/v1/products/:id` | API key, body needs `version` |
| `POST` | `/api/v1/products/:id/archive` | API key |
| `POST` | `/api/v1/products/:id/restore` | API key |
| `GET` | `/api/v1/categories` | `parentId`, `tree=true` |
| `GET` | `/api/v1/categories/:slug` | one category |
| `POST` | `/api/v1/categories` | API key |
| `PATCH` | `/api/v1/categories/:id` | API key |
| `DELETE` | `/api/v1/categories/:id` | API key, refuses a category that still has products or children |
| `GET` | `/api/v1/stats` | catalog totals and per-category breakdown |

### Example

```bash
curl -s 'localhost:3000/api/v1/products?q=laptop&sort=price_asc&limit=2'
```

```json
{
  "data": [
    {
      "id": "6b3678144a168e4e2020b002",
      "sku": "LAP-003",
      "name": "Nimbus 13 Chromebook",
      "priceCents": 39900,
      "price": "399.00",
      "currency": "USD",
      "stock": 25,
      "categoryId": "6b3678144a168e4e2020b001",
      "tags": ["laptop", "budget", "student"],
      "status": "active",
      "version": 1
    }
  ],
  "meta": { "total": 3, "page": 1, "limit": 2, "pages": 2 }
}
```

Writing:

```bash
curl -s -X POST localhost:3000/api/v1/products \
  -H "x-api-key: $API_KEY" -H 'content-type: application/json' \
  -d '{"sku":"DEMO-1","name":"Demo Widget","priceCents":1500,"stock":3,"categoryId":"<a category id>"}'
```

```json
{"data":{"sku":"DEMO-1","price":"15.00","version":1,"status":"active"}}
```

A write without the key answers `401`:

```json
{"error":{"code":"unauthorized","message":"A valid API key is required for this request","requestId":"..."}}
```

## How it is built

```
src/
├── app.js                  express app: middleware, routes, docs, error handling
├── server.js               connect, seed, listen, graceful shutdown
├── config.js               every knob in one place, read from the environment
├── db.js                   connection + indexes created at startup
├── errors.js               ApiError, one error shape for every failure
├── validation.js           zod schemas for bodies, params and query strings
├── repositories/           the only place that touches collections
├── routes/                 thin HTTP layer: parse, call a repository, serialise
├── middleware/             request id, API key, rate limits
├── openapi.js              the OpenAPI 3.0 document served at /openapi.json
└── seed.js                 demo catalog
tests/                      integration tests: real HTTP through the real app
```

Decisions worth knowing:

- **Money is stored in integer cents.** `priceCents` is the source of truth and `price` is the
  formatted string. No floating point rounding on a price, ever.
- **Indexes are created at startup**, not left to a manual step: unique SKU and slug, a weighted text
  index, `categoryId + status`, price, and `updatedAt`. A fresh database is never slower than a seeded
  one.
- **Validation happens once, at the edge.** Zod parses the request and the repositories take typed
  values; a bad `limit=1000` is a `400` naming the field instead of a silent clamp.
- **Errors are one shape.** Duplicate keys, validation failures and unhandled errors all come back as
  `{ error: { code, message, details, requestId } }`, and the `requestId` matches the log line.
- **Writes are closed when no key is configured.** A missing `API_KEY` cannot leave a writable catalog
  open; it returns `503` instead.
- **Rate limits are separate budgets.** Reads allow 120 requests a minute per IP, writes 30, and each
  request counts against exactly one of them.
- **A category filter follows the whole subtree.** Filtering by `electronics` matches a product three
  levels down, not just direct children.
- **Categories cannot loop.** Moving a category under its own descendant is refused, and the parent
  chain is walked before saving rather than discovered later by a recursive query.
- **Credentials never reach a log line.** `x-api-key`, `authorization`, `cookie` and `set-cookie` are
  redacted in the logger itself, so every request log is covered.
- **The API keeps helmet's full header set**, including a strict content security policy. Only `/docs`
  relaxes it, because Swagger UI ships inline scripts.
- **A PATCH changes only what it sends.** Patch fields are optional without defaults, so editing a
  price cannot reset stock, tags or status.
- **Stats describe one population.** `products`, `active` and `archived` count the whole catalog;
  out-of-stock, inventory value and the category breakdown are about active products only.
- **Malformed JSON is a 400.** A body that will not parse returns `invalid_json`, never a 500.

## Tests

```bash
npm test
```

```
▶ service surface
  ✔ GET /health reports the database is up
  ✔ GET /openapi.json serves a valid document
  ✔ an unknown route returns the standard error shape
▶ categories
  ✔ creating a category needs the API key
  ✔ a duplicate slug is refused with 409
  ✔ the tree view nests children under their parent
  ✔ deleting a category that still has products is refused
▶ products
  ✔ patching with a stale version is a 409 and changes nothing
  ✔ archiving hides a product from the default list but keeps it addressable
▶ search, filters and stats
  ✔ a parent category filter includes its children
  ✔ pagination reports totals and returns a second page
  ✔ stats total the catalog and break it down by category
ℹ tests 56
ℹ pass 56
ℹ fail 0
```

The last three cover the connection string: credentials are added when the URI has none, a URI that
already carries a user is left alone, and an empty variable changes nothing.

Against the live deployment:

```
GET  /health                200  {"status":"ok","db":"up","dbLatencyMs":174}
GET  /docs                  200
GET  /api/v1/products       18 seeded products, 6 categories
GET  /api/v1/stats          18 products, 6 categories, inventory value 57619.00
POST /api/v1/products       401 without the API key, 201 with it
PATCH with a stale version  409 {"expectedVersion":99,"currentVersion":1}
```

They are integration tests: real HTTP requests through the real middleware against a real MongoDB,
each test file on its own throwaway database. CI runs the same suite with a `mongo:7` service container.

## Deploy

The repository ships a `Dockerfile` and a `render.yaml` for Render, and works anywhere that runs a
container and gives you a MongoDB URI.

```bash
docker build -t mongo-catalog .
docker run -p 3000:3000 -e MONGODB_URI='mongodb://host:27017' -e API_KEY='secret' mongo-catalog
```

| variable | default | meaning |
| --- | --- | --- |
| `PORT` | `3000` | http port |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017` | MongoDB connection string |
| `MONGODB_DB` | `mongo_catalog` | database name |
| `MONGODB_USERNAME` / `MONGODB_PASSWORD` | empty | credentials for a URI that carries none, so the password stays out of the URL |
| `API_KEY` | empty | key required for writes; empty closes writes |
| `SEED_ON_START` | `false` | seed the demo catalog when the database is empty |
| `LOG_LEVEL` | `info` | pino level |
| `RATE_LIMIT_READS` / `RATE_LIMIT_WRITES` | `120` / `30` | requests per minute per IP |
| `TRUST_PROXY` | `1` | how many proxies in front of the app to trust for the client IP |

### The live instance

`https://mongo-catalog.onrender.com` runs on Render's free plan. A free instance sleeps after about 15 minutes without traffic, and the first request afterwards can
hang rather than merely be slow: measured on 31 Dec 2026, repeated requests did not wake it and a
redeploy did. It stays awake because `healthwatch` probes its `/health` every 60 seconds and an
external keep-alive pings `healthwatch` every 5 minutes. If it is asleep anyway, trigger a deploy.

## License

MIT
