# ulasim-route-api

A journey planning service for the city bus network of Denizli, Türkiye. Given an origin and a destination, it returns bus journeys with transfers, walking legs and live arrival information.

The service integrates with the municipality's public transport data service: it periodically syncs lines, stops and live vehicle positions, stores them in PostgreSQL and builds an in-memory transit graph from them.

## How it works

- **Routing:** an own implementation of McRAPTOR (multi-criteria RAPTOR) returns Pareto-optimal journeys by arrival time, number of transfers and walking distance.
- **Walking:** walking legs and distances come from a self-hosted GraphHopper instance on OpenStreetMap data.
- **Search:** address and place search, limited to Denizli, uses Photon.
- **Caching:** Redis holds short-lived live data; static network data is kept in PostgreSQL.
- **API:** Fastify with TypeBox schemas, which are also used to generate the OpenAPI documentation at `/docs`.

## Endpoints

| Endpoint | Purpose |
| --- | --- |
| `POST /api/route` | Journeys between two points |
| `GET /api/stations/nearby` | Stops near a location and the lines serving them |
| `GET /api/stations/all` | All stops |
| `GET /api/live/{line}` | Current vehicle positions on a line |
| `GET /api/search` | Address and place search |
| `GET /api/health` | Readiness, graph statistics and last sync time |

Request and response details are in [docs/API.md](docs/API.md) (Turkish).

## Running locally

Requirements: Node.js 22+, pnpm, Docker (for PostgreSQL, Redis, GraphHopper and Photon). A [Devbox](https://www.jetify.com/devbox) setup is included.

```sh
cp .env.example .env
docker compose up -d
pnpm install
pnpm check   # preflight: PostgreSQL, Redis, GraphHopper
pnpm dev
```

Tests: `pnpm test`.

## Note

This is an independent personal project and is not affiliated with Denizli Metropolitan Municipality. Transit data belongs to its provider.
