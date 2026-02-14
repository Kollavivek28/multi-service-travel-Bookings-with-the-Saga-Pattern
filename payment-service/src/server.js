const express = require('express');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = process.env.PORT || 3000;

// In-memory storage for payments
const payments = new Map();
const refunds = new Map();

// Middleware
app.use(express.json());

// Request logging
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
  next();
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'healthy', service: 'payment-service' });
});

// Process a payment
app.post('/payments', (req, res) => {
  const { failAt, sagaId, userId, amount, ...paymentDetails } = req.body;

  // Check if this service should fail
  if (failAt === 'payment') {
    console.log(`[PAYMENT] Simulating failure for saga: ${sagaId}`);
    return res.status(500).json({ error: 'Payment processing failed (simulated)' });
  }

  const paymentId = uuidv4();
  
  const payment = {
    paymentId,
    sagaId,
    userId,
    amount: amount || 0,
    ...paymentDetails,
    status: 'COMPLETED',
    createdAt: new Date().toISOString(),
  };

  payments.set(paymentId, payment);
  
  console.log(`[PAYMENT] Processed payment: ${paymentId} for saga: ${sagaId}, amount: ${amount}`);
  
  return res.status(201).json({ paymentId });
});

// Issue a refund (compensating transaction)
app.post('/refunds', (req, res) => {
  const { paymentId } = req.body;

  if (!paymentId) {
    return res.status(400).json({ error: 'paymentId is required' });
  }

  const payment = payments.get(paymentId);
  
  if (!payment) {
    console.log(`[PAYMENT] Payment not found for refund: ${paymentId}`);
    // Still create refund record for idempotency
  }

  const refundId = uuidv4();
  
  const refund = {
    refundId,
    paymentId,
    amount: payment?.amount || 0,
    status: 'COMPLETED',
    createdAt: new Date().toISOString(),
  };

  refunds.set(refundId, refund);

  // Update payment status
  if (payment) {
    payment.status = 'REFUNDED';
    payments.set(paymentId, payment);
  }
  
  console.log(`[PAYMENT] Issued refund: ${refundId} for payment: ${paymentId}`);
  
  return res.status(201).json({ refundId });
});

// Get payment details (optional, for debugging)
app.get('/payments/:paymentId', (req, res) => {
  const { paymentId } = req.params;
  
  const payment = payments.get(paymentId);
  
  if (!payment) {
    return res.status(404).json({ error: 'Payment not found' });
  }

  return res.status(200).json(payment);
});

// List all payments (optional, for debugging)
app.get('/payments', (req, res) => {
  const allPayments = Array.from(payments.values());
  return res.status(200).json(allPayments);
});

// List all refunds (optional, for debugging)
app.get('/refunds', (req, res) => {
  const allRefunds = Array.from(refunds.values());
  return res.status(200).json(allRefunds);
});

// Start server
app.listen(PORT, () => {
  console.log(`Payment service running on port ${PORT}`);
});
