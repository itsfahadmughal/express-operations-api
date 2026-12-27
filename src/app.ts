import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import helmet from "helmet";
import { z, ZodError } from "zod";
import {
  Operations,
  ApiError,
  createSchema,
  querySchema,
  updateSchema,
  type Actor,
  type Repository,
} from "./domain.js";

export type Authenticate = (token: string) => Actor | undefined;
// Deliberately public fixture tokens. Never use as real credentials.
const fixtureTokens = new Map<string, Actor>(
  Object.entries({
    "demo-north-member": { tenant: "north-demo", role: "member" },
    "demo-north-manager": { tenant: "north-demo", role: "manager" },
    "demo-south-manager": { tenant: "south-demo", role: "manager" },
  } satisfies Record<string, Actor>),
);
export const demoAuthenticate: Authenticate = (token) =>
  fixtureTokens.get(token);

export function createApp(repo: Repository, authenticate: Authenticate) {
  const app = express();
  const service = new Operations(repo);
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(express.json({ limit: "32kb" }));
  app.get("/health", (_req, res) => res.json({ status: "ok" }));
  const actor = (req: Request): Actor => {
    const auth = req.header("authorization")?.match(/^Bearer ([^ ]+)$/i);
    const value = auth ? authenticate(auth[1]!) : undefined;
    if (!value)
      throw new ApiError(401, "unauthorized", "Valid bearer token required");
    return value;
  };
  const id = (req: Request) => z.uuid().parse(req.params.id);
  app.get("/v1/requests", async (req, res) => {
    const user = actor(req),
      query = querySchema.parse(req.query);
    const data = await service.list(user, query);
    res.json({
      data,
      pagination: { limit: query.limit, offset: query.offset },
    });
  });
  app.post("/v1/requests", async (req, res) => {
    const user = actor(req),
      ticket = await service.create(user, createSchema.parse(req.body));
    res
      .location("/v1/requests/" + ticket.id)
      .status(201)
      .json(ticket);
  });
  app.get("/v1/requests/:id", async (req, res) => {
    const user = actor(req);
    res.json(await service.get(user, id(req)));
  });
  app.patch("/v1/requests/:id/status", async (req, res) => {
    const user = actor(req);
    res.json(
      await service.transition(
        user,
        id(req),
        updateSchema.parse(req.body).status,
      ),
    );
  });
  app.use((_req, res) => {
    res
      .status(404)
      .json({ error: { code: "not_found", message: "Route not found" } });
  });
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ApiError) {
      if (err.status === 401) res.set("WWW-Authenticate", "Bearer");
      res
        .status(err.status)
        .json({ error: { code: err.code, message: err.message } });
      return;
    }
    if (err instanceof ZodError) {
      res
        .status(400)
        .json({
          error: {
            code: "validation_error",
            message: "Invalid request",
            fields: err.issues.map((i) => ({
              path: i.path,
              message: i.message,
            })),
          },
        });
      return;
    }
    const kind = (err as { type?: string })?.type;
    if (kind === "entity.too.large") {
      res
        .status(413)
        .json({
          error: {
            code: "payload_too_large",
            message: "JSON body exceeds limit",
          },
        });
      return;
    }
    if (kind === "entity.parse.failed") {
      res
        .status(400)
        .json({ error: { code: "invalid_json", message: "Malformed JSON" } });
      return;
    }
    console.error(
      "Unhandled API error",
      err instanceof Error ? err.name : "unknown",
    );
    res
      .status(500)
      .json({
        error: { code: "internal_error", message: "Unexpected server error" },
      });
  });
  return app;
}
