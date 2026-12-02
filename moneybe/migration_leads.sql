-- Leads table
CREATE TABLE IF NOT EXISTS leads (
  id                SERIAL PRIMARY KEY,
  employee_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  branch            VARCHAR(255),

  -- Basic Details
  cust_name         VARCHAR(255) NOT NULL,
  mobile            VARCHAR(10)  NOT NULL,
  email             VARCHAR(255),

  -- Lead Details
  lead_type         VARCHAR(100) NOT NULL,
  required_amount   NUMERIC(12,2) DEFAULT 0,
  company_name      VARCHAR(255),
  job_type          VARCHAR(50),
  cibil_score       INTEGER,

  -- Additional
  location          VARCHAR(255),
  remarks           TEXT,

  -- Documents
  aadhar_url        TEXT,
  pan_url           TEXT,
  bank_stmt_url     TEXT,
  payslip_url       TEXT,

  -- Status & Assignment
  status            VARCHAR(20) DEFAULT 'new',
  assigned_to       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  followup_date     DATE,
  converted_value   NUMERIC(12,2) DEFAULT 0,

  created_at        TIMESTAMP DEFAULT NOW(),
  updated_at        TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leads_employee  ON leads(employee_id);
CREATE INDEX IF NOT EXISTS idx_leads_status    ON leads(status);
CREATE INDEX IF NOT EXISTS idx_leads_branch    ON leads(branch);
CREATE INDEX IF NOT EXISTS idx_leads_created   ON leads(created_at);
