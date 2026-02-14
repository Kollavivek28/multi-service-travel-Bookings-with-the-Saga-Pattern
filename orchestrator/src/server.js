const express = require('express');
const routes = require('./routes');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());

// Request logging middleware
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
  next();
});

// Routes
app.use('/', routes);

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('SIGTERM received. Closing database connections...');
  await db.pool.end();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('SIGINT received. Closing database connections...');
  await db.pool.end();
  process.exit(0);
});

// Start server
app.listen(PORT, () => {
  console.log(`Orchestrator service running on port ${PORT}`);
  console.log('Environment:');
  console.log(`  - FLIGHT_SERVICE_URL: ${process.env.FLIGHT_SERVICE_URL}`);
  console.log(`  - HOTEL_SERVICE_URL: ${process.env.HOTEL_SERVICE_URL}`);
  console.log(`  - CAR_SERVICE_URL: ${process.env.CAR_SERVICE_URL}`);
  console.log(`  - PAYMENT_SERVICE_URL: ${process.env.PAYMENT_SERVICE_URL}`);
});
