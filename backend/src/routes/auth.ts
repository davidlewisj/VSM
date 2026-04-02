import express, { Response } from 'express';
import jwt from 'jsonwebtoken';
import { body, validationResult } from 'express-validator';
import { createUser, getUserByEmail, verifyPassword, getUserPasswordHash } from '../models/user.js';
import { AuthRequest } from '../middleware/auth.js';

const router = express.Router();
const jwtSecret = process.env.JWT_SECRET || 'secret';
const jwtExpiresIn = (process.env.JWT_EXPIRES_IN || '7d') as jwt.SignOptions['expiresIn'];

// Register
router.post(
  '/register',
  [
    body('email').isEmail(),
    body('name').notEmpty(),
    body('password').isLength({ min: 6 })
  ],
  async (req: AuthRequest, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const { email, name, password } = req.body;
      const existingUser = await getUserByEmail(email);

      if (existingUser) {
        return res.status(400).json({ error: 'User already exists' });
      }

      const user = await createUser(email, name, password, 'editor');
      const token = jwt.sign(
        { id: user.id, email: user.email, role: user.role },
        jwtSecret,
        { expiresIn: jwtExpiresIn }
      );

      res.status(201).json({ user, token });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Registration failed' });
    }
  }
);

// Login
router.post(
  '/login',
  [
    body('email').isEmail(),
    body('password').notEmpty()
  ],
  async (req: AuthRequest, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const { email, password } = req.body;
      const user = await getUserByEmail(email);

      if (!user) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      const passwordHash = await getUserPasswordHash(email);
      if (!passwordHash) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      const isPasswordValid = await verifyPassword(password, passwordHash);
      if (!isPasswordValid) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      const token = jwt.sign(
        { id: user.id, email: user.email, role: user.role },
        jwtSecret,
        { expiresIn: jwtExpiresIn }
      );

      res.json({ user, token });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Login failed' });
    }
  }
);

export default router;
