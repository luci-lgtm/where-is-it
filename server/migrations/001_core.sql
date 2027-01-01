CREATE TABLE person (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE CHECK (email = lower(email) AND email <> ''),
  google_sub TEXT UNIQUE,
  name TEXT,
  picture_url TEXT
);

CREATE TABLE session (
  id INTEGER PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  person_id INTEGER NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

-- name_key is the name without case and diacritics, used for uniqueness
CREATE TABLE place (
  id INTEGER PRIMARY KEY,
  parent_id INTEGER REFERENCES place(id),
  kind TEXT NOT NULL CHECK (kind IN ('level', 'cabin', 'room', 'furniture', 'compartment')),
  name TEXT NOT NULL CHECK (name <> ''),
  name_key TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  CHECK ((parent_id IS NULL) = (kind IN ('level', 'cabin')))
);
CREATE UNIQUE INDEX place_sibling_name ON place (ifnull(parent_id, 0), name_key);

CREATE TABLE product (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL CHECK (name <> ''),
  name_key TEXT NOT NULL UNIQUE,
  unit TEXT NOT NULL DEFAULT 'piece' CHECK (unit IN ('piece', 'pack', 'kg', 'g', 'l', 'ml')),
  is_food INTEGER NOT NULL DEFAULT 0 CHECK (is_food IN (0, 1)),
  minimum INTEGER CHECK (minimum > 0),           -- thousandths
  last_place_id INTEGER REFERENCES place(id) ON DELETE SET NULL
);

CREATE TABLE stock_entry (
  id INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES product(id),
  place_id INTEGER NOT NULL REFERENCES place(id),
  quantity INTEGER NOT NULL CHECK (quantity >= 0), -- thousandths
  expires_on TEXT
);
CREATE UNIQUE INDEX stock_entry_key ON stock_entry (product_id, place_id, ifnull(expires_on, ''));

CREATE TABLE tag (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL CHECK (name <> ''),
  name_key TEXT NOT NULL UNIQUE
);

CREATE TABLE product_tag (
  id INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES product(id),
  tag_id INTEGER NOT NULL REFERENCES tag(id),
  UNIQUE (product_id, tag_id)
);

-- The history. No foreign key to person: entries outlive removed people.
CREATE TABLE change (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id INTEGER NOT NULL,
  person_name TEXT NOT NULL,
  at TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('manual', 'assistant')),
  action TEXT NOT NULL,
  summary TEXT NOT NULL,
  rows TEXT NOT NULL,
  undoes_id INTEGER REFERENCES change(id)
);
