import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  throw new Error('Missing Supabase environment variables. Please check your .env file.');
}

/**
 * Supabase admin client with service role key
 * Has elevated privileges to bypass RLS policies
 */
export const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});

/**
 * Verify JWT token from client and return user
 * @param {Request} req - Express request object
 * @returns {Promise<User>} Authenticated user
 */
export const verifyUser = async (req) => {
  const authHeader = req.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('No authorization token provided');
  }
  
  const token = authHeader.replace('Bearer ', '');
  
  const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);
  
  if (error || !user) {
    throw new Error('Invalid or expired token');
  }
  
  return user;
};

/**
 * Get user profile from database
 * @param {string} userId - User ID
 * @returns {Promise<Object>} User profile
 */
export const getUserProfile = async (userId) => {
  const { data, error } = await supabaseAdmin
    .from('user_profiles')
    .select('*')
    .eq('id', userId)
    .single();
  
  if (error) {
    throw new Error(`Failed to get user profile: ${error.message}`);
  }
  
  return data;
};

/**
 * Get user settings from database
 * @param {string} userId - User ID
 * @returns {Promise<Object>} User settings
 */
export const getUserSettings = async (userId) => {
  const { data, error } = await supabaseAdmin
    .from('settings')
    .select('*')
    .eq('user_id', userId)
    .single();
  
  if (error && error.code !== 'PGRST116') { // PGRST116 = no rows returned
    throw new Error(`Failed to get user settings: ${error.message}`);
  }
  
  return data;
};

/**
 * Get user integration by provider
 * @param {string} userId - User ID
 * @param {string} provider - Integration provider (calendar or gmail)
 * @returns {Promise<Object>} Integration data
 */
export const getIntegration = async (userId, provider) => {
  const { data, error } = await supabaseAdmin
    .from('integrations')
    .select('*')
    .eq('user_id', userId)
    .eq('provider', provider)
    .single();
  
  if (error && error.code !== 'PGRST116') {
    throw new Error(`Failed to get integration: ${error.message}`);
  }
  
  return data;
};

/**
 * Update integration data
 * @param {string} userId - User ID
 * @param {string} provider - Integration provider
 * @param {Object} updates - Fields to update
 * @returns {Promise<Object>} Updated integration
 */
export const updateIntegration = async (userId, provider, updates) => {
  const { data, error } = await supabaseAdmin
    .from('integrations')
    .update({
      ...updates,
      updated_at: new Date().toISOString()
    })
    .eq('user_id', userId)
    .eq('provider', provider)
    .select()
    .single();
  
  if (error) {
    throw new Error(`Failed to update integration: ${error.message}`);
  }
  
  return data;
};
