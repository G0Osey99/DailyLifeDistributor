ALTER TABLE days ADD COLUMN manual TEXT CHECK (manual IS NULL OR json_valid(manual));
