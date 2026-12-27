# Express Operations API

A synthetic multi-tenant operations-request backend demonstrating Express 5, TypeScript, PostgreSQL, schema validation and REST API design. This AI-assisted portfolio demo is distinct from any employer's software and uses invented tenants and data, not production credentials or source code.

## Why this project?

A team member can create requests, review a filtered list and inspect a request. Managers can advance requests from **open → in_review → resolved**. A tenant boundary ensures a caller cannot access another tenant's request even if they know its ID.

| Layer | Responsibility |
|---|---|
| Express | HTTP routes, JSON limits, error mapping and Helmet headers |
| Domain service | Authorization, workflow rules and optimistic conflict handling |
| Repository | Tenant-scoped queries; PostgreSQL persistence or memory test adapter |
| Migration | Database constraints, indexes and transaction-guarded schema history |

## Run locally with PostgreSQL

Requires Node.js 22+ and Docker Compose.

```sh
npm ci
npm run build
docker compose up -d --wait
export DATABASE_URL=postgres://demo:local-demo-only@127.0.0.1:5438/operations
npm run migrate
DEMO_MODE=true npm start
```

The example credentials and bearer tokens below are public fixtures, not secrets. The server binds to loopback and refuses to start unless demo mode is explicitly enabled.

Alternatively, an ephemeral demonstration without Docker: `DEMO_MODE=true STORAGE=memory npm start`. All records disappear on restart in that mode.

## Example request workflow

```sh
curl -i http://localhost:3000/v1/requests \
  -H 'Authorization: Bearer demo-north-member' \
  -H 'Content-Type: application/json' \
  -d '{"title":"Review synthetic invoice","description":"Verify the document fields"}'
curl 'http://localhost:3000/v1/requests?status=open&limit=10&offset=0' \
  -H 'Authorization: Bearer demo-north-manager'
```

Copy the returned request ID into the following command and replace REQUEST_ID:

```sh
curl -X PATCH http://localhost:3000/v1/requests/REQUEST_ID/status \
  -H 'Authorization: Bearer demo-north-manager' \
  -H 'Content-Type: application/json' -d '{"status":"in_review"}'
```

Try reading the request with `demo-south-manager`: the API returns 404 rather than leaking existence. Missing/invalid token returns 401; role violations return 403; invalid transitions return 409. See [OpenAPI example](openapi.yaml).

## Testing

```sh
npm test
npm audit --omit=dev
```

The HTTP test exercises both tenant isolation and the role gate, invalid inputs, workflow transitions including a concurrent update, pagination and filtering through a real Express server. With no test database it runs on an explicitly ephemeral memory adapter; PostgreSQL test is skipped. CI provisions a fresh disposable PostgreSQL service, runs the migration and runs the same contract against both adapters. To run locally with a **fresh disposable migrated database** configure `TEST_DATABASE_URL` (never use a real database; the suite inserts fixtures).

## Security and scope

Parameterized SQL, tenant-scoped repository queries, server-derived tenant identity, a manager-only transition, strict write validation, bounded pagination and body length, error sanitization and compare-and-set SQL updates are intentional. The fixtures are not real authentication: no password flow, OAuth/OIDC, database row-level security, rate limits, external TLS, audit trail or operational observability. This is a local learning/demo service, not a deployable production security boundary. The health endpoint is process-only, not a readiness probe.
