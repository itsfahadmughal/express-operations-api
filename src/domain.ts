import { randomUUID } from "node:crypto";
import { z } from "zod";

export const statuses = ["open", "in_review", "resolved"] as const;
export type Status = (typeof statuses)[number];
export type Role = "member" | "manager";
export type Actor = { tenant: string; role: Role };
export type Ticket = {
  id: string;
  tenant: string;
  title: string;
  description: string;
  status: Status;
  createdAt: string;
};
export const createSchema = z.strictObject({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(1).max(2000),
});
export const querySchema = z.object({
  status: z.enum(statuses).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
});
export const updateSchema = z.strictObject({ status: z.enum(statuses) });
export type ListQuery = z.infer<typeof querySchema>;
export interface Repository {
  insert(ticket: Ticket): Promise<Ticket>;
  list(tenant: string, query: ListQuery): Promise<Ticket[]>;
  get(tenant: string, id: string): Promise<Ticket | undefined>;
  transition(
    tenant: string,
    id: string,
    expected: Status,
    next: Status,
  ): Promise<Ticket | undefined>;
}
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export const canTransition = (from: Status, to: Status) =>
  (from === "open" && to === "in_review") ||
  (from === "in_review" && to === "resolved");
export class Operations {
  constructor(private repo: Repository) {}
  create(actor: Actor, input: z.infer<typeof createSchema>) {
    return this.repo.insert({
      id: randomUUID(),
      tenant: actor.tenant,
      ...input,
      status: "open",
      createdAt: new Date().toISOString(),
    });
  }
  list(actor: Actor, query: ListQuery) {
    return this.repo.list(actor.tenant, query);
  }
  async get(actor: Actor, id: string) {
    const ticket = await this.repo.get(actor.tenant, id);
    if (!ticket) throw new ApiError(404, "not_found", "Request not found");
    return ticket;
  }
  async transition(actor: Actor, id: string, next: Status) {
    if (actor.role !== "manager")
      throw new ApiError(403, "forbidden", "Manager role required");
    const before = await this.get(actor, id);
    if (!canTransition(before.status, next))
      throw new ApiError(
        409,
        "invalid_transition",
        "Only open → in_review → resolved transitions are supported",
      );
    const updated = await this.repo.transition(
      actor.tenant,
      id,
      before.status,
      next,
    );
    if (!updated)
      throw new ApiError(
        409,
        "concurrent_update",
        "Request changed; refresh and retry",
      );
    return updated;
  }
}
