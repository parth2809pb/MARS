import { google } from 'googleapis';
import { ensureFreshToken } from '../middleware/tokenRefresh.js';
import { supabaseAdmin } from '../lib/supabase.js';

/**
 * Read/search Gmail messages
 * @param {Object} params
 * @param {string} params.userId - User ID
 * @param {string} params.query - Gmail search query (e.g., "from:example@gmail.com", "is:unread")
 * @param {number} params.maxResults - Maximum number of results (default: 10)
 * @returns {Promise<Array>} List of email messages
 */
export const gmail_read = async ({ userId, query, maxResults = 10 }) => {
  try {
    // Check if integration exists
    const { data: integration, error } = await supabaseAdmin
      .from('integrations')
      .select('*')
      .eq('user_id', userId)
      .eq('provider', 'gmail')
      .single();

    if (error || !integration || !integration.connected) {
      throw new Error('Gmail not connected. Please connect Gmail in settings to use this feature.');
    }

    // Ensure we have a fresh access token
    const accessToken = await ensureFreshToken(userId, 'gmail');

    // Create Gmail API client
    const gmail = google.gmail({ version: 'v1' });

    // Set auth
    const auth = new google.auth.OAuth2();
    auth.setCredentials({ access_token: accessToken });

    // Search for messages
    let searchResponse;
    try {
      searchResponse = await gmail.users.messages.list({
        auth,
        userId: 'me',
        q: query,
        maxResults,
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
          .eq('provider', 'gmail');
        
        // Get fresh token
        const newAccessToken = await ensureFreshToken(userId, 'gmail');
        auth.setCredentials({ access_token: newAccessToken });
        
        // Retry the request
        searchResponse = await gmail.users.messages.list({
          auth,
          userId: 'me',
          q: query,
          maxResults,
        });
      } else {
        throw apiError;
      }
    }

    const messages = searchResponse.data.messages || [];

    if (messages.length === 0) {
      return [];
    }

    // Fetch full message details
    const messageDetails = await Promise.all(
      messages.map(async ({ id }) => {
        const response = await gmail.users.messages.get({
          auth,
          userId: 'me',
          id,
          format: 'full',
        });

        const message = response.data;
        const headers = message.payload.headers;

        // Extract common headers
        const getHeader = (name) => headers.find(h => h.name.toLowerCase() === name.toLowerCase())?.value || '';

        // Get email body
        let body = '';
        if (message.payload.body.data) {
          body = Buffer.from(message.payload.body.data, 'base64').toString('utf-8');
        } else if (message.payload.parts) {
          // Multi-part message
          const textPart = message.payload.parts.find(part => part.mimeType === 'text/plain');
          const htmlPart = message.payload.parts.find(part => part.mimeType === 'text/html');
          const bodyPart = textPart || htmlPart;
          if (bodyPart?.body?.data) {
            body = Buffer.from(bodyPart.body.data, 'base64').toString('utf-8');
          }
        }

        return {
          id: message.id,
          threadId: message.threadId,
          from: getHeader('from'),
          to: getHeader('to'),
          subject: getHeader('subject'),
          date: getHeader('date'),
          snippet: message.snippet,
          body: body.substring(0, 5000), // Limit body length
          labels: message.labelIds || [],
        };
      })
    );

    return messageDetails;
  } catch (error) {
    console.error('Error reading Gmail:', error);

    if (error.message?.includes('insufficient permissions')) {
      throw new Error('Insufficient permissions to read Gmail. Please reconnect Gmail with read permissions.');
    }

    throw error;
  }
};

/**
 * Send an email via Gmail
 * @param {Object} params
 * @param {string} params.userId - User ID
 * @param {string} params.to - Recipient email address
 * @param {string} params.subject - Email subject
 * @param {string} params.html - Email body (HTML)
 * @param {string} params.cc - CC recipients (optional)
 * @param {string} params.bcc - BCC recipients (optional)
 * @returns {Promise<Object>} Sent message info
 */
export const gmail_send = async ({ userId, to, subject, html, cc, bcc }) => {
  try {
    // Check if integration exists
    const { data: integration, error } = await supabaseAdmin
      .from('integrations')
      .select('*')
      .eq('user_id', userId)
      .eq('provider', 'gmail')
      .single();

    if (error || !integration || !integration.connected) {
      throw new Error('Gmail not connected. Please connect Gmail in settings to use this feature.');
    }

    // Check if we have send scope
    const hasSendScope = integration.scopes?.some(scope =>
      scope.includes('gmail.send')
    );

    if (!hasSendScope) {
      throw new Error('SCOPE_UPGRADE_REQUIRED:https://www.googleapis.com/auth/gmail.send');
    }

    // Ensure we have a fresh access token
    const accessToken = await ensureFreshToken(userId, 'gmail');

    // Create Gmail API client
    const gmail = google.gmail({ version: 'v1' });

    // Set auth
    const auth = new google.auth.OAuth2();
    auth.setCredentials({ access_token: accessToken });

    // Construct RFC 2822 email
    const emailLines = [
      `To: ${to}`,
      cc && `Cc: ${cc}`,
      bcc && `Bcc: ${bcc}`,
      `Subject: ${subject}`,
      'Content-Type: text/html; charset=utf-8',
      'MIME-Version: 1.0',
      '',
      html,
    ].filter(Boolean);

    const email = emailLines.join('\r\n');

    // Encode email in base64url format
    const encodedEmail = Buffer.from(email)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    // Send email
    const response = await gmail.users.messages.send({
      auth,
      userId: 'me',
      requestBody: {
        raw: encodedEmail,
      },
    });

    return {
      id: response.data.id,
      threadId: response.data.threadId,
      labelIds: response.data.labelIds,
    };
  } catch (error) {
    console.error('Error sending Gmail:', error);

    if (error.message?.includes('SCOPE_UPGRADE_REQUIRED')) {
      throw error;
    }

    if (error.message?.includes('insufficient permissions')) {
      throw new Error('SCOPE_UPGRADE_REQUIRED:https://www.googleapis.com/auth/gmail.send');
    }

    throw error;
  }
};
