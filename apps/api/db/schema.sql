-- Safe to repeat, but it does not change tables that already exist. After an edit, run `npm run db:reset`.

CREATE TABLE IF NOT EXISTS products (
  code text PRIMARY KEY,
  name text NOT NULL
);

CREATE TABLE IF NOT EXISTS deliveries (
  id text PRIMARY KEY,
  supplier text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  expected_on date NOT NULL,
  closed_at timestamptz,
  closed_with_differences boolean
);

CREATE TABLE IF NOT EXISTS invoice_lines (
  delivery_id text NOT NULL REFERENCES deliveries,
  line_no int NOT NULL,
  product_code text NOT NULL REFERENCES products,
  weight_grams int NOT NULL CHECK (weight_grams > 0),
  PRIMARY KEY (delivery_id, line_no)
);

CREATE TABLE IF NOT EXISTS packing_list_boxes (
  delivery_id text NOT NULL REFERENCES deliveries,
  barcode text NOT NULL,
  product_code text NOT NULL REFERENCES products,
  weight_grams int NOT NULL CHECK (weight_grams > 0),
  PRIMARY KEY (delivery_id, barcode)
);

CREATE TABLE IF NOT EXISTS received_boxes (
  id uuid PRIMARY KEY, -- scan ID created on the phone
  delivery_id text NOT NULL,
  barcode text NOT NULL UNIQUE, -- a box enters stock once, whichever delivery lists it
  scanned_at timestamptz NOT NULL, -- phone clock, for display only
  received_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (delivery_id, barcode) REFERENCES packing_list_boxes
);
