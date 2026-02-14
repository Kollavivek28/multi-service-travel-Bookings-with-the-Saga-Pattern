const express = require('express');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = process.env.PORT || 3000;

// In-memory storage for reservations
const reservations = new Map();

// Middleware
app.use(express.json());

// Request logging
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
  next();
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'healthy', service: 'car-service' });
});

// Helper function to delay response
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Create a reservation
app.post('/reservations', async (req, res) => {
  const { failAt, delayAt, sagaId, ...carDetails } = req.body;

  // Check if this service should delay (for timeout testing)
  if (delayAt === 'car') {
    console.log(`[CAR] Simulating 35 second delay for saga: ${sagaId}`);
    await delay(35000); // 35 seconds delay
  }

  // Check if this service should fail
  if (failAt === 'car') {
    console.log(`[CAR] Simulating failure for saga: ${sagaId}`);
    return res.status(500).json({ error: 'Car reservation failed (simulated)' });
  }

  const reservationId = uuidv4();
  
  const reservation = {
    reservationId,
    sagaId,
    ...carDetails,
    status: 'CONFIRMED',
    createdAt: new Date().toISOString(),
  };

  reservations.set(reservationId, reservation);
  
  console.log(`[CAR] Created reservation: ${reservationId} for saga: ${sagaId}`);
  
  return res.status(201).json({ reservationId });
});

// Cancel a reservation (compensating transaction)
app.delete('/reservations/:reservationId', (req, res) => {
  const { reservationId } = req.params;
  
  const reservation = reservations.get(reservationId);
  
  if (!reservation) {
    console.log(`[CAR] Reservation not found: ${reservationId}`);
    // Return 204 even if not found (idempotent)
    return res.status(204).send();
  }

  reservation.status = 'CANCELLED';
  reservations.set(reservationId, reservation);
  
  console.log(`[CAR] Cancelled reservation: ${reservationId}`);
  
  return res.status(204).send();
});

// Get reservation details (optional, for debugging)
app.get('/reservations/:reservationId', (req, res) => {
  const { reservationId } = req.params;
  
  const reservation = reservations.get(reservationId);
  
  if (!reservation) {
    return res.status(404).json({ error: 'Reservation not found' });
  }

  return res.status(200).json(reservation);
});

// List all reservations (optional, for debugging)
app.get('/reservations', (req, res) => {
  const allReservations = Array.from(reservations.values());
  return res.status(200).json(allReservations);
});

// Start server
app.listen(PORT, () => {
  console.log(`Car service running on port ${PORT}`);
});
