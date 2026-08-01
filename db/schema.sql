-- Supabase / Postgres schema behind the Telegram assistant.
--
-- Reconstructed from the tables the workflow reads and writes. Column names
-- match the live instance; no production data is included.
--
-- Two logical groups:
--   1. Conversation + CRM state  (customers, conversations, categories, appointments)
--   2. Retrieval + memory        (documents, chat_storage)

-- ---------------------------------------------------------------- 1. CRM

-- One row per person who has ever messaged the bot. Created on first contact
-- by the "Find Customer" -> "Customer Exists?" -> "Create Customer" branch, so
-- the rest of the flow can always assume a customer_id exists.
create table customers (
    id          bigint generated always as identity primary key,
    telegram_id bigint      not null unique,   -- Telegram chat id, the identity key
    first_name  text,
    last_name   text,
    phone       text,
    status      text        not null default 'active',
    created_at  timestamptz not null default now()
);

create index on customers (telegram_id);

-- Fixed lookup list. The classifier is constrained to these names so the CRM
-- gets a stable enum instead of whatever wording the model invents.
create table categories (
    id   bigint generated always as identity primary key,
    name text not null unique
);

insert into categories (name) values
    ('Information Request'),
    ('Needs Human Action'),
    ('Pending'),
    ('Completed'),
    ('Callback Requested');

-- A conversation is a session, not a single message. The workflow looks for an
-- open ('active') conversation for the customer and reuses it; only when there
-- is none does it open a new one. summary/category_id are overwritten after
-- every turn, so the CRM list always shows the latest state.
create table chatbot_conversations (
    id               bigint generated always as identity primary key,
    customer_id      bigint      not null references customers (id),
    category_id      bigint      references categories (id),
    platform_type    text        not null,             -- 'telegram', 'whatsapp', ...
    status           text        not null default 'active',
    summary          text,
    message_count    integer     not null default 0,
    first_message_at timestamptz not null default now(),
    last_message_at  timestamptz not null default now()
);

-- Partial index: the hot path is "is there an open conversation for this
-- customer", which only ever touches active rows.
create index on chatbot_conversations (customer_id) where status = 'active';

-- Written only when the classifier reports has_appointment = true AND the
-- category is 'Completed'. The calendar event itself is created by the agent's
-- create_appointment tool; this table is the CRM-side record of it.
create table appointments (
    id               bigint generated always as identity primary key,
    customer_id      bigint      not null references customers (id),
    conversation_id  bigint      references chatbot_conversations (id),
    doctor_name      text,
    treatment        text,
    appointment_date timestamptz,
    status           text        not null default 'pending',
    created_at       timestamptz not null default now()
);

-- ------------------------------------------------- 2. retrieval and memory

create extension if not exists vector;

-- Knowledge base chunks. metadata->>'file_id' holds the Google Drive file id,
-- which is what lets the ingestion path delete a document's old chunks before
-- re-indexing an updated file instead of accumulating duplicates.
create table documents (
    id        bigint generated always as identity primary key,
    content   text,
    metadata  jsonb,
    embedding vector(768)          -- Google Vertex text embeddings
);

create index on documents using ivfflat (embedding vector_cosine_ops);
create index on documents using gin (metadata);

-- Similarity search function called by the n8n Supabase Vector Store node.
create or replace function match_documents (
    query_embedding vector(768),
    match_count     int default null,
    filter          jsonb default '{}'
) returns table (
    id         bigint,
    content    text,
    metadata   jsonb,
    similarity float
)
language plpgsql
as $$
begin
    return query
    select
        d.id,
        d.content,
        d.metadata,
        1 - (d.embedding <=> query_embedding) as similarity
    from documents d
    where d.metadata @> filter
    order by d.embedding <=> query_embedding
    limit match_count;
end;
$$;

-- Short-term chat memory, written by n8n's Postgres Chat Memory node.
-- session_id is the Telegram chat id; the node keeps the last 10 turns.
create table chat_storage (
    id         serial primary key,
    session_id varchar not null,
    message    jsonb   not null
);

create index on chat_storage (session_id);
