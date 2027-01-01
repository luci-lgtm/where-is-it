-- Both are JSON in the level's coordinates; see shared/floor-plan.ts.
ALTER TABLE place ADD COLUMN shape TEXT CHECK (shape IS NULL OR json_valid(shape));
ALTER TABLE place ADD COLUMN plan TEXT CHECK (plan IS NULL OR (json_valid(plan) AND parent_id IS NULL));
