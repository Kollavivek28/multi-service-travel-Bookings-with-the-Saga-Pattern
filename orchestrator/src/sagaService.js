const { v4: uuidv4 } = require('uuid');
const axios = require('axios');
const db = require('./db');

const FLIGHT_SERVICE_URL = process.env.FLIGHT_SERVICE_URL || 'http://localhost:3001';
const HOTEL_SERVICE_URL = process.env.HOTEL_SERVICE_URL || 'http://localhost:3002';
const CAR_SERVICE_URL = process.env.CAR_SERVICE_URL || 'http://localhost:3003';
const PAYMENT_SERVICE_URL = process.env.PAYMENT_SERVICE_URL || 'http://localhost:3004';

const HTTP_TIMEOUT = parseInt(process.env.HTTP_TIMEOUT) || 30000;

const axiosInstance = axios.create({
  timeout: HTTP_TIMEOUT,
});

// Saga step definitions
const STEPS = {
  RESERVE_FLIGHT: 'RESERVE_FLIGHT',
  RESERVE_HOTEL: 'RESERVE_HOTEL',
  RESERVE_CAR: 'RESERVE_CAR',
  PROCESS_PAYMENT: 'PROCESS_PAYMENT',
};

const COMPENSATION_STEPS = {
  CANCEL_FLIGHT: 'CANCEL_FLIGHT',
  CANCEL_HOTEL: 'CANCEL_HOTEL',
  CANCEL_CAR: 'CANCEL_CAR',
  REFUND_PAYMENT: 'REFUND_PAYMENT',
};

// Status constants
const STATUS = {
  STARTED: 'STARTED',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
};

const LOG_STATUS = {
  STARTED: 'STARTED',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  COMPENSATION_STARTED: 'COMPENSATION_STARTED',
  COMPENSATION_COMPLETED: 'COMPENSATION_COMPLETED',
};

// Create saga record
async function createSaga(userId) {
  const sagaId = uuidv4();
  const query = `
    INSERT INTO sagas (saga_id, status, current_step, user_id)
    VALUES ($1, $2, $3, $4)
    RETURNING *
  `;
  const result = await db.query(query, [sagaId, STATUS.STARTED, 'INIT', userId]);
  return result.rows[0];
}

// Update saga status
async function updateSaga(sagaId, updates) {
  const fields = [];
  const values = [];
  let paramIndex = 1;

  for (const [key, value] of Object.entries(updates)) {
    const snakeKey = key.replace(/([A-Z])/g, '_$1').toLowerCase();
    fields.push(`${snakeKey} = $${paramIndex}`);
    values.push(value);
    paramIndex++;
  }

  values.push(sagaId);
  const query = `
    UPDATE sagas 
    SET ${fields.join(', ')}
    WHERE saga_id = $${paramIndex}
    RETURNING *
  `;
  const result = await db.query(query, values);
  return result.rows[0];
}

// Get saga by ID
async function getSaga(sagaId) {
  const query = 'SELECT * FROM sagas WHERE saga_id = $1';
  const result = await db.query(query, [sagaId]);
  return result.rows[0];
}

// Log saga step
async function logStep(sagaId, stepName, status, details = null) {
  const query = `
    INSERT INTO saga_logs (saga_id, step_name, status, details)
    VALUES ($1, $2, $3, $4)
    RETURNING *
  `;
  const result = await db.query(query, [sagaId, stepName, status, details]);
  return result.rows[0];
}

// Get saga logs
async function getSagaLogs(sagaId) {
  const query = `
    SELECT step_name, status, details, created_at 
    FROM saga_logs 
    WHERE saga_id = $1 
    ORDER BY created_at ASC, log_id ASC
  `;
  const result = await db.query(query, [sagaId]);
  return result.rows;
}

// Execute saga step with logging
async function executeStep(sagaId, stepName, operation) {
  await logStep(sagaId, stepName, LOG_STATUS.STARTED);
  await updateSaga(sagaId, { currentStep: stepName, status: STATUS.IN_PROGRESS });

  try {
    const result = await operation();
    await logStep(sagaId, stepName, LOG_STATUS.COMPLETED, JSON.stringify(result));
    return { success: true, data: result };
  } catch (error) {
    const errorMessage = error.response?.data?.error || error.message || 'Unknown error';
    await logStep(sagaId, stepName, LOG_STATUS.FAILED, errorMessage);
    return { success: false, error: errorMessage };
  }
}

// Execute compensation step
async function executeCompensation(sagaId, stepName, operation) {
  await logStep(sagaId, stepName, LOG_STATUS.COMPENSATION_STARTED);

  try {
    await operation();
    await logStep(sagaId, stepName, LOG_STATUS.COMPENSATION_COMPLETED);
    return { success: true };
  } catch (error) {
    const errorMessage = error.response?.data?.error || error.message || 'Unknown error';
    await logStep(sagaId, stepName, LOG_STATUS.FAILED, `Compensation failed: ${errorMessage}`);
    return { success: false, error: errorMessage };
  }
}

// Reserve flight
async function reserveFlight(sagaId, flightDetails, failAt) {
  return executeStep(sagaId, STEPS.RESERVE_FLIGHT, async () => {
    const response = await axiosInstance.post(`${FLIGHT_SERVICE_URL}/reservations`, {
      ...flightDetails,
      sagaId,
      failAt,
    });
    return response.data;
  });
}

// Reserve hotel
async function reserveHotel(sagaId, hotelDetails, failAt) {
  return executeStep(sagaId, STEPS.RESERVE_HOTEL, async () => {
    const response = await axiosInstance.post(`${HOTEL_SERVICE_URL}/reservations`, {
      ...hotelDetails,
      sagaId,
      failAt,
    });
    return response.data;
  });
}

// Reserve car
async function reserveCar(sagaId, carDetails, failAt, delayAt) {
  return executeStep(sagaId, STEPS.RESERVE_CAR, async () => {
    const response = await axiosInstance.post(`${CAR_SERVICE_URL}/reservations`, {
      ...carDetails,
      sagaId,
      failAt,
      delayAt,
    });
    return response.data;
  });
}

// Process payment
async function processPayment(sagaId, paymentDetails, failAt) {
  return executeStep(sagaId, STEPS.PROCESS_PAYMENT, async () => {
    const response = await axiosInstance.post(`${PAYMENT_SERVICE_URL}/payments`, {
      ...paymentDetails,
      sagaId,
      failAt,
    });
    return response.data;
  });
}

// Cancel flight reservation
async function cancelFlight(sagaId, reservationId) {
  return executeCompensation(sagaId, COMPENSATION_STEPS.CANCEL_FLIGHT, async () => {
    await axiosInstance.delete(`${FLIGHT_SERVICE_URL}/reservations/${reservationId}`);
  });
}

// Cancel hotel reservation
async function cancelHotel(sagaId, reservationId) {
  return executeCompensation(sagaId, COMPENSATION_STEPS.CANCEL_HOTEL, async () => {
    await axiosInstance.delete(`${HOTEL_SERVICE_URL}/reservations/${reservationId}`);
  });
}

// Cancel car reservation
async function cancelCar(sagaId, reservationId) {
  return executeCompensation(sagaId, COMPENSATION_STEPS.CANCEL_CAR, async () => {
    await axiosInstance.delete(`${CAR_SERVICE_URL}/reservations/${reservationId}`);
  });
}

// Refund payment
async function refundPayment(sagaId, paymentId) {
  return executeCompensation(sagaId, COMPENSATION_STEPS.REFUND_PAYMENT, async () => {
    await axiosInstance.post(`${PAYMENT_SERVICE_URL}/refunds`, { paymentId });
  });
}

// Execute compensations in reverse order
async function executeCompensations(sagaId, completedSteps) {
  const {
    flightReservationId,
    hotelReservationId,
    carReservationId,
    paymentId,
  } = completedSteps;

  // Compensate in reverse order
  if (paymentId) {
    await refundPayment(sagaId, paymentId);
  }

  if (carReservationId) {
    await cancelCar(sagaId, carReservationId);
  }

  if (hotelReservationId) {
    await cancelHotel(sagaId, hotelReservationId);
  }

  if (flightReservationId) {
    await cancelFlight(sagaId, flightReservationId);
  }
}

// Main saga execution
async function executeSaga(bookingRequest) {
  const { userId, flightDetails, hotelDetails, carDetails, failAt, delayAt } = bookingRequest;

  // Create saga record
  const saga = await createSaga(userId);
  const sagaId = saga.saga_id;

  const completedSteps = {
    flightReservationId: null,
    hotelReservationId: null,
    carReservationId: null,
    paymentId: null,
  };

  let failedStep = null;
  let errorMessage = null;

  try {
    // Step 1: Reserve Flight
    const flightResult = await reserveFlight(sagaId, flightDetails, failAt);
    if (!flightResult.success) {
      failedStep = STEPS.RESERVE_FLIGHT;
      errorMessage = flightResult.error;
      throw new Error(flightResult.error);
    }
    completedSteps.flightReservationId = flightResult.data.reservationId;
    await updateSaga(sagaId, { flightReservationId: flightResult.data.reservationId });

    // Step 2: Reserve Hotel
    const hotelResult = await reserveHotel(sagaId, hotelDetails, failAt);
    if (!hotelResult.success) {
      failedStep = STEPS.RESERVE_HOTEL;
      errorMessage = hotelResult.error;
      throw new Error(hotelResult.error);
    }
    completedSteps.hotelReservationId = hotelResult.data.reservationId;
    await updateSaga(sagaId, { hotelReservationId: hotelResult.data.reservationId });

    // Step 3: Reserve Car
    const carResult = await reserveCar(sagaId, carDetails, failAt, delayAt);
    if (!carResult.success) {
      failedStep = STEPS.RESERVE_CAR;
      errorMessage = carResult.error;
      throw new Error(carResult.error);
    }
    completedSteps.carReservationId = carResult.data.reservationId;
    await updateSaga(sagaId, { carReservationId: carResult.data.reservationId });

    // Step 4: Process Payment
    const paymentResult = await processPayment(sagaId, { userId, amount: 1000 }, failAt);
    if (!paymentResult.success) {
      failedStep = STEPS.PROCESS_PAYMENT;
      errorMessage = paymentResult.error;
      throw new Error(paymentResult.error);
    }
    completedSteps.paymentId = paymentResult.data.paymentId;
    await updateSaga(sagaId, { paymentId: paymentResult.data.paymentId });

    // Success - update saga to completed
    await updateSaga(sagaId, { status: STATUS.COMPLETED, currentStep: 'DONE' });

    return {
      sagaId,
      status: STATUS.COMPLETED,
      steps: completedSteps,
    };
  } catch (error) {
    // Execute compensations
    await executeCompensations(sagaId, completedSteps);

    // Update saga to failed
    await updateSaga(sagaId, {
      status: STATUS.FAILED,
      errorMessage: `Failed at ${failedStep} step: ${errorMessage}`,
    });

    return {
      sagaId,
      status: STATUS.FAILED,
      error: `Failed at ${failedStep} step`,
      steps: completedSteps,
    };
  }
}

// Get booking status
async function getBookingStatus(sagaId) {
  const saga = await getSaga(sagaId);
  
  if (!saga) {
    return null;
  }

  return {
    sagaId: saga.saga_id,
    status: saga.status,
    createdAt: saga.created_at,
    updatedAt: saga.updated_at,
    steps: {
      flightReservationId: saga.flight_reservation_id,
      hotelReservationId: saga.hotel_reservation_id,
      carReservationId: saga.car_reservation_id,
      paymentId: saga.payment_id,
    },
    errorMessage: saga.error_message,
  };
}

// Get saga execution log
async function getSagaExecutionLog(sagaId) {
  const saga = await getSaga(sagaId);
  
  if (!saga) {
    return null;
  }

  const logs = await getSagaLogs(sagaId);

  return {
    sagaId,
    logs: logs.map((log) => ({
      stepName: log.step_name,
      status: log.status,
      details: log.details,
      timestamp: log.created_at,
    })),
  };
}

module.exports = {
  executeSaga,
  getBookingStatus,
  getSagaExecutionLog,
};
