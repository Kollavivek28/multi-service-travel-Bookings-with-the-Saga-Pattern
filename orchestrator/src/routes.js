const express = require('express');
const sagaService = require('./sagaService');

const router = express.Router();

// Health check endpoint
router.get('/health', (req, res) => {
  res.status(200).json({ status: 'healthy', service: 'orchestrator' });
});

// Create a new booking (start saga)
router.post('/bookings', async (req, res) => {
  try {
    const { userId, flightDetails, hotelDetails, carDetails, failAt, delayAt } = req.body;

    if (!userId) {
      return res.status(400).json({ error: 'userId is required' });
    }

    const result = await sagaService.executeSaga({
      userId,
      flightDetails: flightDetails || {},
      hotelDetails: hotelDetails || {},
      carDetails: carDetails || {},
      failAt,
      delayAt,
    });

    if (result.status === 'COMPLETED') {
      return res.status(201).json(result);
    } else {
      return res.status(500).json(result);
    }
  } catch (error) {
    console.error('Error creating booking:', error);
    return res.status(500).json({ error: 'Internal server error', details: error.message });
  }
});

// Get booking status
router.get('/bookings/:sagaId', async (req, res) => {
  try {
    const { sagaId } = req.params;
    const booking = await sagaService.getBookingStatus(sagaId);

    if (!booking) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    return res.status(200).json(booking);
  } catch (error) {
    console.error('Error getting booking:', error);
    return res.status(500).json({ error: 'Internal server error', details: error.message });
  }
});

// Get saga execution log
router.get('/sagas/:sagaId/log', async (req, res) => {
  try {
    const { sagaId } = req.params;
    const log = await sagaService.getSagaExecutionLog(sagaId);

    if (!log) {
      return res.status(404).json({ error: 'Saga not found' });
    }

    return res.status(200).json(log);
  } catch (error) {
    console.error('Error getting saga log:', error);
    return res.status(500).json({ error: 'Internal server error', details: error.message });
  }
});

module.exports = router;
