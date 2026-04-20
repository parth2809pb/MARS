import express from 'express';
import { verifyUser } from '../lib/supabase.js';
import { calendar_list, calendar_create, calendar_update } from '../tools/calendar.js';
import { gmail_read, gmail_send } from '../tools/gmail.js';
import { memory_store, memory_recall } from '../tools/memory.js';

const router = express.Router();

/**
 * Authentication middleware
 */
const authenticate = async (req, res, next) => {
  try {
    const user = await verifyUser(req);
    
    if (!user) {
      return res.status(401).json({ error: 'Invalid token' });
    }

    req.userId = user.id;
    next();
  } catch (error) {
    console.error('Authentication error:', error);
    res.status(401).json({ error: 'Authentication failed' });
  }
};

// Apply authentication to all routes
router.use(authenticate);

/**
 * Calendar endpoints
 */
router.get('/calendar/list', async (req, res) => {
  try {
    const { timeMin, timeMax, maxResults } = req.query;
    
    const events = await calendar_list({
      userId: req.userId,
      timeMin,
      timeMax,
      maxResults: maxResults ? parseInt(maxResults) : undefined,
    });

    res.json(events);
  } catch (error) {
    console.error('Calendar list error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/calendar/create', async (req, res) => {
  try {
    const { summary, description, start, end, location, attendees } = req.body;

    const event = await calendar_create({
      userId: req.userId,
      summary,
      description,
      start,
      end,
      location,
      attendees,
    });

    res.json(event);
  } catch (error) {
    console.error('Calendar create error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/calendar/update', async (req, res) => {
  try {
    const { eventId, updates } = req.body;

    const event = await calendar_update({
      userId: req.userId,
      eventId,
      updates,
    });

    res.json(event);
  } catch (error) {
    console.error('Calendar update error:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Gmail endpoints
 */
router.get('/gmail/read', async (req, res) => {
  try {
    const { query, maxResults } = req.query;

    if (!query) {
      return res.status(400).json({ error: 'query parameter is required' });
    }

    const messages = await gmail_read({
      userId: req.userId,
      query,
      maxResults: maxResults ? parseInt(maxResults) : undefined,
    });

    res.json(messages);
  } catch (error) {
    console.error('Gmail read error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/gmail/send', async (req, res) => {
  try {
    const { to, subject, html, cc, bcc } = req.body;

    if (!to || !subject || !html) {
      return res.status(400).json({ error: 'to, subject, and html are required' });
    }

    const result = await gmail_send({
      userId: req.userId,
      to,
      subject,
      html,
      cc,
      bcc,
    });

    res.json(result);
  } catch (error) {
    console.error('Gmail send error:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Memory endpoints
 */
router.post('/memory/store', async (req, res) => {
  try {
    const { key, value, metadata } = req.body;

    if (!key || value === undefined) {
      return res.status(400).json({ error: 'key and value are required' });
    }

    const memory = await memory_store({
      userId: req.userId,
      key,
      value,
      metadata,
    });

    res.json(memory);
  } catch (error) {
    console.error('Memory store error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/memory/recall', async (req, res) => {
  try {
    const { key, limit } = req.query;

    const result = await memory_recall({
      userId: req.userId,
      key,
      limit: limit ? parseInt(limit) : undefined,
    });

    res.json(result);
  } catch (error) {
    console.error('Memory recall error:', error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
