/**
 * Calendar Tool - Client-side wrapper for Calendar API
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
 * List calendar events
 */
export async function listCalendarEvents(params: {
  timeMin?: string;
  timeMax?: string;
  maxResults?: number;
}, authToken: string): Promise<any[]> {
  console.log('📅 listCalendarEvents: Using provided auth token');
  
  const queryParams = new URLSearchParams();
  if (params.timeMin) queryParams.append('timeMin', params.timeMin);
  if (params.timeMax) queryParams.append('timeMax', params.timeMax);
  if (params.maxResults) queryParams.append('maxResults', params.maxResults.toString());

  console.log('📅 Calling calendar API:', `${API_BASE}/api/tools/calendar/list?${queryParams}`);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000); // 10 second timeout

  try {
    const response = await fetch(`${API_BASE}/api/tools/calendar/list?${queryParams}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${authToken}`,
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to list calendar events');
    }

    const result = await response.json();
    console.log('✅ Calendar API response:', result);
    return result;
  } catch (error) {
    clearTimeout(timeout);
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Calendar request timed out - is the server running?');
    }
    throw error;
  }
}

/**
 * Create a calendar event
 */
export async function createCalendarEvent(params: {
  summary: string;
  description?: string;
  start: { dateTime: string; timeZone: string };
  end: { dateTime: string; timeZone: string };
  location?: string;
  attendees?: string[];
}, authToken: string): Promise<any> {
  console.log('📅 createCalendarEvent: Using provided auth token');

  const response = await fetch(`${API_BASE}/api/tools/calendar/create`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Failed to create calendar event');
  }

  return response.json();
}

/**
 * Update a calendar event
 */
export async function updateCalendarEvent(params: {
  eventId: string;
  updates: any;
}, authToken: string): Promise<any> {
  console.log('📅 updateCalendarEvent: Using provided auth token');

  const response = await fetch(`${API_BASE}/api/tools/calendar/update`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Failed to update calendar event');
  }

  return response.json();
}
