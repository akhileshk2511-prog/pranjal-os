-- Conditional PostGIS columns. lat/lng numerics stay the source of truth; geo is a STORED generated column.
-- Without PostGIS this migration is a no-op and geo queries fall back to a bounding box on (lat, lng) + haversine.
DO $$
DECLARE t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') THEN
    FOREACH t IN ARRAY ARRAY['listings','properties','buildings','projects','micro_markets','branches'] LOOP
      EXECUTE format(
        'ALTER TABLE %I ADD COLUMN IF NOT EXISTS geo geography(Point,4326) GENERATED ALWAYS AS (CASE WHEN lat IS NOT NULL AND lng IS NOT NULL THEN ST_SetSRID(ST_MakePoint(lng::float8, lat::float8), 4326)::geography END) STORED', t);
      EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I USING gist (geo)', t || '_geo_gist', t);
    END LOOP;
  END IF;
END $$;
