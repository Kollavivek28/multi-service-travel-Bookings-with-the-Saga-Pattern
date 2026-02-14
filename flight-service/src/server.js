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
  res.status(200).json({ status: 'healthy', service: 'flight-service' });
});

// Create a reservation
app.post('/reservations', (req, res) => {
  const { failAt, sagaId, ...flightDetails } = req.body;

  // Check if this service should fail
  if (failAt === 'flight') {
    console.log(`[FLIGHT] Simulating failure for saga: ${sagaId}`);
    return res.status(500).json({ error: 'Flight reservation failed (simulated)' });
  }

  const reservationId = uuidv4();
  
  const reservation = {
    reservationId,
    sagaId,
    ...flightDetails,
    status: 'CONFIRMED',
    createdAt: new Date().toISOString(),
  };

  reservations.set(reservationId, reservation);
  
  console.log(`[FLIGHT] Created reservation: ${reservationId} for saga: ${sagaId}`);
  
  return res.status(201).json({ reservationId });
});

// Cancel a reservation (compensating transaction)
app.delete('/reservations/:reservationId', (req, res) => {
  const { reservationId } = req.params;
  
  const reservation = reservations.get(reservationId);
  
  if (!reservation) {
    console.log(`[FLIGHT] Reservation not found: ${reservationId}`);
    // Return 204 even if not found (idempotent)
    return res.status(204).send();
  }

  reservation.status = 'CANCELLED';
  reservations.set(reservationId, reservation);
  
  console.log(`[FLIGHT] Cancelled reservation: ${reservationId}`);
  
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
  console.log(`Flight service running on port ${PORT}`);
});
