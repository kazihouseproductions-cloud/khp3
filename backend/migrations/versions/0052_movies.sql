ALTER TABLE media.file_versions ADD COLUMN movie jsonb CHECK(
 movie IS NULL OR (still IS NULL AND jsonb_typeof(movie)='object' AND movie->>'fps'='24'
 AND (movie->>'frames')::integer BETWEEN 1 AND 1440));
