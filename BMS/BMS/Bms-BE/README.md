# BMS Backend

Backend for Seat Booking Management System using Node.js, PostgreSQL, and Redis.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Set up PostgreSQL database and update `.env` with your DATABASE_URL.

3. Set up Redis and update `.env` with REDIS_URL if needed.

4. Run the server:
   ```bash
   npm run dev
   ```

## API Endpoints

- `POST /api/seed` - Create a new show with 30 seats
- `GET /api/show/:showId` - Get all seats for a show
- `POST /api/checkout` - Lock a seat for 30 seconds
- `POST /api/confirm` - Confirm payment and book the seat

## Database Tables

### shows
```sql
CREATE TABLE shows (
  id UUID PRIMARY KEY,
  movie_name VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### seats
```sql
CREATE TABLE seats (
  id VARCHAR(255) PRIMARY KEY,
  show_id UUID REFERENCES shows(id),
  seat_number VARCHAR(10) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
  held_by VARCHAR(255),
  held_at TIMESTAMP,
  booked_at TIMESTAMP,
  UNIQUE(show_id, seat_number)
);
```

### bookings
```sql
CREATE TABLE bookings (
  id UUID PRIMARY KEY,
  show_id UUID REFERENCES shows(id),
  seat_number VARCHAR(10) NOT NULL,
  user_name VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(show_id, seat_number)
);
```