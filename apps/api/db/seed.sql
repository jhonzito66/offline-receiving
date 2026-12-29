-- Invented data. Safe to repeat: rows that already exist keep their current state.

INSERT INTO products (code, name) VALUES
  ('RICE-10', 'Rice 10 kg'),
  ('BEANS-5', 'Black beans 5 kg'),
  ('SUGAR-5', 'Sugar 5 kg'),
  ('FLOUR-10', 'Wheat flour 10 kg'),
  ('PASTA-6', 'Pasta 6 kg')
ON CONFLICT DO NOTHING;

INSERT INTO deliveries (id, supplier, expected_on) VALUES
  ('D-1001', 'Blue Heron Grains', '2026-12-28'),
  ('D-1002', 'Harbor Mill Co.', '2026-12-29'),
  ('D-1003', 'Northpine Foods', '2026-12-29')
ON CONFLICT DO NOTHING;

INSERT INTO invoice_lines (delivery_id, line_no, product_code, weight_grams) VALUES
  ('D-1001', 1, 'RICE-10', 40000),
  ('D-1001', 2, 'BEANS-5', 10000),
  -- D-1002: rice is 500 g lighter on the packing list, flour is only here, pasta is only on the packing list.
  ('D-1002', 1, 'RICE-10', 40000),
  ('D-1002', 2, 'FLOUR-10', 10000),
  ('D-1002', 3, 'BEANS-5', 5000),
  ('D-1002', 4, 'SUGAR-5', 5000),
  ('D-1003', 1, 'RICE-10', 20000),
  ('D-1003', 2, 'SUGAR-5', 10000),
  ('D-1003', 3, 'PASTA-6', 12000)
ON CONFLICT DO NOTHING;

INSERT INTO packing_list_boxes (delivery_id, barcode, product_code, weight_grams) VALUES
  ('D-1001', 'BOX-000101', 'RICE-10', 10000),
  ('D-1001', 'BOX-000102', 'RICE-10', 10000),
  ('D-1001', 'BOX-000103', 'RICE-10', 10000),
  ('D-1001', 'BOX-000104', 'RICE-10', 10000),
  ('D-1001', 'BOX-000105', 'BEANS-5', 5000),
  ('D-1001', 'BOX-000106', 'BEANS-5', 5000),
  ('D-1002', 'BOX-000201', 'RICE-10', 10000),
  ('D-1002', 'BOX-000202', 'RICE-10', 10000),
  ('D-1002', 'BOX-000203', 'RICE-10', 10000),
  ('D-1002', 'BOX-000204', 'RICE-10', 9500),
  ('D-1002', 'BOX-000205', 'BEANS-5', 5000),
  ('D-1002', 'BOX-000206', 'SUGAR-5', 5000),
  ('D-1002', 'BOX-000207', 'PASTA-6', 6000),
  -- Also listed in D-1001: the supplier's error that makes a second scan come back as already received.
  ('D-1003', 'BOX-000104', 'RICE-10', 10000),
  ('D-1003', 'BOX-000301', 'RICE-10', 10000),
  ('D-1003', 'BOX-000302', 'SUGAR-5', 5000),
  ('D-1003', 'BOX-000303', 'SUGAR-5', 5000),
  ('D-1003', 'BOX-000304', 'PASTA-6', 6000),
  ('D-1003', 'BOX-000305', 'PASTA-6', 6000)
ON CONFLICT DO NOTHING;
