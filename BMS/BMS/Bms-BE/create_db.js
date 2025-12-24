const { Pool } = require('pg');
const pool = new Pool({
  connectionString: 'postgresql://postgres:8870@localhost:5432/postgres'
});

pool.query('CREATE DATABASE "default";', (err, res) => {
  if (err) {
    console.error('Error creating database:', err);
  } else {
    console.log('Database "default" created successfully');
  }
  pool.end();
});