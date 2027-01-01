CREATE TABLE shopping_entry (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES product(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0), -- thousandths
  origin TEXT NOT NULL CHECK (origin IN ('automatic', 'manual')),
  ticked_at TEXT,
  ticked_by INTEGER
);
-- A product is on the list at most once.
CREATE UNIQUE INDEX shopping_open ON shopping_entry (product_id) WHERE ticked_at IS NULL;
