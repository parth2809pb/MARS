# Implementation Plan

- [x] 1. Set up Supabase project and database schema


  - Create new Supabase project at supabase.com
  - Configure Google OAuth provider in Supabase Authentication settings
  - Run SQL migrations to create tables: user_profiles, settings, integrations, memories
  - Enable Row Level Security policies for all tables
  - Test database connection with service role key
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 8.1, 8.2, 8.3, 8.4_

- [x] 2. Install dependencies and configure environment



  - Install @supabase/supabase-js in client package.json
  - Install @supabase/supabase-js and googleapis in server package.json
  - Add Supabase environment variables to .env files (client and server)
  - Add Google OAuth client ID and secret to environment variables
  - Create encryption key for OAuth token storage
  - _Requirements: 5.1, 5.2, 6.1_

- [x] 3. Create Supabase client and authentication utilities


  - Create src/lib/supabase.ts with Supabase client initialization
  - Implement signInWithGoogle, getSession, and signOut functions
  - Create src/state/AuthContext.tsx for auth state management
  - Implement useAuth hook for accessing auth state
  - Add auth state listener for session changes
  - _Requirements: 1.1, 1.2, 6.1, 6.5, 9.1, 9.2_





- [ ] 4. Create server-side Supabase utilities
  - Create server/lib/supabase.js with admin client initialization
  - Implement verifyUser function for JWT verification
  - Create server/lib/encryption.js for token encryption/decryption




  - Implement encrypt and decrypt functions using AES-256-GCM
  - Create server/middleware/auth.js for authentication middleware
  - _Requirements: 6.3, 6.4, 7.1, 7.5_

- [x] 5. Update onboarding flow with Google sign-in

  - Create src/components/auth/GoogleSignInButton.tsx component



  - Add Google sign-in button to landing/login page
  - Modify src/pages/Onboarding.tsx to handle authenticated users
  - Extract user name from Supabase session and prefill in Step 1

  - Remove Gemini API key and Weather API key inputs from Step 1
  - Update form validation to remove API key requirements


  - _Requirements: 1.1, 1.2, 1.3, 1.4, 5.3, 5.4_

- [ ] 6. Add integrations step to onboarding
  - Create Step 3 component for integrations in Onboarding.tsx
  - Add "Connect Calendar" and "Connect Gmail" buttons

  - Add "Skip" button to complete onboarding without integrations
  - Update step counter to show "Step X of 3"
  - Implement navigation between steps

  - _Requirements: 2.1, 2.2, 2.3_

- [ ] 7. Implement incremental OAuth endpoints for Calendar
  - Create server/routes/integrations.js for OAuth routes

  - Implement GET /connect/calendar endpoint
  - Generate OAuth URL with calendar.readonly scope
  - Handle GET /auth/callback/calendar for OAuth callback
  - Exchange authorization code for tokens using googleapis




  - Encrypt and store tokens in integrations table
  - Store granted scopes array
  - _Requirements: 3.1, 3.2, 3.4, 6.2, 6.3, 6.4_

- [ ] 8. Implement incremental OAuth endpoints for Gmail
  - Implement GET /connect/gmail endpoint



  - Generate OAuth URL with gmail.readonly and gmail.modify scopes
  - Handle GET /auth/callback/gmail for OAuth callback
  - Exchange authorization code for tokens
  - Encrypt and store tokens in integrations table
  - Store granted scopes array
  - _Requirements: 4.1, 4.2, 4.3, 4.5, 6.2, 6.3, 6.4_




- [ ] 9. Create connection manager component
  - Create src/components/integrations/ConnectionManager.tsx
  - Implement OAuth popup window functionality
  - Add connection status display (connected/disconnected)
  - Implement status refresh after OAuth callback
  - Add error handling for popup blockers
  - Handle OAuth cancellation gracefully
  - _Requirements: 2.4, 2.5, 2.6_





- [ ] 10. Implement token refresh middleware
  - Create server/middleware/tokenRefresh.js
  - Check access token expiration before API calls
  - Use googleapis OAuth2Client to refresh tokens
  - Update integrations table with new tokens
  - Rotate refresh tokens when provided by Google
  - Handle refresh failures with reauth flag



  - _Requirements: 7.1, 7.2, 7.3, 7.4_


- [ ] 11. Create Calendar assistant tools
  - Create server/tools/calendar.js
  - Implement calendar_list function to fetch events
  - Implement calendar_create function to create events




  - Implement calendar_update function to modify events
  - Add scope checking before API calls
  - Return SCOPE_UPGRADE_REQUIRED error when write scope missing
  - Use token refresh middleware for all Calendar API calls
  - _Requirements: 3.3, 3.5, 10.1, 10.2, 10.3, 10.4, 10.5_



- [-] 12. Create Gmail assistant tools

  - Create server/tools/gmail.js
  - Implement gmail_read function with query parameter
  - Implement gmail_send function with to, subject, html parameters
  - Construct RFC 2822 formatted email for sending
  - Add scope checking before API calls
  - Return SCOPE_UPGRADE_REQUIRED error when send scope missing


  - Use token refresh middleware for all Gmail API calls
  - _Requirements: 4.4, 11.1, 11.2, 11.3, 11.4, 11.5_

- [ ] 13. Create memory assistant tools
  - Create server/tools/memory.js
  - Implement memory_store function to save user facts


  - Implement memory_recall function to retrieve facts
  - Use Supabase client to interact with memories table
  - Add userId filtering for all memory operations
  - Index memories by updatedAt for efficient retrieval
  - _Requirements: 12.1, 12.2, 12.3, 12.5_

- [ ] 14. Update settings page
  - Modify src/pages/Settings.tsx to remove API key inputs
  - Add "Connected Integrations" section
  - Display Calendar connection status with scopes
  - Display Gmail connection status with scopes
  - Add disconnect buttons for each integration
  - Implement disconnect functionality to remove integration records
  - _Requirements: 5.3, 5.4, 5.5_

- [ ] 15. Migrate settings schema to use environment variables
  - Update src/state/settings.ts schema
  - Remove geminiApiKey and weatherApiKey from schema
  - Create getApiKeys function to read from import.meta.env
  - Update Settings type to exclude API keys
  - Keep SMTP configuration in user settings
  - _Requirements: 5.1, 5.2, 5.5_

- [ ] 16. Implement settings persistence to Supabase
  - Update src/state/SettingsContext.tsx to use Supabase
  - Load settings from Supabase settings table on mount
  - Save settings to Supabase instead of localStorage
  - Keep localStorage as fallback for migration period
  - Implement migration function to move localStorage to Supabase
  - _Requirements: 8.5, 9.1, 9.2, 9.3_

- [x] 17. Add session hydration on app startup

  - Update src/App.tsx to check for Supabase session
  - Load user profile from user_profiles table
  - Load settings from settings table
  - Load integration statuses from integrations table
  - Seed assistant with memories from memories table
  - Handle session expiration and redirect to login
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 12.4_

- [x] 18. Implement graceful error handling for assistant tools


  - Create standardized error response format with code and userMessage
  - Handle INTEGRATION_NOT_CONNECTED errors with user-friendly messages
  - Handle INSUFFICIENT_SCOPE errors with upgrade prompts
  - Handle token refresh failures with reauth prompts
  - Add retry logic for transient API failures
  - Log errors server-side for debugging
  - _Requirements: 3.5, 4.4, 10.5, 11.5_

- [ ] 19. Add incremental scope upgrade flow
  - Detect SCOPE_UPGRADE_REQUIRED errors in client
  - Show user consent prompt for additional permissions
  - Open OAuth popup with incremental scope request
  - Merge new scopes with existing scopes in database
  - Retry original operation after scope upgrade
  - Handle scope upgrade cancellation
  - _Requirements: 3.3, 3.4, 4.3, 4.5_

- [ ] 20. Create database migration for existing users
  - Create migration script to detect localStorage users
  - Prompt existing users to sign in with Google on app load
  - Copy localStorage settings to Supabase after authentication
  - Create user_profiles and settings records
  - Mark migration as complete in localStorage
  - Keep localStorage as fallback until migration confirmed
  - _Requirements: 8.5, 9.1, 9.5_

- [x] 21. Add integration status API endpoints



  - Create GET /api/integrations endpoint to list user integrations
  - Return provider, connected status, and scopes for each integration
  - Create DELETE /api/integrations/:provider endpoint for disconnect
  - Revoke OAuth tokens with Google when disconnecting
  - Remove integration record from database
  - _Requirements: 2.6, 9.3_

- [ ] 22. Implement cross-device sync
  - Use Supabase real-time subscriptions for settings changes
  - Update local state when settings change in database
  - Handle concurrent updates with last-write-wins strategy
  - Show sync status indicator in UI
  - Handle offline mode gracefully
  - _Requirements: 9.4, 9.5_

- [ ]* 23. Add comprehensive error handling and logging
  - Implement client-side error boundary for auth errors
  - Add server-side error logging with context
  - Log OAuth failures with error codes
  - Monitor token refresh rates
  - Track API error rates by endpoint
  - Set up alerts for high error rates
  - _Requirements: 3.5, 4.4, 7.5_

- [ ]* 24. Write integration tests for OAuth flows
  - Test Google sign-in flow with Supabase
  - Test Calendar connection with mock OAuth
  - Test Gmail connection with mock OAuth
  - Test token refresh with expired tokens
  - Test incremental scope upgrade flow
  - Test error handling for failed OAuth
  - _Requirements: 3.4, 4.5, 7.1, 7.2_

- [ ]* 25. Add security hardening
  - Implement rate limiting on OAuth endpoints
  - Add CSRF protection with state parameter
  - Validate redirect URIs against whitelist
  - Implement request signing for sensitive operations
  - Add audit logging for security events
  - Review and test RLS policies
  - _Requirements: 6.4, 7.5_

- [ ]* 26. Create user documentation
  - Document how to connect Calendar integration
  - Document how to connect Gmail integration
  - Explain what permissions are requested and why
  - Provide troubleshooting guide for OAuth issues
  - Document how to disconnect integrations
  - Create FAQ for common questions
  - _Requirements: 2.1, 2.2, 2.3_

- [ ] 28. Integrate Calendar and Gmail tools with Gemini assistant
  - Add Calendar and Gmail function definitions to FUNCTION_DEFINITIONS in src/services/gemini.ts
  - Create calendar_list, calendar_create, calendar_update function definitions with proper parameters
  - Create gmail_read and gmail_send function definitions with proper parameters
  - Create memory_store, memory_recall, memory_delete, memory_search function definitions
  - Update src/services/functionRouter.ts to handle Calendar, Gmail, and Memory function calls
  - Create client-side wrappers in src/tools/ to call server endpoints
  - Pass user authentication token to server endpoints for OAuth token retrieval
  - Handle INTEGRATION_NOT_CONNECTED errors with user-friendly prompts
  - Handle INSUFFICIENT_SCOPE errors with scope upgrade prompts
  - Test function calling end-to-end with connected integrations
  - _Requirements: 3.3, 4.4, 10.1, 10.2, 10.3, 10.4, 11.1, 11.2, 11.3, 12.1, 12.2, 12.3_

- [ ]* 27. Performance optimization
  - Implement token caching in memory on server
  - Add database query result caching for settings
  - Optimize RLS policy queries
  - Batch Calendar event fetches
  - Implement request deduplication
  - Add connection pooling for database
  - _Requirements: 9.4, 9.5_
