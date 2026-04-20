/**
 * Memory Tool - Client-side wrapper for Memory API
 * Calls server endpoints with user authentication
 */

import { supabase } from '@/lib/supabase';

const API_BASE = import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_API_URL || 'http://localhost:3000';

/**
 * Get authenticated user's access token with timeout
 */
async function getAuthToken(): Promise<string> {
  console.log('🔐 getAuthToken: Calling supabase.auth.getSession()...');
  
  try {
    // Add timeout to getSession call
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('getSession timed out after 5 seconds')), 5000);
    });
    
    const sessionPromise = supabase.auth.getSession();
    
    const { data: { session }, error } = await Promise.race([sessionPromise, timeoutPromise]);
    
    console.log('🔐 getSession result:', { hasSession: !!session, hasToken: !!session?.access_token, error });
    
    if (error) {
      console.error('❌ getSession error:', error);
      throw new Error(`Failed to get session: ${error.message}`);
    }
    
    if (!session?.access_token) {
      console.error('❌ No session or access token');
      throw new Error('Not authenticated - please sign in');
    }
    
    console.log('✅ Access token obtained');
    return session.access_token;
  } catch (error) {
    console.error('❌ getAuthToken error:', error);
    throw error;
  }
}

/**
 * Store a memory/fact
 */
export async function storeMemory(params: {
  key: string;
  value: any;
  metadata?: any;
}, authToken: string): Promise<any> {
  console.log('🧠 storeMemory: Using provided auth token');

  const response = await fetch(`${API_BASE}/api/tools/memory/store`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Failed to store memory');
  }

  return response.json();
}

/**
 * Recall memories
 */
export async function recallMemory(params: {
  key?: string;
  limit?: number;
}, authToken: string): Promise<any> {

  const queryParams = new URLSearchParams();
  if (params.key) queryParams.append('key', params.key);
  if (params.limit) queryParams.append('limit', params.limit.toString());

  const response = await fetch(`${API_BASE}/api/tools/memory/recall?${queryParams}`, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Failed to recall memory');
  }

  return response.json();
}
