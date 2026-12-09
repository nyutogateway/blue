-- Similarity search for the design knowledge base (requires pgvector; enabled on Supabase).
-- Dimension is a placeholder until the embedding provider is chosen.
create extension if not exists vector;

alter table design_references add column embedding vector(1024);
alter table feedback add column embedding vector(1024);

-- Versions are immutable, so their embeddings live in a side table.
create table version_embeddings (
  deliverable_version_id uuid primary key references deliverable_versions(id) on delete cascade,
  tenant_id uuid not null references tenants(id) on delete cascade,
  embedding vector(1024) not null
);
alter table version_embeddings enable row level security;
create policy version_embeddings_read on version_embeddings for select using (is_member(tenant_id));
create policy version_embeddings_write on version_embeddings for all
  using (can_write(tenant_id)) with check (can_write(tenant_id));

create index on design_references using hnsw (embedding vector_cosine_ops);
create index on feedback using hnsw (embedding vector_cosine_ops);
create index on version_embeddings using hnsw (embedding vector_cosine_ops);
