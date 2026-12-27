CREATE TABLE IF NOT EXISTS requests (
  id uuid PRIMARY KEY,
  tenant text NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120),
  description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 2000),
  status text NOT NULL CHECK (status IN ('open','in_review','resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS requests_tenant_created_idx ON requests(tenant,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS requests_tenant_status_created_idx ON requests(tenant,status,created_at DESC,id DESC);
