-- Optional PostgreSQL schema, independent from the client-only site.
-- Target PostgreSQL 16+, PostGIS 3.4+ and pgvector 0.8+. Provision extensions
-- in public using the appropriate administrative role before importing.
BEGIN;
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS vector;
CREATE SCHEMA IF NOT EXISTS draw2earth;
CREATE TABLE IF NOT EXISTS draw2earth.catalog (
    revision text PRIMARY KEY CHECK (revision ~ '^[a-f0-9]{64}$'),
    created_at timestamptz NOT NULL DEFAULT now(),
    files jsonb NOT NULL CHECK (jsonb_typeof(files) = 'array'),
    feature_count integer NOT NULL CHECK (feature_count > 0),
    header real[] NOT NULL CHECK (
        array_ndims(header) = 1 AND array_lower(header,1) = 1 AND cardinality(header) = 64
        AND header[38] = feature_count AND header[39] = 2001
    ),
    training_count integer GENERATED ALWAYS AS (header[37]::integer) STORED,
    index_version integer GENERATED ALWAYS AS (header[39]::integer) STORED
);

-- Rows with different learned weights must never share an ANN graph.
-- Every revision is an immutable import in its own partition.
CREATE TABLE IF NOT EXISTS draw2earth.feature (
    revision text NOT NULL REFERENCES draw2earth.catalog(revision),
    ordinal integer NOT NULL CHECK (ordinal >= 0),
    attrs jsonb NOT NULL CHECK (jsonb_typeof(attrs) = 'object' AND NOT (attrs ? 'paths')),
    id text GENERATED ALWAYS AS (attrs->>'id') STORED NOT NULL,
    name text GENERATED ALWAYS AS (attrs->>'name') STORED NOT NULL,
    category text GENERATED ALWAYS AS (attrs->>'cat') STORED NOT NULL,
    country text GENERATED ALWAYS AS (attrs->>'country') STORED NOT NULL,
    city text GENERATED ALWAYS AS (attrs->>'city') STORED NOT NULL,
    source text GENERATED ALWAYS AS (attrs->>'source') STORED NOT NULL,
    geom geometry(MultiLineString,4326) NOT NULL,
    descriptor vector(64) NOT NULL,
    embedding vector(36) NOT NULL,
    oriented vector(60) NOT NULL,
    PRIMARY KEY (revision, ordinal),
    UNIQUE (revision, id),
    CHECK (country = '' OR country ~ '^[A-Z]{2}$'),
    CHECK (NOT ST_IsEmpty(geom) AND ST_IsValid(geom)
           AND ST_XMin(geom::box3d) >= -180 AND ST_XMax(geom::box3d) <= 180
           AND ST_YMin(geom::box3d) >= -90 AND ST_YMax(geom::box3d) <= 90)
) PARTITION BY LIST (revision);

CREATE INDEX IF NOT EXISTS feature_geo ON draw2earth.feature USING gist (geom);
CREATE INDEX IF NOT EXISTS feature_rotate ON draw2earth.feature USING hnsw (embedding vector_l2_ops);
CREATE INDEX IF NOT EXISTS feature_oriented ON draw2earth.feature USING hnsw (oriented vector_l2_ops);
CREATE INDEX IF NOT EXISTS feature_category ON draw2earth.feature (category);
CREATE INDEX IF NOT EXISTS feature_location ON draw2earth.feature (country, city);
CREATE INDEX IF NOT EXISTS feature_modes ON draw2earth.feature USING gin ((attrs->'modes'));
CREATE INDEX IF NOT EXISTS feature_source ON draw2earth.feature (source);
COMMIT;

