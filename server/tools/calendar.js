import { google } from 'googleapis';
import { ensureFreshToken } from '../middleware/tokenRefresh.js';
import { supabaseAdmin } from '../lib/supabase.js';

/**
 * List calendar events
 * @param {Object} params
 * @param {string} params.userId - User ID
 * @param {string} params.timeMin - Start time (ISO 8601)
 * @param {string} params.timeMax - End time (ISO 8601)
 * @param {number} params.maxResults - Maximum number of results (default: 10)
 * @returns {Promise<Array>} List of calendar events
 */
export const calendar_list = async ({ userId, timeMin, timeMax, maxResults = 10 }) => {
  try {
    // Check if integration exists
    const { data: integration, error } = await supabaseAdmin
      .from('integrations')
      .select('*')
      .eq('user_id', userId)
      .eq('provider', 'calendar')
      .single();

    if (error || !integration || !integration.connected) {
      throw new Error('Calendar not connected. Please connect Calendar in settings to use this feature.');
    }

    // Ensure we have a fresh access token
    const accessToken = await ensureFreshToken(userId, 'calendar');

    // Create calendar API client
    const calendar = google.calendar({ version: 'v3' });

    // Set auth
    const auth = new google.auth.OAuth2();
    auth.setCredentials({ access_token: accessToken });

    // Fetch events
    let response;
    try {
      response = await calendar.events.list({
        auth,
        calendarId: 'primary',
        timeMin: timeMin || new Date().toISOString(),
        timeMax,
        maxResults,
        singleEvents: true,
        orderBy: 'startTime',
      });
    } catch (apiError) {
      // If we get a 401, the token might be invalid - try refreshing again
      if (apiError.code === 401 || apiError.status === 401) {
        console.log('Got 401, forcing token refresh...');
        
        // Force refresh by updating expiry to past
        await supabaseAdmin
          .from('integrations')
          .update({ access_token_expiry: new Date(0).toISOString() })
          .eq('user_id', userId)
          .eq('provider', 'calendar');
        
        // Get fresh token
        const newAccessToken = await ensureFreshToken(userId, 'calendar');
        auth.setCredentials({ access_token: newAccessToken });
        
        // Retry the request
        response = await calendar.events.list({
          auth,
          calendarId: 'primary',
          timeMin: timeMin || new Date().toISOString(),
          timeMax,
          maxResults,
          singleEvents: true,
          orderBy: 'startTime',
        });
      } else {
        throw apiError;
      }
    }

    const events = response.data.items || [];

    // Format events for easier consumption
    return events.map(event => ({
      id: event.id,
      summary: event.summary,
      description: event.description,
      start: event.start.dateTime || event.start.date,
      end: event.end.dateTime || event.end.date,
      location: event.location,
      attendees: event.attendees?.map(a => a.email) || [],
      htmlLink: event.htmlLink,
    }));
  } catch (error) {
    console.error('Error listing calendar events:', error);

    if (error.message?.includes('insufficient permissions')) {
      throw new Error('Insufficient permissions to read calendar. Please reconnect Calendar with read permissions.');
    }

    throw error;
  }
};

/**
 * Create a calendar event
 * @param {Object} params
 * @param {string} params.userId - User ID
 * @param {string} params.summary - Event title
 * @param {string} params.description - Event description
 * @param {Object} params.start - Start time { dateTime, timeZone }
 * @param {Object} params.end - End time { dateTime, timeZone }
 * @param {Array<string>} params.attendees - List of attendee emails
 * @param {string} params.location - Event location
 * @returns {Promise<Object>} Created event
 */
export const calendar_create = async ({
  userId,
  summary,
  description,
  start,
  end,
  attendees = [],
  location,
}) => {
  try {
    // Check if integration exists
    const { data: integration, error } = await supabaseAdmin
      .from('integrations')
      .select('*')
      .eq('user_id', userId)
      .eq('provider', 'calendar')
      .single();

    if (error || !integration || !integration.connected) {
      throw new Error('Calendar not connected. Please connect Calendar in settings to use this feature.');
    }

    // Check if we have write scope
    const hasWriteScope = integration.scopes?.some(scope =>
      scope.includes('calendar.events') || scope.includes('calendar')
    );

    if (!hasWriteScope) {
      throw new Error('SCOPE_UPGRADE_REQUIRED:https://www.googleapis.com/auth/calendar.events');
    }

    // Ensure we have a fresh access token
    const accessToken = await ensureFreshToken(userId, 'calendar');

    // Create calendar API client
    const calendar = google.calendar({ version: 'v3' });

    // Set auth
    const auth = new google.auth.OAuth2();
    auth.setCredentials({ access_token: accessToken });

    // Create event
    const event = {
      summary,
      description,
      start,
      end,
      location,
      attendees: attendees.map(email => ({ email })),
    };

    const response = await calendar.events.insert({
      auth,
      calendarId: 'primary',
      resource: event,
      sendUpdates: 'all', // Send email notifications to attendees
    });

    return {
      id: response.data.id,
      summary: response.data.summary,
      start: response.data.start.dateTime || response.data.start.date,
      end: response.data.end.dateTime || response.data.end.date,
      htmlLink: response.data.htmlLink,
    };
  } catch (error) {
    console.error('Error creating calendar event:', error);

    if (error.message?.includes('SCOPE_UPGRADE_REQUIRED')) {
      throw error; // Pass through scope upgrade errors
    }

    if (error.message?.includes('insufficient permissions')) {
      throw new Error('SCOPE_UPGRADE_REQUIRED:https://www.googleapis.com/auth/calendar.events');
    }

    throw error;
  }
};

/**
 * Update a calendar event
 * @param {Object} params
 * @param {string} params.userId - User ID
 * @param {string} params.eventId - Event ID to update
 * @param {Object} params.updates - Fields to update
 * @returns {Promise<Object>} Updated event
 */
export const calendar_update = async ({ userId, eventId, updates }) => {
  try {
    // Check if integration exists
    const { data: integration, error } = await supabaseAdmin
      .from('integrations')
      .select('*')
      .eq('user_id', userId)
      .eq('provider', 'calendar')
      .single();

    if (error || !integration || !integration.connected) {
      throw new Error('Calendar not connected. Please connect Calendar in settings to use this feature.');
    }

    // Check if we have write scope
    const hasWriteScope = integration.scopes?.some(scope =>
      scope.includes('calendar.events') || scope.includes('calendar')
    );

    if (!hasWriteScope) {
      throw new Error('SCOPE_UPGRADE_REQUIRED:https://www.googleapis.com/auth/calendar.events');
    }

    // Ensure we have a fresh access token
    const accessToken = await ensureFreshToken(userId, 'calendar');

    // Create calendar API client
    const calendar = google.calendar({ version: 'v3' });

    // Set auth
    const auth = new google.auth.OAuth2();
    auth.setCredentials({ access_token: accessToken });

    // Get existing event first
    const existingEvent = await calendar.events.get({
      auth,
      calendarId: 'primary',
      eventId,
    });

    // Merge updates with existing event
    const updatedEvent = {
      ...existingEvent.data,
      ...updates,
    };

    // Update event
    const response = await calendar.events.update({
      auth,
      calendarId: 'primary',
      eventId,
      resource: updatedEvent,
      sendUpdates: 'all',
    });

    return {
      id: response.data.id,
      summary: response.data.summary,
      start: response.data.start.dateTime || response.data.start.date,
      end: response.data.end.dateTime || response.data.end.date,
      htmlLink: response.data.htmlLink,
    };
  } catch (error) {
    console.error('Error updating calendar event:', error);

    if (error.message?.includes('SCOPE_UPGRADE_REQUIRED')) {
      throw error;
    }

    if (error.message?.includes('insufficient permissions')) {
      throw new Error('SCOPE_UPGRADE_REQUIRED:https://www.googleapis.com/auth/calendar.events');
    }

    throw error;
  }
};
