import pool from './connection.js';

const setupDatabase = async () => {
  const client = await pool.connect();
  try {
    console.log('Creating database tables...');
    
    // Users table
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        email VARCHAR(255) UNIQUE NOT NULL,
        name VARCHAR(255) NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        role VARCHAR(50) DEFAULT 'viewer',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      
      CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    `);

    // Value streams table
    await client.query(`
      CREATE TABLE IF NOT EXISTS value_streams (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        description TEXT,
        owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        department VARCHAR(255),
        is_current_state BOOLEAN DEFAULT true,
        map_json JSONB DEFAULT '{"steps": [], "connections": [], "layout": {}}',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      
      CREATE INDEX IF NOT EXISTS idx_value_streams_owner ON value_streams(owner_user_id);
      CREATE INDEX IF NOT EXISTS idx_value_streams_department ON value_streams(department);
      CREATE INDEX IF NOT EXISTS idx_value_streams_is_current_state ON value_streams(is_current_state);
    `);

    console.log('Database tables created successfully!');
  } catch (err) {
    console.error('Error setting up database:', err);
    throw err;
  } finally {
    client.release();
  }
};

setupDatabase()
  .then(() => {
    console.log('Setup complete');
    process.exit(0);
  })
  .catch((err) => {
    console.error('Setup failed:', err);
    process.exit(1);
  });
