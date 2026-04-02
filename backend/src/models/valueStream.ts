import pool from '../db/connection.js';

export interface ValueStream {
  id: number;
  name: string;
  description: string | null;
  owner_user_id: number;
  department: string | null;
  is_current_state: boolean;
  map_json: {
    steps: any[];
    connections: any[];
    layout: any;
  };
  created_at: Date;
  updated_at: Date;
}

export const getValueStreamsByUser = async (userId: number): Promise<ValueStream[]> => {
  const result = await pool.query(
    'SELECT * FROM value_streams WHERE owner_user_id = $1 ORDER BY updated_at DESC',
    [userId]
  );
  return result.rows;
};

export const getValueStreamById = async (id: number, userId: number): Promise<ValueStream | null> => {
  const result = await pool.query(
    'SELECT * FROM value_streams WHERE id = $1 AND owner_user_id = $2',
    [id, userId]
  );
  return result.rows[0] || null;
};

export const createValueStream = async (
  name: string,
  description: string | null,
  ownerUserId: number,
  department: string | null
): Promise<ValueStream> => {
  const result = await pool.query(
    `INSERT INTO value_streams (name, description, owner_user_id, department, is_current_state, map_json)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [name, description, ownerUserId, department, true, JSON.stringify({ steps: [], connections: [], layout: {} })]
  );
  return result.rows[0];
};

export const updateValueStream = async (
  id: number,
  userId: number,
  updates: {
    name?: string;
    description?: string;
    department?: string;
    is_current_state?: boolean;
    map_json?: any;
  }
): Promise<ValueStream | null> => {
  const fields: string[] = [];
  const values: any[] = [];
  let paramIndex = 1;

  if (updates.name !== undefined) {
    fields.push(`name = $${paramIndex++}`);
    values.push(updates.name);
  }
  if (updates.description !== undefined) {
    fields.push(`description = $${paramIndex++}`);
    values.push(updates.description);
  }
  if (updates.department !== undefined) {
    fields.push(`department = $${paramIndex++}`);
    values.push(updates.department);
  }
  if (updates.is_current_state !== undefined) {
    fields.push(`is_current_state = $${paramIndex++}`);
    values.push(updates.is_current_state);
  }
  if (updates.map_json !== undefined) {
    fields.push(`map_json = $${paramIndex++}`);
    values.push(JSON.stringify(updates.map_json));
  }

  if (fields.length === 0) {
    return getValueStreamById(id, userId);
  }

  fields.push(`updated_at = CURRENT_TIMESTAMP`);
  values.push(id, userId);

  const query = `
    UPDATE value_streams
    SET ${fields.join(', ')}
    WHERE id = $${paramIndex++} AND owner_user_id = $${paramIndex}
    RETURNING *
  `;

  const result = await pool.query(query, values);
  return result.rows[0] || null;
};

export const deleteValueStream = async (id: number, userId: number): Promise<boolean> => {
  const result = await pool.query(
    'DELETE FROM value_streams WHERE id = $1 AND owner_user_id = $2',
    [id, userId]
  );
  return (result.rowCount ?? 0) > 0;
};

export const duplicateValueStream = async (
  sourceId: number,
  userId: number,
  newName: string,
  isCurrentState: boolean = false
): Promise<ValueStream | null> => {
  const source = await getValueStreamById(sourceId, userId);
  if (!source) return null;

  const result = await pool.query(
    `INSERT INTO value_streams (name, description, owner_user_id, department, is_current_state, map_json)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [newName, source.description, userId, source.department, isCurrentState, JSON.stringify(source.map_json)]
  );
  return result.rows[0];
};
