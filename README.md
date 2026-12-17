# ZOID Community & Archives API

NestJS REST API for ZOID community, athlete archives, events and contact.

**Stack:** NestJS + TypeScript, Supabase Auth, Supabase PostgreSQL and Supabase Storage. No ORM, Redis, microservices or separate database.

## Scope
In scope: profiles, community posts/interactions, archive stories/submissions, events/RSVPs, contact enquiries, image uploads, authentication and authorization.
Out of scope: storefront, products, cart, checkout, orders, delivery, inventory and commerce administration.

## Status
Phase 1 backend foundation and Phase 2 authentication/profile/access-control implementation are merged into `main`. Phase 3 implements the Community API and its Supabase schema. Phase 4 implements Archives and content moderation. See [audit](docs/CODEBASE_AUDIT.md), [database design](docs/DATABASE_DESIGN.md), [API contract](docs/API_CONTRACT.md), [roadmap](docs/IMPLEMENTATION_ROADMAP.md) and [Phase 2 Auth setup](docs/PHASE_2_AUTH_SETUP.md).

## Requirements and setup
- Node.js 20+
- npm 10+ (or compatible package manager)
- Supabase project for integration work

```bash
npm install
cp .env.example .env
# Fill in Supabase values
npm run start:dev
```

Default API: `http://localhost:3000`; health check: `GET /api/v1/health`.

## Commands
- `npm run start:dev` — watch mode
- `npm run build` — production build
- `npm run start:prod` — run compiled API
- `npm run format`
- `npm test` / `npm run test:watch` / `npm run test:cov`

## Design principles\n- Community and Archives have independent APIs and content tables; both use the shared, database-driven sport-category catalogue.\n- Archive stories require a member-owned cover image path.
- NestJS owns HTTP routing, validation, orchestration and business rules.
- Supabase Auth owns identity and credentials.
- Supabase PostgreSQL owns persistent application data.
- Supabase Storage owns uploaded media.
- The service-role secret is server-only.
- Use database constraints and RLS as defence in depth.
- Version routes under `/api/v1`.

Frontend audit: [eddy-mfon/Zoid](https://github.com/eddy-mfon/Zoid), `main`. Backend repository: [tokeniyi/zoid-archives](https://github.com/tokeniyi/zoid-archives).
