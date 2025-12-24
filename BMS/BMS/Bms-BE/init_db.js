const { Pool } = require('pg');
const pool = new Pool({ connectionString: 'postgresql://postgres:8870@localhost:5432/default' });

const initDB = async () => {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS shows (
        id UUID PRIMARY KEY,
        movie_name VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS seats (
        id VARCHAR(255) PRIMARY KEY,
        show_id UUID REFERENCES shows(id),
        seat_number VARCHAR(10) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
        held_by VARCHAR(255),
        held_at TIMESTAMP,
        booked_at TIMESTAMP,
        UNIQUE(show_id, seat_number)
      );

      CREATE TABLE IF NOT EXISTS bookings (
        id UUID PRIMARY KEY,
        show_id UUID REFERENCES shows(id),
        seat_number VARCHAR(10) NOT NULL,
        user_name VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(show_id, seat_number)
      );
    `);
    console.log('Database initialized successfully');
  } catch (err) {
    console.error('Database initialization error:', err);
  } finally {
    pool.end();
  }
};

initDB();