/**
 * Gmail Tool - Client-side wrapper for Gmail API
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
 * Read/search Gmail messages
 */
export async function readGmail(params: {
  query: string;
  maxResults?: number;
}, authToken: string): Promise<any[]> {
  console.log('📧 readGmail: Using provided auth token');

  const queryParams = new URLSearchParams();
  queryParams.append('query', params.query);
  if (params.maxResults) queryParams.append('maxResults', params.maxResults.toString());

  console.log('📧 Calling Gmail API:', `${API_BASE}/api/tools/gmail/read?${queryParams}`);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000); // 10 second timeout

  try {
    const response = await fetch(`${API_BASE}/api/tools/gmail/read?${queryParams}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${authToken}`,
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
    });

    clearTimeout(timeout);
    console.log('📧 Gmail API response status:', response.status);

    if (!response.ok) {
      const error = await response.json();
      console.error('❌ Gmail API error:', error);
      throw new Error(error.error || 'Failed to read Gmail');
    }

    const result = await response.json();
    console.log('✅ Gmail API response:', result);
    return result;
  } catch (error) {
    clearTimeout(timeout);
    if (error instanceof Error && error.name === 'AbortError') {
      console.error('❌ Gmail request timed out');
      throw new Error('Gmail request timed out - is the server running?');
    }
    console.error('❌ Gmail fetch error:', error);
    throw error;
  }
}

/**
 * Send an email via Gmail
 */
export async function sendGmail(params: {
  to: string;
  subject: string;
  html: string;
  cc?: string;
  bcc?: string;
}, authToken: string): Promise<any> {
  console.log('📧 sendGmail: Using provided auth token');

  const response = await fetch(`${API_BASE}/api/tools/gmail/send`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Failed to send email');
  }

  return response.json();
}
