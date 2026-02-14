# Travel Booking Saga Pattern - Microservices Project

## Overview

This project implements an **orchestration-based Saga pattern** for a travel booking system using microservices architecture. The Saga pattern ensures data consistency across multiple services without using distributed transactions.

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         Client                                   │
└─────────────────────────────┬───────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                      Orchestrator                                │
│                    (Saga Coordinator)                            │
│                                                                  │
│  POST /bookings    GET /bookings/:id    GET /sagas/:id/log      │
└─────┬─────────┬─────────┬─────────┬─────────────────────────────┘
      │         │         │         │
      ▼         ▼         ▼         ▼
┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐
│ Flight  │ │  Hotel  │ │   Car   │ │ Payment │
│ Service │ │ Service │ │ Service │ │ Service │
└─────────┘ └─────────┘ └─────────┘ └─────────┘
      │         │         │         │
      └─────────┴─────────┴─────────┘
                    │
                    ▼
            ┌─────────────┐
            │  PostgreSQL │
            │   Database  │
            └─────────────┘
```

## How the Saga Works

### Success Flow
1. Client sends `POST /bookings` to Orchestrator
2. Orchestrator creates saga record with `STARTED` status
3. Orchestrator executes steps in order:
   - **Step 1**: Reserve Flight → Flight Service
   - **Step 2**: Reserve Hotel → Hotel Service
   - **Step 3**: Reserve Car → Car Service
   - **Step 4**: Process Payment → Payment Service
4. Each step is logged in `saga_logs` table
5. On success, saga status is updated to `COMPLETED`

### Failure Flow (Compensation)
1. If any step fails, compensation begins
2. Compensating transactions execute in **reverse order**:
   - Cancel Car Reservation
   - Cancel Hotel Reservation
   - Cancel Flight Reservation
   - Refund Payment (if processed)
3. Saga status is updated to `FAILED`

## Services

| Service | Port | Description |
|---------|------|-------------|
| Orchestrator | 3000 | Coordinates saga workflow |
| Flight Service | 3001 | Manages flight reservations |
| Hotel Service | 3002 | Manages hotel reservations |
| Car Service | 3003 | Manages car rentals |
| Payment Service | 3004 | Processes payments/refunds |
| PostgreSQL | 5432 | Stores saga state and logs |

## Prerequisites

- Docker
- Docker Compose
- curl (for testing)

## How to Run

### 1. Start All Services

```bash
docker-compose up --build -d
```

### 2. Check Service Health

```bash
docker-compose ps
```

All services should show `healthy` status within 3 minutes.

### 3. View Logs

```bash
# All services
docker-compose logs -f

# Specific service
docker-compose logs -f orchestrator
```

### 4. Stop Services

```bash
docker-compose down
```

## API Examples

### Successful Booking

```bash
curl -X POST http://localhost:3000/bookings \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "user-123",
    "flightDetails": {"from": "NYC", "to": "LAX", "date": "2024-06-15"},
    "hotelDetails": {"name": "Grand Hotel", "checkIn": "2024-06-15", "checkOut": "2024-06-18"},
    "carDetails": {"type": "sedan", "pickupDate": "2024-06-15"}
  }'
```

**Expected Response (201 Created):**
```json
{
  "sagaId": "550e8400-e29b-41d4-a716-446655440000",
  "status": "COMPLETED",
  "steps": {
    "flightReservationId": "...",
    "hotelReservationId": "...",
    "carReservationId": "...",
    "paymentId": "..."
  }
}
```

### Failure Booking (Hotel Fails)

```bash
curl -X POST http://localhost:3000/bookings \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "user-456",
    "failAt": "hotel",
    "flightDetails": {"from": "NYC", "to": "LAX"},
    "hotelDetails": {"name": "Test Hotel"},
    "carDetails": {"type": "SUV"}
  }'
```

**Expected Response (500 Internal Server Error):**
```json
{
  "sagaId": "...",
  "status": "FAILED",
  "error": "Failed at RESERVE_HOTEL step"
}
```

### Timeout Booking (Car Service Delays)

```bash
curl -X POST http://localhost:3000/bookings \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "user-789",
    "delayAt": "car",
    "flightDetails": {"from": "NYC", "to": "LAX"},
    "hotelDetails": {"name": "Test Hotel"},
    "carDetails": {"type": "SUV"}
  }'
```

**Expected Response (after ~30s timeout):**
```json
{
  "sagaId": "...",
  "status": "FAILED",
  "error": "Failed at RESERVE_CAR step"
}
```

### Get Booking Status

```bash
curl http://localhost:3000/bookings/{sagaId}
```

**Expected Response:**
```json
{
  "sagaId": "...",
  "status": "COMPLETED",
  "createdAt": "2024-06-15T10:30:00.000Z",
  "steps": {
    "flightReservationId": "...",
    "hotelReservationId": "...",
    "carReservationId": "...",
    "paymentId": "..."
  }
}
```

### Get Saga Execution Log

```bash
curl http://localhost:3000/sagas/{sagaId}/log
```

**Expected Response:**
```json
{
  "sagaId": "...",
  "logs": [
    {"stepName": "RESERVE_FLIGHT", "status": "STARTED", "timestamp": "..."},
    {"stepName": "RESERVE_FLIGHT", "status": "COMPLETED", "timestamp": "..."},
    {"stepName": "RESERVE_HOTEL", "status": "STARTED", "timestamp": "..."},
    {"stepName": "RESERVE_HOTEL", "status": "COMPLETED", "timestamp": "..."},
    {"stepName": "RESERVE_CAR", "status": "STARTED", "timestamp": "..."},
    {"stepName": "RESERVE_CAR", "status": "COMPLETED", "timestamp": "..."},
    {"stepName": "PROCESS_PAYMENT", "status": "STARTED", "timestamp": "..."},
    {"stepName": "PROCESS_PAYMENT", "status": "COMPLETED", "timestamp": "..."}
  ]
}
```

## Verify Database Tables

### Connect to PostgreSQL

```bash
docker exec -it <container_name> psql -U user -d sagas
```

### Check Tables

```sql
-- List all tables
\dt

-- View sagas table
SELECT * FROM sagas;

-- View saga logs
SELECT * FROM saga_logs ORDER BY created_at;

-- View logs for specific saga
SELECT * FROM saga_logs WHERE saga_id = '<saga-id>' ORDER BY created_at;
```

## Database Schema

### sagas Table
| Column | Type | Description |
|--------|------|-------------|
| saga_id | UUID | Primary key |
| status | VARCHAR | STARTED, IN_PROGRESS, COMPLETED, FAILED |
| current_step | VARCHAR | Last completed step |
| user_id | VARCHAR | User identifier |
| flight_reservation_id | VARCHAR | Flight reservation ID |
| hotel_reservation_id | VARCHAR | Hotel reservation ID |
| car_reservation_id | VARCHAR | Car reservation ID |
| payment_id | VARCHAR | Payment ID |
| error_message | TEXT | Error details if failed |
| created_at | TIMESTAMP | Creation timestamp |
| updated_at | TIMESTAMP | Last update timestamp |

### saga_logs Table
| Column | Type | Description |
|--------|------|-------------|
| log_id | SERIAL | Primary key |
| saga_id | UUID | Foreign key to sagas |
| step_name | VARCHAR | Step identifier |
| status | VARCHAR | STARTED, COMPLETED, FAILED, COMPENSATION_STARTED, COMPENSATION_COMPLETED |
| details | TEXT | Additional details |
| created_at | TIMESTAMP | Log timestamp |

## Environment Variables

See `.env.example` for all required environment variables.

## Troubleshooting

### Services Not Starting
```bash
# Check logs for errors
docker-compose logs

# Rebuild all containers
docker-compose down
docker-compose up --build -d
```

### Database Connection Issues
```bash
# Check if DB is ready
docker exec -it <db_container> pg_isready -U user -d sagas
```

### Health Check Failures
```bash
# Check individual service health
curl http://localhost:3000/health  # Orchestrator
curl http://localhost:3001/health  # Flight
curl http://localhost:3002/health  # Hotel
curl http://localhost:3003/health  # Car
curl http://localhost:3004/health  # Payment
```

## License

MIT
