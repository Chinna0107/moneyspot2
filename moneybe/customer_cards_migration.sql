CREATE TABLE IF NOT EXISTS customer_cards (
  id SERIAL PRIMARY KEY,
  customer_id INTEGER REFERENCES customers(id) ON DELETE CASCADE,
  bank_name VARCHAR(100) NOT NULL,
  last_4_digits VARCHAR(4) NOT NULL,
  due_date_day INTEGER,
  created_at TIMESTAMP DEFAULT NOW()
);

ALTER TABLE transactions
ADD COLUMN IF NOT EXISTS customer_card_id INTEGER REFERENCES customer_cards(id) ON DELETE SET NULL;
