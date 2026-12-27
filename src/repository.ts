import type { Pool } from "pg";
import type { ListQuery, Repository, Status, Ticket } from "./domain.js";

export class MemoryRepository implements Repository {
  private records = new Map<string, Ticket>();
  async insert(ticket: Ticket) {
    this.records.set(ticket.id, { ...ticket });
    return { ...ticket };
  }
  async list(tenant: string, q: ListQuery) {
    return [...this.records.values()]
      .filter(
        (r) => r.tenant === tenant && (!q.status || r.status === q.status),
      )
      .sort(
        (a, b) =>
          b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
      )
      .slice(q.offset, q.offset + q.limit)
      .map((r) => ({ ...r }));
  }
  async get(tenant: string, id: string) {
    const r = this.records.get(id);
    return r?.tenant === tenant ? { ...r } : undefined;
  }
  async transition(tenant: string, id: string, expected: Status, next: Status) {
    const r = this.records.get(id);
    if (!r || r.tenant !== tenant || r.status !== expected) return undefined;
    const updated = { ...r, status: next };
    this.records.set(id, updated);
    return { ...updated };
  }
}
type Row = Omit<Ticket, "createdAt"> & { created_at: Date };
function map(row: Row): Ticket {
  const { created_at, ...data } = row;
  return { ...data, createdAt: created_at.toISOString() };
}
export class PgRepository implements Repository {
  constructor(private pool: Pool) {}
  async insert(t: Ticket) {
    const { rows } = await this.pool.query<Row>(
      "INSERT INTO requests(id,tenant,title,description,status,created_at) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
      [t.id, t.tenant, t.title, t.description, t.status, t.createdAt],
    );
    return map(rows[0]!);
  }
  async list(tenant: string, q: ListQuery) {
    const { rows } = await this.pool.query<Row>(
      "SELECT * FROM requests WHERE tenant=$1 AND ($2::text IS NULL OR status=$2) ORDER BY created_at DESC,id DESC LIMIT $3 OFFSET $4",
      [tenant, q.status ?? null, q.limit, q.offset],
    );
    return rows.map(map);
  }
  async get(tenant: string, id: string) {
    const { rows } = await this.pool.query<Row>(
      "SELECT * FROM requests WHERE tenant=$1 AND id=$2",
      [tenant, id],
    );
    return rows[0] ? map(rows[0]) : undefined;
  }
  async transition(tenant: string, id: string, expected: Status, next: Status) {
    const { rows } = await this.pool.query<Row>(
      "UPDATE requests SET status=$4 WHERE tenant=$1 AND id=$2 AND status=$3 RETURNING *",
      [tenant, id, expected, next],
    );
    return rows[0] ? map(rows[0]) : undefined;
  }
}
