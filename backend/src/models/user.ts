import pool from '../db/connection.js';
import bcrypt from 'bcrypt';

export interface User {
  id: number;
  email: string;
  name: string;
  role: string;
  created_at: Date;
}

export const getUserByEmail = async (email: string): Promise<User | null> => {
  const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
  return result.rows[0] || null;
};

export const getUserById = async (id: number): Promise<User | null> => {
  const result = await pool.query('SELECT id, email, name, role, created_at FROM users WHERE id = $1', [id]);
  return result.rows[0] || null;
};

export const createUser = async (email: string, name: string, password: string, role: string = 'viewer'): Promise<User> => {
  const hashedPassword = await bcrypt.hash(password, 10);
  const result = await pool.query(
    'INSERT INTO users (email, name, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id, email, name, role, created_at',
    [email, name, hashedPassword, role]
  );
  return result.rows[0];
};

export const verifyPassword = async (password: string, hash: string): Promise<boolean> => {
  return bcrypt.compare(password, hash);
};

export const getUserPasswordHash = async (email: string): Promise<string | null> => {
  const result = await pool.query('SELECT password_hash FROM users WHERE email = $1', [email]);
  return result.rows[0]?.password_hash || null;
};
