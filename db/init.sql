-- Create sagas table
CREATE TABLE IF NOT EXISTS sagas (
    saga_id UUID PRIMARY KEY NOT NULL,
    status VARCHAR(255) NOT NULL,
    current_step VARCHAR(255) NOT NULL,
    user_id VARCHAR(255),
    flight_reservation_id VARCHAR(255),
    hotel_reservation_id VARCHAR(255),
    car_reservation_id VARCHAR(255),
    payment_id VARCHAR(255),
    error_message TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Create saga_logs table
CREATE TABLE IF NOT EXISTS saga_logs (
    log_id SERIAL PRIMARY KEY,
    saga_id UUID NOT NULL REFERENCES sagas(saga_id) ON DELETE CASCADE,
    step_name VARCHAR(255) NOT NULL,
    status VARCHAR(255) NOT NULL,
    details TEXT,
    created_at TIMESTAMP DEFAULT NOW()
);

-- Create index for faster queries
CREATE INDEX IF NOT EXISTS idx_saga_logs_saga_id ON saga_logs(saga_id);
CREATE INDEX IF NOT EXISTS idx_sagas_status ON sagas(status);

-- Create function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Create trigger to auto-update updated_at
DROP TRIGGER IF EXISTS update_sagas_updated_at ON sagas;
CREATE TRIGGER update_sagas_updated_at
    BEFORE UPDATE ON sagas
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();
