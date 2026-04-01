import express, { Response } from 'express';
import { body, validationResult } from 'express-validator';
import { authenticateToken, authorize, AuthRequest } from '../middleware/auth.js';
import {
  getValueStreamsByUser,
  getValueStreamById,
  createValueStream,
  updateValueStream,
  deleteValueStream,
  duplicateValueStream
} from '../models/valueStream.js';

const router = express.Router();

// Get all value streams for current user
router.get('/', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const streams = await getValueStreamsByUser(req.user!.id);
    res.json(streams);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch value streams' });
  }
});

// Get single value stream
router.get('/:id', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const stream = await getValueStreamById(parseInt(req.params.id), req.user!.id);
    if (!stream) {
      return res.status(404).json({ error: 'Value stream not found' });
    }
    res.json(stream);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch value stream' });
  }
});

// Create value stream
router.post(
  '/',
  authenticateToken,
  [
    body('name').notEmpty().trim(),
    body('description').optional().trim(),
    body('department').optional().trim()
  ],
  async (req: AuthRequest, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const { name, description, department } = req.body;
      const stream = await createValueStream(name, description || null, req.user!.id, department || null);
      res.status(201).json(stream);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to create value stream' });
    }
  }
);

// Update value stream
router.put(
  '/:id',
  authenticateToken,
  [
    body('name').optional().notEmpty().trim(),
    body('description').optional().trim(),
    body('department').optional().trim(),
    body('is_current_state').optional().isBoolean(),
    body('map_json').optional().isObject()
  ],
  async (req: AuthRequest, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const stream = await updateValueStream(parseInt(req.params.id), req.user!.id, req.body);
      if (!stream) {
        return res.status(404).json({ error: 'Value stream not found' });
      }
      res.json(stream);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to update value stream' });
    }
  }
);

// Delete value stream
router.delete('/:id', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const success = await deleteValueStream(parseInt(req.params.id), req.user!.id);
    if (!success) {
      return res.status(404).json({ error: 'Value stream not found' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete value stream' });
  }
});

// Duplicate value stream
router.post(
  '/:id/duplicate',
  authenticateToken,
  [
    body('newName').notEmpty().trim(),
    body('isCurrentState').optional().isBoolean()
  ],
  async (req: AuthRequest, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const { newName, isCurrentState } = req.body;
      const stream = await duplicateValueStream(
        parseInt(req.params.id),
        req.user!.id,
        newName,
        isCurrentState || false
      );
      if (!stream) {
        return res.status(404).json({ error: 'Value stream not found' });
      }
      res.status(201).json(stream);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to duplicate value stream' });
    }
  }
);

export default router;
