-- Ids must never be reused: the history and undo refer to rows by id.
-- The inventory tables are still empty at this version, so they are simply recreated.
-- People keep their rows, and so their sessions.

CREATE TABLE person_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE CHECK (email = lower(email) AND email <> ''),
  google_sub TEXT UNIQUE,
  name TEXT,
  picture_url TEXT
);
INSERT INTO person_new SELECT id, email, google_sub, name, picture_url FROM person;
DROP TABLE person;
ALTER TABLE person_new RENAME TO person;

DROP TABLE product_tag;
DROP TABLE tag;
DROP TABLE stock_entry;
DROP TABLE product;
DROP TABLE place;

CREATE TABLE place (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  parent_id INTEGER REFERENCES place(id),
  kind TEXT NOT NULL CHECK (kind IN ('level', 'cabin', 'room', 'furniture', 'compartment')),
  name TEXT NOT NULL CHECK (name <> ''),
  name_key TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  CHECK ((parent_id IS NULL) = (kind IN ('level', 'cabin')))
);
CREATE UNIQUE INDEX place_sibling_name ON place (ifnull(parent_id, 0), name_key);

CREATE TABLE product (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL CHECK (name <> ''),
  name_key TEXT NOT NULL UNIQUE,
  unit TEXT NOT NULL DEFAULT 'piece' CHECK (unit IN ('piece', 'pack', 'kg', 'g', 'l', 'ml')),
  is_food INTEGER NOT NULL DEFAULT 0 CHECK (is_food IN (0, 1)),
  minimum INTEGER CHECK (minimum > 0),           -- thousandths
  last_place_id INTEGER REFERENCES place(id) ON DELETE SET NULL
);

CREATE TABLE stock_entry (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES product(id),
  place_id INTEGER NOT NULL REFERENCES place(id),
  quantity INTEGER NOT NULL CHECK (quantity >= 0), -- thousandths
  expires_on TEXT
);
CREATE UNIQUE INDEX stock_entry_key ON stock_entry (product_id, place_id, ifnull(expires_on, ''));

CREATE TABLE tag (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL CHECK (name <> ''),
  name_key TEXT NOT NULL UNIQUE
);

CREATE TABLE product_tag (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES product(id),
  tag_id INTEGER NOT NULL REFERENCES tag(id),
  UNIQUE (product_id, tag_id)
);
