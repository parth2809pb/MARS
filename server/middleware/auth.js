import { verifyUser } from '../lib/supabase.js';

/**
 * Authentication middleware
 * Verifies Supabase JWT token and attaches user to request
 */
const authMiddleware = async (req, res, next) => {
  try {
    const user = await verifyUser(req);
    
    // Attach user info to request
    req.userId = user.id;
    req.user = user;
    
    next();
  } catch (error) {
    console.error('Authentication error:', error.message);
    return res.status(401).json({ 
      error: 'Unauthorized',
      message: error.message 
    });
  }
};

export default authMiddleware;
