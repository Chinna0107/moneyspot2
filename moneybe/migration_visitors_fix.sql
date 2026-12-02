-- Fix visitors table: add missing visitor_id column
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS visitor_id VARCHAR(255);

-- Backfill existing rows so NOT NULL constraint can be applied
UPDATE visitors SET visitor_id = 'legacy_' || id::text WHERE visitor_id IS NULL;

-- Now enforce NOT NULL
ALTER TABLE visitors ALTER COLUMN visitor_id SET NOT NULL;

-- Add unique index for ON CONFLICT to work
CREATE UNIQUE INDEX IF NOT EXISTS idx_visitors_unique_day
  ON visitors (visitor_id, DATE(visited_at + INTERVAL '5 hours 30 minutes'));
