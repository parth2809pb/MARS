import { supabaseAdmin } from '../lib/supabase.js';

/**
 * Store a memory/fact for the user
 * @param {Object} params
 * @param {string} params.userId - User ID
 * @param {string} params.key - Memory key/identifier
 * @param {any} params.value - Memory value (will be stored as JSONB)
 * @param {Object} params.metadata - Optional metadata
 * @returns {Promise<Object>} Stored memory
 */
export const memory_store = async ({ userId, key, value, metadata = {} }) => {
  try {
    if (!userId || !key) {
      throw new Error('userId and key are required');
    }

    if (value === undefined || value === null) {
      throw new Error('value cannot be null or undefined');
    }

    // Upsert memory (insert or update if exists)
    const { data, error } = await supabaseAdmin
      .from('memories')
      .upsert({
        user_id: userId,
        key,
        value: typeof value === 'object' ? value : { data: value },
        metadata,
        updated_at: new Date().toISOString(),
      }, {
        onConflict: 'user_id,key',
      })
      .select()
      .single();

    if (error) {
      console.error('Error storing memory:', error);
      throw new Error(`Failed to store memory: ${error.message}`);
    }

    return {
      id: data.id,
      key: data.key,
      value: data.value,
      metadata: data.metadata,
      created_at: data.created_at,
      updated_at: data.updated_at,
    };
  } catch (error) {
    console.error('Error in memory_store:', error);
    throw error;
  }
};

/**
 * Recall/retrieve memories for the user
 * @param {Object} params
 * @param {string} params.userId - User ID
 * @param {string} params.key - Specific memory key (optional)
 * @param {number} params.limit - Maximum number of memories to return (default: 50)
 * @returns {Promise<Array>} List of memories
 */
export const memory_recall = async ({ userId, key, limit = 50 }) => {
  try {
    if (!userId) {
      throw new Error('userId is required');
    }

    let query = supabaseAdmin
      .from('memories')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(limit);

    // If specific key requested, filter by it
    if (key) {
      query = query.eq('key', key);
    }

    const { data, error } = await query;

    if (error) {
      console.error('Error recalling memories:', error);
      throw new Error(`Failed to recall memories: ${error.message}`);
    }

    // If specific key requested and found, return single memory
    if (key && data.length > 0) {
      return data[0];
    }

    // Return all memories
    return data.map(memory => ({
      id: memory.id,
      key: memory.key,
      value: memory.value,
      metadata: memory.metadata,
      created_at: memory.created_at,
      updated_at: memory.updated_at,
    }));
  } catch (error) {
    console.error('Error in memory_recall:', error);
    throw error;
  }
};

/**
 * Delete a memory
 * @param {Object} params
 * @param {string} params.userId - User ID
 * @param {string} params.key - Memory key to delete
 * @returns {Promise<boolean>} Success status
 */
export const memory_delete = async ({ userId, key }) => {
  try {
    if (!userId || !key) {
      throw new Error('userId and key are required');
    }

    const { error } = await supabaseAdmin
      .from('memories')
      .delete()
      .eq('user_id', userId)
      .eq('key', key);

    if (error) {
      console.error('Error deleting memory:', error);
      throw new Error(`Failed to delete memory: ${error.message}`);
    }

    return true;
  } catch (error) {
    console.error('Error in memory_delete:', error);
    throw error;
  }
};

/**
 * Search memories by metadata or value
 * @param {Object} params
 * @param {string} params.userId - User ID
 * @param {Object} params.filter - Filter criteria
 * @param {number} params.limit - Maximum number of results (default: 50)
 * @returns {Promise<Array>} Matching memories
 */
export const memory_search = async ({ userId, filter = {}, limit = 50 }) => {
  try {
    if (!userId) {
      throw new Error('userId is required');
    }

    // Start with base query
    let query = supabaseAdmin
      .from('memories')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(limit);

    // Apply filters if provided
    // Note: This is a simple implementation. For complex searches,
    // consider using PostgreSQL full-text search or additional indexes

    const { data, error } = await query;

    if (error) {
      console.error('Error searching memories:', error);
      throw new Error(`Failed to search memories: ${error.message}`);
    }

    // Client-side filtering for complex criteria
    let results = data;

    if (Object.keys(filter).length > 0) {
      results = data.filter(memory => {
        // Check if memory matches filter criteria
        for (const [key, value] of Object.entries(filter)) {
          if (memory.metadata && memory.metadata[key] !== value) {
            return false;
          }
        }
        return true;
      });
    }

    return results.map(memory => ({
      id: memory.id,
      key: memory.key,
      value: memory.value,
      metadata: memory.metadata,
      created_at: memory.created_at,
      updated_at: memory.updated_at,
    }));
  } catch (error) {
    console.error('Error in memory_search:', error);
    throw error;
  }
};
