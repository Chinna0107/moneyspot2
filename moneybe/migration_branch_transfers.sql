CREATE TABLE IF NOT EXISTS branch_fund_transfers (
    id SERIAL PRIMARY KEY,
    request_no VARCHAR(50) UNIQUE NOT NULL,
    requesting_branch VARCHAR(100) NOT NULL,
    target_branch VARCHAR(100) NOT NULL,
    customer_id INT REFERENCES customers(id) ON DELETE SET NULL,
    customer_name VARCHAR(150),
    customer_phone VARCHAR(20),
    amount NUMERIC(12, 2) NOT NULL,
    purpose TEXT,
    urgency VARCHAR(20) DEFAULT 'Normal',
    status VARCHAR(30) DEFAULT 'pending', -- 'pending', 'approved', 'rejected', 'completed', 'cancelled'
    
    -- Dispatch / Sending wallet details
    from_wallet_id INT REFERENCES wallets(id) ON DELETE SET NULL,
    from_wallet_name VARCHAR(100),
    transfer_mode VARCHAR(50) DEFAULT 'Internal Wallet', -- 'Internal Wallet', 'Cash', 'UPI', 'Bank Transfer (NEFT/RTGS)'
    transaction_ref VARCHAR(100),
    dispatched_by INT REFERENCES users(id) ON DELETE SET NULL,
    dispatched_by_name VARCHAR(150),
    dispatched_at TIMESTAMP,

    -- Receiving wallet details
    to_wallet_id INT REFERENCES wallets(id) ON DELETE SET NULL,
    to_wallet_name VARCHAR(100),
    received_by INT REFERENCES users(id) ON DELETE SET NULL,
    received_by_name VARCHAR(150),
    received_at TIMESTAMP,

    -- Request creation audit
    requested_by INT REFERENCES users(id) ON DELETE SET NULL,
    requested_by_name VARCHAR(150),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    rejection_reason TEXT,
    remarks TEXT
);

CREATE INDEX IF NOT EXISTS idx_bft_requesting_branch ON branch_fund_transfers(requesting_branch);
CREATE INDEX IF NOT EXISTS idx_bft_target_branch ON branch_fund_transfers(target_branch);
CREATE INDEX IF NOT EXISTS idx_bft_status ON branch_fund_transfers(status);
CREATE INDEX IF NOT EXISTS idx_bft_customer_id ON branch_fund_transfers(customer_id);
