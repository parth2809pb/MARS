import { google } from 'googleapis';
import { supabaseAdmin, verifyUser } from '../lib/supabase.js';
import { decrypt, encrypt } from '../lib/encryption.js';

/**
 * Token refresh middleware
 * Ensures access token is valid before making API calls
 * Automatically refreshes expired tokens
 */
const tokenRefreshMiddleware = (provider) => {
  return async (req, res, next) => {
    try {
      // Verify user authentication
      const user = await verifyUser(req);
      req.userId = user.id;
      req.user = user;
      req.provider = provider;

      // Get integration from database
      const { data: integration, error } = await supabaseAdmin
        .from('integrations')
        .select('*')
        .eq('user_id', user.id)
        .eq('provider', provider)
        .single();

      if (error || !integration) {
        return res.status(401).json({
          error: 'Integration not connected',
          code: 'INTEGRATION_NOT_CONNECTED',
          message: `${provider} integration is not connected. Please connect it in settings.`,
        });
      }

      if (!integration.connected) {
        return res.status(401).json({
          error: 'Integration disconnected',
          code: 'INTEGRATION_DISCONNECTED',
          message: `${provider} integration is disconnected. Please reconnect in settings.`,
        });
      }

      // Check if access token is expired
      const now = new Date();
      const expiryDate = new Date(integration.access_token_expiry);
      const isExpired = expiryDate <= now;

      if (isExpired) {
        console.log(`Access token expired for ${provider}, refreshing...`);

        try {
          // Decrypt refresh token
          const refreshToken = decrypt(integration.refresh_token_encrypted);

          // Create OAuth2 client
          const oauth2Client = new google.auth.OAuth2(
            process.env.GOOGLE_CLIENT_ID,
            process.env.GOOGLE_CLIENT_SECRET
          );

          // Set refresh token
          oauth2Client.setCredentials({
            refresh_token: refreshToken,
          });

          // Refresh access token
          const { credentials } = await oauth2Client.refreshAccessToken();

          // Encrypt new tokens
          const encryptedAccessToken = encrypt(credentials.access_token);
          const encryptedRefreshToken = credentials.refresh_token
            ? encrypt(credentials.refresh_token)
            : integration.refresh_token_encrypted; // Keep old one if not rotated

          // Calculate new expiry
          const newExpiryDate = new Date(credentials.expiry_date || Date.now() + 3600 * 1000);

          // Update database with new tokens
          const { error: updateError } = await supabaseAdmin
            .from('integrations')
            .update({
              access_token_encrypted: encryptedAccessToken,
              access_token_expiry: newExpiryDate.toISOString(),
              refresh_token_encrypted: encryptedRefreshToken,
              updated_at: new Date().toISOString(),
            })
            .eq('user_id', user.id)
            .eq('provider', provider);

          if (updateError) {
            console.error('Error updating tokens:', updateError);
            throw new Error('Failed to update tokens');
          }

          // Attach fresh access token to request
          req.accessToken = credentials.access_token;
          req.integration = {
            ...integration,
            access_token_encrypted: encryptedAccessToken,
            access_token_expiry: newExpiryDate.toISOString(),
          };

          console.log(`Successfully refreshed ${provider} token`);
        } catch (refreshError) {
          console.error('Token refresh failed:', refreshError);

          // Check if refresh token is invalid/revoked
          if (refreshError.message?.includes('invalid_grant')) {
            return res.status(401).json({
              error: 'Token refresh failed',
              code: 'REFRESH_TOKEN_INVALID',
              message: 'Your authorization has expired. Please reconnect the integration.',
              reauth: true,
            });
          }

          return res.status(500).json({
            error: 'Token refresh failed',
            code: 'REFRESH_FAILED',
            message: 'Failed to refresh access token. Please try again.',
          });
        }
      } else {
        // Token is still valid, decrypt and attach to request
        const accessToken = decrypt(integration.access_token_encrypted);
        req.accessToken = accessToken;
        req.integration = integration;
      }

      // Update last_used timestamp
      await supabaseAdmin
        .from('integrations')
        .update({ last_used: new Date().toISOString() })
        .eq('user_id', user.id)
        .eq('provider', provider);

      next();
    } catch (error) {
      console.error('Token refresh middleware error:', error);
      return res.status(500).json({
        error: 'Authentication error',
        message: error.message,
      });
    }
  };
};

/**
 * Helper function to ensure fresh token
 * Can be used in tools without middleware
 */
export const ensureFreshToken = async (userId, provider) => {
  const { data: integration, error } = await supabaseAdmin
    .from('integrations')
    .select('*')
    .eq('user_id', userId)
    .eq('provider', provider)
    .single();

  if (error || !integration) {
    console.error(`Integration not found for ${provider}:`, error);
    throw new Error(`${provider} integration not found`);
  }

  // Check if token is expired
  const now = new Date();
  const expiryDate = new Date(integration.access_token_expiry);
  const isExpired = expiryDate <= now;

  console.log(`Token check for ${provider}: expired=${isExpired}, expiry=${expiryDate}, now=${now}`);

  if (isExpired) {
    console.log(`Refreshing ${provider} token...`);
    
    try {
      // Refresh token
      const refreshToken = decrypt(integration.refresh_token_encrypted);

      const oauth2Client = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET
      );

      oauth2Client.setCredentials({ refresh_token: refreshToken });

      const { credentials } = await oauth2Client.refreshAccessToken();
      
      console.log(`Successfully refreshed ${provider} token, new expiry:`, new Date(credentials.expiry_date));

    // Update database
    const encryptedAccessToken = encrypt(credentials.access_token);
    const encryptedRefreshToken = credentials.refresh_token
      ? encrypt(credentials.refresh_token)
      : integration.refresh_token_encrypted;

    const newExpiryDate = new Date(credentials.expiry_date || Date.now() + 3600 * 1000);

    const { error: updateError } = await supabaseAdmin
      .from('integrations')
      .update({
        access_token_encrypted: encryptedAccessToken,
        access_token_expiry: newExpiryDate.toISOString(),
        refresh_token_encrypted: encryptedRefreshToken,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId)
      .eq('provider', provider);

    if (updateError) {
      console.error(`Failed to update ${provider} tokens in database:`, updateError);
      throw new Error('Failed to save refreshed token');
    }

    console.log(`${provider} token refreshed and saved successfully`);
    return credentials.access_token;
    } catch (refreshError) {
      console.error(`Token refresh failed for ${provider}:`, refreshError);
      throw new Error(`Token refresh failed: ${refreshError.message}`);
    }
  }

  // Token is still valid
  console.log(`Using existing ${provider} token (still valid)`);
  return decrypt(integration.access_token_encrypted);
};

export default tokenRefreshMiddleware;
