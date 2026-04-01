import pool from './connection.js';
import bcrypt from 'bcrypt';

const seedDatabase = async () => {
  const client = await pool.connect();
  try {
    console.log('Seeding database with sample data...');
    
    // Create a sample user
    const hashedPassword = await bcrypt.hash('password123', 10);
    const userResult = await client.query(
      `INSERT INTO users (email, name, password_hash, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO NOTHING
       RETURNING id, email`,
      ['demo@example.com', 'Demo User', hashedPassword, 'editor']
    );

    if (userResult.rows.length > 0) {
      const userId = userResult.rows[0].id;
      console.log(`Created demo user: ${userResult.rows[0].email}`);

      // Create a sample value stream
      const mapJson = {
        steps: [
          { id: 'step1', name: 'Order Received', type: 'process', x: 50, y: 100 },
          { id: 'step2', name: 'Wait for Approval', type: 'delay', x: 200, y: 100 },
          { id: 'step3', name: 'Process Order', type: 'process', x: 350, y: 100 }
        ],
        connections: [
          { id: 'conn1', fromStepId: 'step1', toStepId: 'step2', type: 'material' },
          { id: 'conn2', fromStepId: 'step2', toStepId: 'step3', type: 'material' }
        ],
        layout: {}
      };

      await client.query(
        `INSERT INTO value_streams (name, description, owner_user_id, department, is_current_state, map_json)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        ['Sample Order Process', 'Sample value stream for demonstration', userId, 'Operations', true, JSON.stringify(mapJson)]
      );

      console.log('Created sample value stream');
    }

    console.log('Seeding complete!');
  } catch (err) {
    console.error('Error seeding database:', err);
    throw err;
  } finally {
    client.release();
  }
};

seedDatabase()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('Seeding failed:', err);
    process.exit(1);
  });
