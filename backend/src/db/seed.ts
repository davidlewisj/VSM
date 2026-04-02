import pool from './connection.js';
import bcrypt from 'bcrypt';

const seedDatabase = async () => {
  const client = await pool.connect();
  try {
    console.log('Seeding database with sample data...');

    // Ensure demo user exists and always return its id.
    const hashedPassword = await bcrypt.hash('password123', 10);
    const userResult = await client.query(
      `INSERT INTO users (email, name, password_hash, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE SET
         name = EXCLUDED.name,
         role = EXCLUDED.role
       RETURNING id, email`,
      ['demo@example.com', 'Demo User', hashedPassword, 'editor']
    );

    const userId = userResult.rows[0].id;
    console.log(`Prepared demo user: ${userResult.rows[0].email}`);

    const sampleName = 'Sample Order Process - VSM Showcase';
    const sampleDescription =
      'Methodology-aligned order fulfillment value stream with complete current-state data, future-state flow strategy, and kaizen bursts.';
    const futureName = 'Future State - Order Process Target';
    const futureDescription =
      'Target-state companion map that demonstrates pull flow, reduced queue time, and stabilized information cadence.';

    const mapJson = {
      steps: [
        {
          id: 'ord-step-1',
          name: 'Order Entry',
          type: 'process',
          x: 110,
          y: 214,
          owner: 'Customer Service',
          cycleTime: 4,
          waitTime: 3,
          changeover: 0,
          uptime: 99,
          operators: 2,
          firstPassYield: 98,
          batchSize: 20,
          functions: [
            {
              id: 'ord-fn-1',
              name: 'Capture Order',
              teams: ['Customer Service'],
              programs: ['CRM']
            }
          ]
        },
        {
          id: 'ord-step-2',
          name: 'Credit Check',
          type: 'process',
          x: 315,
          y: 214,
          owner: 'Finance',
          cycleTime: 6,
          waitTime: 120,
          changeover: 0,
          uptime: 97,
          operators: 1,
          firstPassYield: 93,
          batchSize: 15,
          functions: [
            {
              id: 'ord-fn-2',
              name: 'Risk Approval',
              teams: ['Finance'],
              programs: ['ERP', 'Credit Portal']
            }
          ]
        },
        {
          id: 'ord-step-3',
          name: 'Pick & Pack',
          type: 'process',
          x: 520,
          y: 214,
          owner: 'Warehouse',
          cycleTime: 9,
          waitTime: 45,
          changeover: 2,
          uptime: 95,
          operators: 4,
          firstPassYield: 92,
          batchSize: 30,
          functions: [
            {
              id: 'ord-fn-3',
              name: 'Fulfill Order',
              teams: ['Warehouse', 'Inventory Control'],
              programs: ['WMS', 'Handheld Scanner']
            }
          ]
        },
        {
          id: 'ord-step-4',
          name: 'Ship Confirm',
          type: 'process',
          x: 725,
          y: 214,
          owner: 'Logistics',
          cycleTime: 5,
          waitTime: 18,
          changeover: 1,
          uptime: 96,
          operators: 2,
          firstPassYield: 97,
          batchSize: 30,
          functions: [
            {
              id: 'ord-fn-4',
              name: 'Dispatch Shipment',
              teams: ['Logistics'],
              programs: ['TMS', 'Carrier API']
            }
          ]
        },
        {
          id: 'ord-step-5',
          name: 'Invoice & Close',
          type: 'process',
          x: 930,
          y: 214,
          owner: 'Accounts Receivable',
          cycleTime: 4,
          waitTime: 10,
          changeover: 0,
          uptime: 98,
          operators: 1,
          firstPassYield: 99,
          batchSize: 25,
          functions: [
            {
              id: 'ord-fn-5',
              name: 'Bill Customer',
              teams: ['Accounts Receivable'],
              programs: ['ERP', 'Billing Engine']
            }
          ]
        }
      ],
      connections: [
        {
          id: 'ord-conn-m1',
          fromStepId: 'ord-step-1',
          toStepId: 'ord-step-2',
          type: 'material',
          fromSide: 'right',
          toSide: 'left',
          inventoryUnits: 80,
          queueDays: 1.2,
          futureFlowType: 'fifo'
        },
        {
          id: 'ord-conn-m2',
          fromStepId: 'ord-step-2',
          toStepId: 'ord-step-3',
          type: 'material',
          fromSide: 'right',
          toSide: 'left',
          inventoryUnits: 160,
          queueDays: 2.4,
          futureFlowType: 'supermarket'
        },
        {
          id: 'ord-conn-m3',
          fromStepId: 'ord-step-3',
          toStepId: 'ord-step-4',
          type: 'material',
          fromSide: 'right',
          toSide: 'left',
          inventoryUnits: 60,
          queueDays: 0.8,
          futureFlowType: 'kanban'
        },
        {
          id: 'ord-conn-m4',
          fromStepId: 'ord-step-4',
          toStepId: 'ord-step-5',
          type: 'material',
          fromSide: 'right',
          toSide: 'left',
          inventoryUnits: 20,
          queueDays: 0.3,
          futureFlowType: 'fifo'
        },
        {
          id: 'ord-conn-i1',
          fromStepId: 'ord-step-5',
          toStepId: 'ord-step-1',
          type: 'info',
          fromSide: 'top',
          toSide: 'top',
          inventoryUnits: 0,
          queueDays: 0,
          scheduleCadence: 'Daily demand signal 08:00'
        },
        {
          id: 'ord-conn-i2',
          fromStepId: 'ord-step-2',
          toStepId: 'ord-step-3',
          type: 'info',
          fromSide: 'bottom',
          toSide: 'bottom',
          inventoryUnits: 0,
          queueDays: 0,
          scheduleCadence: 'Release window every 2 hours'
        }
      ],
      layout: {
        vsmMeta: {
          productFamily: 'Standard B2B Spare Parts',
          supplierName: 'Regional Suppliers',
          customerName: 'Distribution Customers',
          demandPerDay: 120,
          availableMinutesPerDay: 840,
          taktTimeMinutes: 7,
          buildPhase: 'current',
          currentStateLocked: false,
          pacemakerStepId: 'ord-step-3'
        },
        kaizenBursts: [
          {
            id: 'ord-kb-1',
            targetType: 'step',
            targetId: 'ord-step-2',
            note: 'Automate credit checks to remove approval queue bottleneck.'
          },
          {
            id: 'ord-kb-2',
            targetType: 'connection',
            targetId: 'ord-conn-m2',
            note: 'Convert large batch release to supermarket pull replenishment.'
          },
          {
            id: 'ord-kb-3',
            targetType: 'map',
            note: 'Level-load daily order mix and improve supplier signal stability.'
          }
        ]
      }
    };

    const futureMapJson = JSON.parse(JSON.stringify(mapJson));
    futureMapJson.layout.vsmMeta.buildPhase = 'future';
    futureMapJson.layout.vsmMeta.currentStateLocked = true;

    futureMapJson.steps = futureMapJson.steps.map((step: any) => {
      if (step.id === 'ord-step-2') {
        return {
          ...step,
          name: 'Auto Credit Check',
          cycleTime: 3,
          waitTime: 24,
          uptime: 99,
          firstPassYield: 97,
          batchSize: 20
        };
      }

      if (step.id === 'ord-step-3') {
        return {
          ...step,
          cycleTime: 7,
          waitTime: 18,
          uptime: 97,
          firstPassYield: 96,
          batchSize: 20
        };
      }

      if (step.id === 'ord-step-4') {
        return {
          ...step,
          cycleTime: 4,
          waitTime: 6,
          uptime: 98,
          firstPassYield: 98
        };
      }

      return step;
    });

    futureMapJson.connections = futureMapJson.connections.map((connection: any) => {
      if (connection.id === 'ord-conn-m1') {
        return { ...connection, inventoryUnits: 35, queueDays: 0.4, futureFlowType: 'fifo' };
      }
      if (connection.id === 'ord-conn-m2') {
        return { ...connection, inventoryUnits: 45, queueDays: 0.6, futureFlowType: 'supermarket' };
      }
      if (connection.id === 'ord-conn-m3') {
        return { ...connection, inventoryUnits: 20, queueDays: 0.2, futureFlowType: 'kanban' };
      }
      if (connection.id === 'ord-conn-m4') {
        return { ...connection, inventoryUnits: 8, queueDays: 0.1, futureFlowType: 'fifo' };
      }
      if (connection.id === 'ord-conn-i1') {
        return { ...connection, scheduleCadence: 'Hourly leveled demand signal' };
      }
      if (connection.id === 'ord-conn-i2') {
        return { ...connection, scheduleCadence: 'Pull release every 30 minutes' };
      }
      return connection;
    });

    futureMapJson.layout.kaizenBursts = [
      {
        id: 'ord-kb-f1',
        targetType: 'map',
        note: 'Target state achieved: approval automation and pull replenishment in place.'
      }
    ];

    const upsertStreamByName = async (
      primaryName: string,
      legacyName: string | null,
      description: string,
      mapData: any
    ) => {
      const names = legacyName ? [primaryName, legacyName] : [primaryName];
      const existing = await client.query(
        `SELECT id
         FROM value_streams
         WHERE owner_user_id = $1
           AND name = ANY($2)
         ORDER BY id ASC
         LIMIT 1`,
        [userId, names]
      );

      if (existing.rows.length > 0) {
        await client.query(
          `UPDATE value_streams
           SET name = $1,
               description = $2,
               department = $3,
               is_current_state = $4,
               map_json = $5,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $6`,
          [primaryName, description, 'Operations', true, JSON.stringify(mapData), existing.rows[0].id]
        );
        console.log(`Updated value stream: ${primaryName}`);
      } else {
        await client.query(
          `INSERT INTO value_streams (name, description, owner_user_id, department, is_current_state, map_json)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [primaryName, description, userId, 'Operations', true, JSON.stringify(mapData)]
        );
        console.log(`Created value stream: ${primaryName}`);
      }
    };

    await upsertStreamByName(sampleName, 'Sample Order Process', sampleDescription, mapJson);
    await upsertStreamByName(futureName, null, futureDescription, futureMapJson);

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
