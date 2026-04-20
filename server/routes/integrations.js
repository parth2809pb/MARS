import express from 'express';
import { google } from 'googleapis';
import { supabaseAdmin } from '../lib/supabase.js';
import { encrypt } from '../lib/encryption.js';
import authMiddleware from '../middleware/auth.js';

const router = express.Router();

// OAuth2 client configuration
const getOAuth2Client = (redirectUri) => {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    redirectUri
  );
};

/**
 * Initiate Calendar OAuth flow
 * GET /connect/calendar?token=xxx
 */
router.get('/connect/calendar', async (req, res) => {
  try {
    // Get token from query parameter (passed from popup)
    const token = req.query.token;
    
    if (!token) {
      return res.status(401).send('Authentication token required');
    }
    
    // Verify token
    const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);
    
    if (error || !user) {
      return res.status(401).send('Invalid authentication token');
    }
    
    const redirectUri = `${req.protocol}://${req.get('host')}/auth/callback/calendar`;
    const oauth2Client = getOAuth2Client(redirectUri);
    
    // Request full calendar access for read and write
    const scopes = [
      'https://www.googleapis.com/auth/calendar',
    ];
    
    // Generate auth URL with state containing user ID
    const authUrl = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: scopes,
      state: JSON.stringify({
        userId: user.id,
        provider: 'calendar',
      }),
      prompt: 'consent', // Force consent to get refresh token
    });
    
    res.redirect(authUrl);
  } catch (error) {
    console.error('Error initiating calendar OAuth:', error);
    res.status(500).send('Failed to initiate OAuth flow');
  }
});

/**
 * Initiate Gmail OAuth flow
 * GET /connect/gmail?token=xxx
 */
router.get('/connect/gmail', async (req, res) => {
  try {
    const token = req.query.token;
    
    if (!token) {
      return res.status(401).send('Authentication token required');
    }
    
    const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);
    
    if (error || !user) {
      console.error('Gmail token verification failed:', error);
      return res.status(401).send('Invalid authentication token');
    }
    
    const redirectUri = `${req.protocol}://${req.get('host')}/auth/callback/gmail`;
    const oauth2Client = getOAuth2Client(redirectUri);
    
    const scopes = [
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/gmail.send',
    ];
    
    const authUrl = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: scopes,
      state: JSON.stringify({
        userId: user.id,
        provider: 'gmail',
      }),
      prompt: 'consent',
    });
    
    res.redirect(authUrl);
  } catch (error) {
    console.error('Error initiating gmail OAuth:', error);
    res.status(500).send('Failed to initiate OAuth flow');
  }
});

/**
 * OAuth callback handler for Calendar
 * GET /auth/callback/calendar
 */
router.get('/auth/callback/calendar', async (req, res) => {
  try {
    const { code, state } = req.query;
    
    if (!code) {
      return res.status(400).send('Authorization code missing');
    }
    
    // Parse state to get user ID
    const stateData = JSON.parse(state);
    const { userId, provider } = stateData;
    
    if (provider !== 'calendar') {
      return res.status(400).send('Invalid provider in state');
    }
    
    // Exchange code for tokens
    const redirectUri = `${req.protocol}://${req.get('host')}/auth/callback/calendar`;
    const oauth2Client = getOAuth2Client(redirectUri);
    const { tokens } = await oauth2Client.getToken(code);
    
    // Encrypt tokens before storing
    const encryptedAccessToken = encrypt(tokens.access_token);
    const encryptedRefreshToken = encrypt(tokens.refresh_token);
    
    // Calculate expiry time
    const expiryDate = new Date(Date.now() + (tokens.expiry_date || 3600 * 1000));
    
    // Get granted scopes from token info
    const grantedScopes = tokens.scope ? tokens.scope.split(' ') : [];
    
    // Store integration in Supabase (update if exists, insert if not)
    const { data: existing } = await supabaseAdmin
      .from('integrations')
      .select('id')
      .eq('user_id', userId)
      .eq('provider', 'calendar')
      .single();

    let error;
    if (existing) {
      // Update existing
      const result = await supabaseAdmin
        .from('integrations')
        .update({
          connected: true,
          scopes: grantedScopes,
          access_token_encrypted: encryptedAccessToken,
          access_token_expiry: expiryDate.toISOString(),
          refresh_token_encrypted: encryptedRefreshToken,
          last_used: new Date().toISOString(),
        })
        .eq('user_id', userId)
        .eq('provider', 'calendar');
      error = result.error;
    } else {
      // Insert new
      const result = await supabaseAdmin
        .from('integrations')
        .insert({
          user_id: userId,
          provider: 'calendar',
          connected: true,
          scopes: grantedScopes,
          access_token_encrypted: encryptedAccessToken,
          access_token_expiry: expiryDate.toISOString(),
          refresh_token_encrypted: encryptedRefreshToken,
          last_used: new Date().toISOString(),
        });
      error = result.error;
    }
    
    if (error) {
      console.error('Error storing calendar integration:', error);
      return res.status(500).send('Failed to store integration');
    }
    
    // Redirect back to app with success
    res.send(`
      <html>
        <body>
          <script>
            window.opener.postMessage({ type: 'calendar-connected', success: true }, '*');
            window.close();
          </script>
          <p>Calendar connected successfully! You can close this window.</p>
        </body>
      </html>
    `);
  } catch (error) {
    console.error('Error in calendar OAuth callback:', error);
    res.status(500).send('OAuth callback failed');
  }
});

/**
 * OAuth callback handler for Gmail
 * GET /auth/callback/gmail
 */
router.get('/auth/callback/gmail', async (req, res) => {
  try {
    const { code, state } = req.query;
    
    if (!code) {
      return res.status(400).send('Authorization code missing');
    }
    
    // Parse state to get user ID
    const stateData = JSON.parse(state);
    const { userId, provider } = stateData;
    
    if (provider !== 'gmail') {
      return res.status(400).send('Invalid provider in state');
    }
    
    // Exchange code for tokens
    const redirectUri = `${req.protocol}://${req.get('host')}/auth/callback/gmail`;
    const oauth2Client = getOAuth2Client(redirectUri);
    const { tokens } = await oauth2Client.getToken(code);
    
    // Encrypt tokens before storing
    const encryptedAccessToken = encrypt(tokens.access_token);
    const encryptedRefreshToken = encrypt(tokens.refresh_token);
    
    // Calculate expiry time
    const expiryDate = new Date(Date.now() + (tokens.expiry_date || 3600 * 1000));
    
    // Get granted scopes from token info
    const grantedScopes = tokens.scope ? tokens.scope.split(' ') : [];
    
    // Store integration in Supabase (update if exists, insert if not)
    const { data: existing } = await supabaseAdmin
      .from('integrations')
      .select('id')
      .eq('user_id', userId)
      .eq('provider', 'gmail')
      .single();

    let error;
    if (existing) {
      // Update existing
      const result = await supabaseAdmin
        .from('integrations')
        .update({
          connected: true,
          scopes: grantedScopes,
          access_token_encrypted: encryptedAccessToken,
          access_token_expiry: expiryDate.toISOString(),
          refresh_token_encrypted: encryptedRefreshToken,
          last_used: new Date().toISOString(),
        })
        .eq('user_id', userId)
        .eq('provider', 'gmail');
      error = result.error;
    } else {
      // Insert new
      const result = await supabaseAdmin
        .from('integrations')
        .insert({
          user_id: userId,
          provider: 'gmail',
          connected: true,
          scopes: grantedScopes,
          access_token_encrypted: encryptedAccessToken,
          access_token_expiry: expiryDate.toISOString(),
          refresh_token_encrypted: encryptedRefreshToken,
          last_used: new Date().toISOString(),
        });
      error = result.error;
    }
    
    if (error) {
      console.error('Error storing gmail integration:', error);
      return res.status(500).send('Failed to store integration');
    }
    
    // Redirect back to app with success
    res.send(`
      <html>
        <body>
          <script>
            window.opener.postMessage({ type: 'gmail-connected', success: true }, '*');
            window.close();
          </script>
          <p>Gmail connected successfully! You can close this window.</p>
        </body>
      </html>
    `);
  } catch (error) {
    console.error('Error in gmail OAuth callback:', error);
    res.status(500).send('OAuth callback failed');
  }
});

/**
 * Get integration status
 * GET /connect/status/:provider
 */
router.get('/connect/status/:provider', async (req, res) => {
  try {
    const { provider } = req.params;
    const token = req.query.token;

    if (!token) {
      return res.status(401).json({ error: 'Authentication token required' });
    }

    // Verify token
    const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);

    if (error || !user) {
      return res.status(401).json({ error: 'Invalid authentication token' });
    }

    // Get integration status
    const { data: integration, error: fetchError } = await supabaseAdmin
      .from('integrations')
      .select('connected, scopes, last_used')
      .eq('user_id', user.id)
      .eq('provider', provider)
      .single();

    if (fetchError && fetchError.code !== 'PGRST116') {
      console.error('Error fetching integration status:', fetchError);
      return res.status(500).json({ error: 'Failed to fetch status' });
    }

    if (!integration) {
      return res.json({ connected: false, scopes: [] });
    }

    res.json({
      connected: integration.connected,
      scopes: integration.scopes || [],
      lastConnected: integration.last_used,
    });
  } catch (error) {
    console.error('Error checking integration status:', error);
    res.status(500).json({ error: 'Failed to check status' });
  }
});

/**
 * Request additional scope (incremental authorization)
 * POST /connect/upgrade-scope
 */
router.post('/connect/upgrade-scope', authMiddleware, async (req, res) => {
  try {
    const { provider, scope } = req.body;
    
    if (!provider || !scope) {
      return res.status(400).json({ error: 'Provider and scope are required' });
    }
    
    // Get existing integration
    const { data: integration, error: fetchError } = await supabaseAdmin
      .from('integrations')
      .select('*')
      .eq('user_id', req.userId)
      .eq('provider', provider)
      .single();
    
    if (fetchError || !integration) {
      return res.status(404).json({ error: 'Integration not found' });
    }
    
    // Check if scope already granted
    if (integration.scopes && integration.scopes.includes(scope)) {
      return res.json({ message: 'Scope already granted' });
    }
    
    // Generate auth URL with additional scope
    const oauth2Client = getOAuth2Client();
    const newScopes = [...(integration.scopes || []), scope];
    
    const authUrl = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: newScopes,
      state: JSON.stringify({
        userId: req.userId,
        provider,
        incremental: true,
      }),
      prompt: 'consent',
      include_granted_scopes: true, // Incremental authorization
    });
    
    res.json({ authUrl });
  } catch (error) {
    console.error('Error upgrading scope:', error);
    res.status(500).json({ error: 'Failed to upgrade scope' });
  }
});

/**
 * List all user integrations
 * GET /api/integrations
 */
router.get('/api/integrations', authMiddleware, async (req, res) => {
  try {
    const { data: integrations, error } = await supabaseAdmin
      .from('integrations')
      .select('provider, connected, scopes, last_used, created_at')
      .eq('user_id', req.userId);

    if (error) {
      console.error('Error fetching integrations:', error);
      return res.status(500).json({ error: 'Failed to fetch integrations' });
    }

    res.json({ integrations: integrations || [] });
  } catch (error) {
    console.error('Error in integrations list:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * Disconnect an integration
 * DELETE /api/integrations/:provider
 */
router.delete('/api/integrations/:provider', authMiddleware, async (req, res) => {
  try {
    const { provider } = req.params;

    if (!['calendar', 'gmail'].includes(provider)) {
      return res.status(400).json({ error: 'Invalid provider' });
    }

    // Get integration to revoke tokens
    const { data: integration } = await supabaseAdmin
      .from('integrations')
      .select('*')
      .eq('user_id', req.userId)
      .eq('provider', provider)
      .single();

    if (integration) {
      // Revoke tokens with Google
      try {
        const { decrypt } = await import('../lib/encryption.js');
        const accessToken = decrypt(integration.access_token_encrypted);

        // Revoke the token
        await fetch(`https://oauth2.googleapis.com/revoke?token=${accessToken}`, {
          method: 'POST',
        });
      } catch (revokeError) {
        console.error('Error revoking token:', revokeError);
        // Continue even if revocation fails
      }
    }

    // Delete integration from database
    const { error } = await supabaseAdmin
      .from('integrations')
      .delete()
      .eq('user_id', req.userId)
      .eq('provider', provider);

    if (error) {
      console.error('Error deleting integration:', error);
      return res.status(500).json({ error: 'Failed to disconnect integration' });
    }

    res.json({ message: `${provider} disconnected successfully` });
  } catch (error) {
    console.error('Error disconnecting integration:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
