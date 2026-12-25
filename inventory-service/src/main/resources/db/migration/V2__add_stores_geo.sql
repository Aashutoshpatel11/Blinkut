CREATE TABLE IF NOT EXISTS inventory.stores (
    id   VARCHAR(64) PRIMARY KEY,
    name VARCHAR(128) NOT NULL,
    lat  DOUBLE PRECISION NOT NULL,
    lng  DOUBLE PRECISION NOT NULL
);

-- Seed sample dark stores (Delhi NCR coordinates) for immediate testing
INSERT INTO inventory.stores (id, name, lat, lng) VALUES
  ('store-1', 'Dark Store Sector 18',  28.5708, 77.3261),
  ('store-2', 'Dark Store Sector 62',  28.6279, 77.3649),
  ('store-3', 'Dark Store Indirapuram', 28.6415, 77.3714),
  ('store-4', 'Dark Store Gurugram',   28.4595, 77.0266)
ON CONFLICT (id) DO NOTHING;