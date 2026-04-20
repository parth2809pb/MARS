# Design Document: Google OAuth and Integrations

## Overview

This design implements a secure, incremental OAuth 2.0 flow for Google authentication with Calendar and Gmail integrations. The system follows least-privilege principles by requesting minimal scopes initially and upgrading permissions only when needed. The architecture separates concerns between client-side authentication UI, server-side token management, and persistent data storage.

### Key Design Principles

1. **Incremental Authorization**: Request minimal scopes first, upgrade only when needed
2. **Security First**: Server-side token storage with encryption, short-lived access tokens
3. **Offline Access**: Persistent refresh tokens for seamless re-authentication
4. **Graceful Degradation**: Features work without integrations, fail gracefully when permissions missing
5. **Cross-Device Sync**: Database-backed persistence for consistent experience across devices

## Architecture

### High-Level Architecture

```mermaid
graph TB
    subgraph "Client (Vite + React)"
        A[Supabase Auth Button]
        B[Onboarding Flow]
        C[Integrations UI]
        D[Settings Page]
        E[Assistant Interface]
        F[Auth Context]
    end
    
    subgraph "Supabase"
        G[Supabase Auth]
        H[(PostgreSQL)]
        I[Row Level Security]
    end
    
    subgraph "Server (Express)"
        J[/connect/calendar]
        K[/connect/gmail]
        L[Token Refresh Middleware]
        M[Supabase Client]
    end
    
    subgraph "Assistant Tools"
        N[calendar_list]
        O[calendar_create]
        P[gmail_read]
        Q[gmail_send]
        R[memory_store]
        S[memory_recall]
    end
    
    subgraph "External APIs"
        T[Google OAuth]
        U[Google Calendar API]
        V[Gmail API]
    end
    
    A -->|Sign In| G
    G -->|OAuth| T
    T -->|Profile + Session| G
    G -->|JWT Token| F
    F -->|Authenticated Requests| H
    
    B -->|Save Preferences| H
    D -->|Update Settings| H
    
    C -->|Connect Calendar| J
    C -->|Connect Gmail| K
    J -->|Incremental Auth| T
    K -->|Incremental Auth| T
    J -->|Store Tokens| H
    K -->|Store Tokens| H
    
    E -->|Call Tool| N
    E -->|Call Tool| O
    E -->|Call Tool| P
    E -->|Call Tool| Q
    
    N -->|Use Token| L
    O -->|Use Token| L
    P -->|Use Token| L
    Q -->|Use Token| L
    
    L -->|Refresh if Expired| H
    L -->|Call API| U
    L -->|Call API| V
    
    E -->|Store Memory| R
    E -->|Recall Memory| S
    R -->|Persist| H
    S -->|Retrieve| H
    
    I -->|Enforce Policies| H
```

### Authentication Flow

```mermaid
sequenceDiagram
    participant User
    participant Client
    participant Supabase
    participant Google
    participant DB as Supabase DB
    
    User->>Client: Click Sign In with Google
    Client->>Supabase: signInWithOAuth('google')
    Supabase->>Google: Redirect to OAuth
    Google->>User: Show Consent Screen
    User->>Google: Grant Basic Profile Access
    Google->>Supabase: Return Auth Code + Profile
    Supabase->>Google: Exchange Code for Tokens
    Google->>Supabase: Return Tokens
    Supabase->>DB: Create/Update User in auth.users
    Supabase->>Client: Redirect with Session
    Client->>Supabase: getSession()
    Supabase->>Client: Return User + JWT
    Client->>Client: Extract Name from User
    Client->>Client: Prefill Name in Onboarding
    Client->>DB: Create user_profiles record
```

### Incremental Authorization Flow

```mermaid
sequenceDiagram
    participant User
    participant Client
    participant Server
    participant GIS as Google OAuth
    participant DB as Database
    
    User->>Client: Click "Connect Calendar"
    Client->>Server: GET /connect/calendar
    Server->>GIS: Request calendar.readonly scope
    GIS->>User: Show Consent for Calendar Read
    User->>GIS: Grant Permission
    GIS->>Server: Return Auth Code
    Server->>GIS: Exchange for Tokens
    GIS->>Server: Return Tokens with Calendar Scope
    Server->>DB: Store Encrypted Tokens + Scopes
    Server->>Client: Redirect to App
    Client->>Client: Update Connection Status
    
    Note over User,DB: Later, when creating event...
    
    User->>Client: Ask Assistant to Create Event
    Client->>Server: POST /api/assistant/calendar_create
    Server->>Server: Check Scopes
    Server->>GIS: Request calendar.events scope (incremental)
    GIS->>User: Show Consent for Calendar Write
    User->>GIS: Grant Permission
    GIS->>Server: Return Updated Tokens
    Server->>DB: Update Stored Scopes
    Server->>Server: Create Calendar Event
    Server->>Client: Return Success
```

## Components and Interfaces

### Client Components

#### 1. Supabase Auth Integration

**Location**: `src/lib/supabase.ts`

```typescript
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Auth helper functions
export const signInWithGoogle = async () => {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${window.location.origin}/onboarding`,
      queryParams: {
        access_type: 'offline',
        prompt: 'consent',
      },
    },
  });
  return { data, error };
};

export const getSession = async () => {
  const { data: { session }, error } = await supabase.auth.getSession();
  return { session, error };
};

export const signOut = async () => {
  const { error } = await supabase.auth.signOut();
  return { error };
};
```

**Key Responsibilities**:
- Initialize Supabase client
- Handle Google OAuth sign-in via Supabase Auth
- Manage session state
- Extract profile data from Supabase user object
- Handle authentication errors

#### 2. Auth Context Provider

**Location**: `src/state/AuthContext.tsx`

```typescript
interface AuthContextValue {
  user: User | null;
  session: Session | null;
  isLoading: boolean;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
}

interface User {
  id: string;
  email: string;
  name: string;
  picture: string;
}

// Wraps Supabase auth state
// Provides user and session to components
// Handles auth state changes
```

#### 2. Enhanced Onboarding Flow

**Location**: `src/pages/Onboarding.tsx` (modified)

**New Structure**:
1. **Step 1**: Name (prefilled from Google profile)
2. **Step 2**: Location Selection (existing)
3. **Step 3**: Integrations (new)

```typescript
interface IntegrationsStepProps {
  onComplete: () => void;
  onSkip: () => void;
}

interface IntegrationStatus {
  calendar: {
    connected: boolean;
    scopes: string[];
  };
  gmail: {
    connected: boolean;
    scopes: string[];
  };
}
```

**Step 3 - Integrations Component**:
- Display "Connect Calendar" button
- Display "Connect Gmail" button
- Display "Skip" button
- Open OAuth windows in popup
- Listen for window close events
- Refresh connection status after OAuth
- Persist integration choices to database

#### 3. Integration Connection Manager

**Location**: `src/components/integrations/ConnectionManager.tsx`

```typescript
interface ConnectionManagerProps {
  provider: 'calendar' | 'gmail';
  onStatusChange: (status: ConnectionStatus) => void;
}

interface ConnectionStatus {
  connected: boolean;
  scopes: string[];
  lastConnected?: Date;
}

// Handles OAuth popup windows
// Monitors connection status
// Provides disconnect functionality
```

#### 4. Settings Page Updates

**Location**: `src/pages/Settings.tsx` (modified)

**Changes**:
- Remove Gemini API key input field
- Remove Weather API key input field
- Add "Connected Integrations" section
- Display Calendar connection status
- Display Gmail connection status
- Provide disconnect buttons

### Server Components

#### 1. Supabase Server Client

**Location**: `server/lib/supabase.js`

```javascript
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});

// Helper to verify JWT from client
export const verifyUser = async (req) => {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) throw new Error('No token provided');
  
  const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);
  if (error) throw error;
  
  return user;
};
```

**Key Responsibilities**:
- Initialize Supabase admin client with service role key
- Verify JWT tokens from client requests
- Perform database operations with elevated privileges
- Handle authentication errors

#### 2. Incremental Auth Endpoints

**Endpoint**: `GET /connect/calendar`

```typescript
interface ConnectCalendarQuery {
  sessionId: string;
}

// Generate OAuth URL with calendar scopes
// Initial: calendar.readonly
// Incremental: calendar.events (when creating events)
// Redirect to Google consent screen
// Handle callback and store tokens
```

**Endpoint**: `GET /connect/gmail`

```typescript
interface ConnectGmailQuery {
  sessionId: string;
}

// Generate OAuth URL with Gmail scopes
// Initial: gmail.readonly, gmail.modify
// Incremental: gmail.send (when sending emails)
// Redirect to Google consent screen
// Handle callback and store tokens
```

**Endpoint**: `GET /auth/callback/:provider`

```typescript
interface ProviderCallbackQuery {
  code: string;
  state: string; // Contains sessionId
}

// Exchange code for tokens
// Merge new scopes with existing
// Update integration record
// Redirect back to app
```

#### 3. Token Refresh Middleware

**Location**: `server/middleware/tokenRefresh.js`

```javascript
import { supabaseAdmin } from '../lib/supabase.js';
import { decrypt, encrypt } from '../lib/encryption.js';
import { google } from 'googleapis';

async function refreshTokenMiddleware(req, res, next) {
  try {
    const user = await verifyUser(req);
    req.userId = user.id;
    
    const { data: integration, error } = await supabaseAdmin
      .from('integrations')
      .select('*')
      .eq('user_id', user.id)
      .eq('provider', req.provider)
      .single();
    
    if (error || !integration) {
      return res.status(401).json({ error: 'Integration not connected' });
    }
    
    const decryptedToken = decrypt(integration.refresh_token_encrypted);
    
    // Check if access token is expired
    if (new Date(integration.access_token_expiry) < new Date()) {
      try {
        const oauth2Client = new google.auth.OAuth2(
          process.env.GOOGLE_CLIENT_ID,
          process.env.GOOGLE_CLIENT_SECRET
        );
        
        oauth2Client.setCredentials({
          refresh_token: decryptedToken
        });
        
        const { credentials } = await oauth2Client.refreshAccessToken();
        
        // Update database with new tokens
        await supabaseAdmin
          .from('integrations')
          .update({
            access_token_encrypted: encrypt(credentials.access_token),
            access_token_expiry: new Date(credentials.expiry_date),
            refresh_token_encrypted: encrypt(credentials.refresh_token || decryptedToken),
            updated_at: new Date()
          })
          .eq('user_id', user.id)
          .eq('provider', req.provider);
        
        req.accessToken = credentials.access_token;
      } catch (error) {
        return res.status(401).json({ 
          error: 'Token refresh failed', 
          reauth: true 
        });
      }
    } else {
      req.accessToken = decrypt(integration.access_token_encrypted);
    }
    
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Authentication failed' });
  }
}

export default refreshTokenMiddleware;
```

#### 4. Authentication Middleware

**Location**: `server/middleware/auth.js`

```javascript
import { verifyUser } from '../lib/supabase.js';

// Verify Supabase JWT on protected routes
async function authMiddleware(req, res, next) {
  try {
    const user = await verifyUser(req);
    req.userId = user.id;
    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
}

export default authMiddleware;
```

**Key Responsibilities**:
- Verify Supabase JWT tokens
- Attach user information to request
- Handle authentication errors
- Protect routes requiring authentication

### Assistant Tools

#### 1. Calendar Tools

**Location**: `server/tools/calendar.js`

```typescript
interface CalendarListParams {
  userId: string;
  timeMin?: string;
  timeMax?: string;
  maxResults?: number;
}

interface CalendarCreateParams {
  userId: string;
  summary: string;
  description?: string;
  start: { dateTime: string; timeZone: string };
  end: { dateTime: string; timeZone: string };
  attendees?: string[];
}

interface CalendarUpdateParams {
  userId: string;
  eventId: string;
  updates: Partial<CalendarCreateParams>;
}

// calendar_list: List events from user's calendar
// calendar_create: Create new calendar event (triggers scope upgrade)
// calendar_update: Modify existing event
```

**Implementation**:
```javascript
async function calendar_list({ userId, timeMin, timeMax, maxResults = 10 }) {
  const integration = await getIntegration(userId, 'calendar');
  
  if (!integration || !integration.connected) {
    throw new Error('Calendar not connected. Please connect in settings.');
  }
  
  const accessToken = await ensureFreshToken(userId, 'calendar');
  
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?` +
    `timeMin=${timeMin}&timeMax=${timeMax}&maxResults=${maxResults}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` }
    }
  );
  
  if (!response.ok) {
    if (response.status === 403) {
      throw new Error('Insufficient permissions. Calendar read access required.');
    }
    throw new Error('Failed to fetch calendar events');
  }
  
  return await response.json();
}

async function calendar_create({ userId, summary, start, end, ...rest }) {
  const integration = await getIntegration(userId, 'calendar');
  
  if (!integration || !integration.connected) {
    throw new Error('Calendar not connected. Please connect in settings.');
  }
  
  // Check if we have write scope
  if (!integration.scopes.includes('https://www.googleapis.com/auth/calendar.events')) {
    // Trigger incremental auth
    throw new Error('SCOPE_UPGRADE_REQUIRED:calendar.events');
  }
  
  const accessToken = await ensureFreshToken(userId, 'calendar');
  
  const response = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ summary, start, end, ...rest })
    }
  );
  
  if (!response.ok) {
    throw new Error('Failed to create calendar event');
  }
  
  return await response.json();
}
```

#### 2. Gmail Tools

**Location**: `server/tools/gmail.js`

```typescript
interface GmailReadParams {
  userId: string;
  query: string; // Gmail search query syntax
  maxResults?: number;
}

interface GmailSendParams {
  userId: string;
  to: string;
  subject: string;
  html: string;
  cc?: string;
  bcc?: string;
}

// gmail_read: Search and read emails
// gmail_send: Send email (triggers scope upgrade if needed)
```

**Implementation**:
```javascript
async function gmail_read({ userId, query, maxResults = 10 }) {
  const integration = await getIntegration(userId, 'gmail');
  
  if (!integration || !integration.connected) {
    throw new Error('Gmail not connected. Please connect in settings.');
  }
  
  const accessToken = await ensureFreshToken(userId, 'gmail');
  
  // Search for messages
  const searchResponse = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?` +
    `q=${encodeURIComponent(query)}&maxResults=${maxResults}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` }
    }
  );
  
  if (!searchResponse.ok) {
    throw new Error('Failed to search emails');
  }
  
  const { messages } = await searchResponse.json();
  
  if (!messages || messages.length === 0) {
    return [];
  }
  
  // Fetch full message details
  const messageDetails = await Promise.all(
    messages.map(async ({ id }) => {
      const response = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` }
        }
      );
      return response.json();
    })
  );
  
  return messageDetails;
}

async function gmail_send({ userId, to, subject, html, cc, bcc }) {
  const integration = await getIntegration(userId, 'gmail');
  
  if (!integration || !integration.connected) {
    throw new Error('Gmail not connected. Please connect in settings.');
  }
  
  // Check if we have send scope
  if (!integration.scopes.includes('https://www.googleapis.com/auth/gmail.send')) {
    throw new Error('SCOPE_UPGRADE_REQUIRED:gmail.send');
  }
  
  const accessToken = await ensureFreshToken(userId, 'gmail');
  
  // Construct RFC 2822 email
  const email = [
    `To: ${to}`,
    cc && `Cc: ${cc}`,
    bcc && `Bcc: ${bcc}`,
    `Subject: ${subject}`,
    'Content-Type: text/html; charset=utf-8',
    '',
    html
  ].filter(Boolean).join('\r\n');
  
  const encodedEmail = Buffer.from(email).toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  
  const response = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ raw: encodedEmail })
    }
  );
  
  if (!response.ok) {
    throw new Error('Failed to send email');
  }
  
  return await response.json();
}
```

#### 3. Memory Tools

**Location**: `server/tools/memory.js`

```typescript
interface MemoryStoreParams {
  userId: string;
  key: string;
  value: any;
  metadata?: Record<string, any>;
}

interface MemoryRecallParams {
  userId: string;
  key?: string;
  limit?: number;
}

// memory_store: Store user-specific facts
// memory_recall: Retrieve stored memories
```

## Data Models

### Database Schema (Supabase)

Supabase provides PostgreSQL with built-in authentication. We'll use Supabase Auth for user management and create custom tables for our application data.

#### Supabase Auth Integration

Supabase Auth will handle:
- User authentication and sessions
- OAuth provider integration (Google)
- JWT token management
- User profile storage (email, name, picture)

We'll extend with custom tables for application-specific data.

#### User Profiles Table (extends auth.users)

```sql
CREATE TABLE public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  google_id VARCHAR(255) UNIQUE,
  name VARCHAR(255) NOT NULL,
  picture_url TEXT,
  last_login TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Enable Row Level Security
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

-- Policy: Users can only read/update their own profile
CREATE POLICY "Users can view own profile" 
  ON public.user_profiles FOR SELECT 
  USING (auth.uid() = id);

CREATE POLICY "Users can update own profile" 
  ON public.user_profiles FOR UPDATE 
  USING (auth.uid() = id);

CREATE INDEX idx_user_profiles_google_id ON public.user_profiles(google_id);
```

#### Settings Table

```sql
CREATE TABLE public.settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  location_city VARCHAR(255),
  location_lat DECIMAL(10, 8),
  location_lon DECIMAL(11, 8),
  prefer_ip_geo BOOLEAN DEFAULT true,
  smtp_host VARCHAR(255),
  smtp_port INTEGER,
  smtp_user VARCHAR(255),
  smtp_pass_encrypted TEXT,
  smtp_from VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id)
);

-- Enable Row Level Security
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

-- Policy: Users can only access their own settings
CREATE POLICY "Users can view own settings" 
  ON public.settings FOR SELECT 
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own settings" 
  ON public.settings FOR INSERT 
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own settings" 
  ON public.settings FOR UPDATE 
  USING (auth.uid() = user_id);

CREATE INDEX idx_settings_user_id ON public.settings(user_id);
```

#### Integrations Table

```sql
CREATE TABLE public.integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  provider VARCHAR(50) NOT NULL, -- 'calendar' or 'gmail'
  connected BOOLEAN DEFAULT false,
  scopes TEXT[], -- Array of granted scopes
  access_token_encrypted TEXT,
  access_token_expiry TIMESTAMP,
  refresh_token_encrypted TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  last_used TIMESTAMP,
  UNIQUE(user_id, provider)
);

-- Enable Row Level Security
ALTER TABLE public.integrations ENABLE ROW LEVEL SECURITY;

-- Policy: Users can only access their own integrations
CREATE POLICY "Users can view own integrations" 
  ON public.integrations FOR SELECT 
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own integrations" 
  ON public.integrations FOR INSERT 
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own integrations" 
  ON public.integrations FOR UPDATE 
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own integrations" 
  ON public.integrations FOR DELETE 
  USING (auth.uid() = user_id);

CREATE INDEX idx_integrations_user_provider ON public.integrations(user_id, provider);
```

#### Memories Table

```sql
CREATE TABLE public.memories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  key VARCHAR(255) NOT NULL,
  value JSONB NOT NULL,
  metadata JSONB,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, key)
);

-- Enable Row Level Security
ALTER TABLE public.memories ENABLE ROW LEVEL SECURITY;

-- Policy: Users can only access their own memories
CREATE POLICY "Users can view own memories" 
  ON public.memories FOR SELECT 
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own memories" 
  ON public.memories FOR INSERT 
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own memories" 
  ON public.memories FOR UPDATE 
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own memories" 
  ON public.memories FOR DELETE 
  USING (auth.uid() = user_id);

CREATE INDEX idx_memories_user_id ON public.memories(user_id);
CREATE INDEX idx_memories_updated_at ON public.memories(updated_at DESC);
CREATE INDEX idx_memories_user_key ON public.memories(user_id, key);
```

### Environment Variables

#### Client (.env)

```bash
# Supabase
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your_anon_key_here

# Google OAuth (for incremental auth)
VITE_GOOGLE_CLIENT_ID=your_client_id_here

# API Keys (build-time only, not in user settings)
VITE_GEMINI_KEY=your_gemini_key_here
VITE_WEATHER_KEY=your_weather_key_here

# LiveKit (existing)
VITE_LIVEKIT_URL=wss://your-livekit-url

# Spotify (existing)
VITE_SPOTIFY_CLIENT_ID=your_spotify_client_id

# Server URL
VITE_SERVER_URL=http://localhost:3000
```

#### Server (.env)

```bash
# Supabase
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key_here

# Google OAuth (for incremental auth)
GOOGLE_CLIENT_ID=your_client_id_here
GOOGLE_CLIENT_SECRET=your_client_secret_here
GOOGLE_REDIRECT_URI=http://localhost:3000/auth/google/callback

# Encryption (for OAuth tokens)
ENCRYPTION_KEY=your_32_byte_encryption_key_here

# Existing vars
LIVEKIT_API_KEY=your_livekit_key
LIVEKIT_API_SECRET=your_livekit_secret
SPOTIFY_CLIENT_SECRET=your_spotify_secret
```

## Error Handling

### Client-Side Error Handling

1. **OAuth Popup Blocked**
   - Detect popup blocker
   - Show user-friendly message
   - Provide alternative flow (redirect instead of popup)

2. **OAuth Cancelled**
   - User closes consent screen
   - Show "Connection cancelled" message
   - Allow retry

3. **Network Errors**
   - Timeout during OAuth flow
   - Show retry button
   - Log error for debugging

4. **Session Expired**
   - Detect 401 responses
   - Redirect to sign-in
   - Preserve intended action for after re-auth

### Server-Side Error Handling

1. **Token Exchange Failure**
   - Invalid authorization code
   - Return 400 with clear error message
   - Log for debugging

2. **Token Refresh Failure**
   - Refresh token revoked
   - Return 401 with `reauth: true` flag
   - Client triggers re-authentication

3. **Insufficient Scopes**
   - API call requires scope not granted
   - Return 403 with `SCOPE_UPGRADE_REQUIRED` error
   - Client triggers incremental auth

4. **API Rate Limits**
   - Google API quota exceeded
   - Return 429 with retry-after header
   - Implement exponential backoff

5. **Database Errors**
   - Connection failures
   - Return 500 with generic message
   - Log detailed error server-side
   - Implement retry logic with circuit breaker

### Assistant Tool Error Handling

```typescript
interface ToolError {
  code: string;
  message: string;
  userMessage: string;
  requiresAction?: {
    type: 'CONNECT_INTEGRATION' | 'UPGRADE_SCOPE' | 'REAUTH';
    provider: string;
    scope?: string;
  };
}

// Example error responses
{
  code: 'INTEGRATION_NOT_CONNECTED',
  message: 'Calendar integration not connected',
  userMessage: 'I need access to your calendar to do that. Would you like to connect it?',
  requiresAction: {
    type: 'CONNECT_INTEGRATION',
    provider: 'calendar'
  }
}

{
  code: 'INSUFFICIENT_SCOPE',
  message: 'calendar.events scope required',
  userMessage: 'I need permission to create calendar events. Can I request that access?',
  requiresAction: {
    type: 'UPGRADE_SCOPE',
    provider: 'calendar',
    scope: 'calendar.events'
  }
}
```

## Testing Strategy

### Unit Tests

1. **Token Encryption/Decryption**
   - Test encryption produces different output each time
   - Test decryption returns original value
   - Test with various token lengths

2. **Token Expiration Check**
   - Test with expired tokens
   - Test with valid tokens
   - Test edge cases (expires in 1 second)

3. **Scope Validation**
   - Test scope checking logic
   - Test scope merging on incremental auth
   - Test scope comparison

4. **OAuth URL Generation**
   - Test correct scope inclusion
   - Test state parameter generation
   - Test redirect URI encoding

### Integration Tests

1. **OAuth Flow**
   - Mock Google OAuth endpoints
   - Test full authorization code flow
   - Test token exchange
   - Test session creation

2. **Token Refresh**
   - Mock token refresh endpoint
   - Test automatic refresh on expiration
   - Test refresh token rotation
   - Test refresh failure handling

3. **Incremental Authorization**
   - Test adding scopes to existing auth
   - Test scope upgrade flow
   - Test scope persistence

4. **Database Operations**
   - Test user creation
   - Test integration storage
   - Test memory CRUD operations
   - Test concurrent updates

### End-to-End Tests

1. **Complete Onboarding Flow**
   - Sign in with Google
   - Verify name prefill
   - Complete location setup
   - Connect Calendar
   - Connect Gmail
   - Verify database persistence

2. **Assistant Tool Usage**
   - List calendar events
   - Create calendar event (with scope upgrade)
   - Read emails
   - Send email (with scope upgrade)
   - Store and recall memories

3. **Cross-Device Sync**
   - Complete onboarding on device A
   - Sign in on device B
   - Verify settings loaded
   - Verify integrations available

4. **Token Refresh**
   - Simulate token expiration
   - Make API call
   - Verify automatic refresh
   - Verify continued functionality

### Manual QA Checklist

- [ ] Profile name autofills after Google sign-in
- [ ] Onboarding saves to database
- [ ] Calendar connection requests minimal scopes
- [ ] Gmail connection requests minimal scopes
- [ ] Creating event triggers scope upgrade prompt
- [ ] Sending email triggers scope upgrade prompt
- [ ] Tokens refresh automatically when expired
- [ ] Settings persist across browser sessions
- [ ] Integrations work after browser restart
- [ ] Gemini key loads from environment
- [ ] Weather key loads from environment
- [ ] Settings page doesn't show API key inputs
- [ ] Disconnect removes integration
- [ ] Re-connect restores integration
- [ ] Assistant tools fail gracefully without integration
- [ ] Error messages are user-friendly
- [ ] OAuth popup works in all browsers
- [ ] OAuth redirect fallback works if popup blocked

## Security Considerations

### Token Storage

1. **Encryption at Rest**
   - Use AES-256-GCM for token encryption
   - Unique IV for each encryption operation
   - Store encryption key in environment variable
   - Never log decrypted tokens

2. **Access Token Lifetime**
   - Maximum 1 hour lifetime
   - Refresh proactively before expiration
   - Invalidate on sign-out

3. **Refresh Token Security**
   - Encrypted in database
   - Rotate on each refresh (if Google provides new one)
   - Revoke on password change or suspicious activity

### Session Management

1. **Session Cookies**
   - HTTP-only flag set
   - Secure flag in production
   - SameSite=Strict
   - 30-day expiration with sliding window

2. **Session Storage**
   - Store only userId in session
   - Load full data on each request
   - Implement session fixation protection

### API Security

1. **CORS Configuration**
   - Whitelist specific origins
   - No wildcard in production
   - Credentials allowed only for whitelisted origins

2. **Rate Limiting**
   - Per-user rate limits on OAuth endpoints
   - Per-user rate limits on assistant tools
   - Global rate limits on public endpoints

3. **Input Validation**
   - Validate all OAuth parameters
   - Sanitize user inputs
   - Validate redirect URIs against whitelist

### OAuth Security

1. **State Parameter**
   - Generate cryptographically random state
   - Store in session
   - Validate on callback
   - Prevent CSRF attacks

2. **PKCE (Proof Key for Code Exchange)**
   - Implement for additional security
   - Generate code verifier
   - Send code challenge
   - Verify on token exchange

3. **Scope Validation**
   - Validate requested scopes
   - Verify granted scopes match requested
   - Store granted scopes for validation

## Performance Considerations

### Token Caching

- Cache access tokens in memory (server-side only)
- Invalidate cache on refresh
- Share cache across server instances (Redis)

### Database Optimization

- Index frequently queried columns
- Use connection pooling
- Implement query result caching for settings
- Use prepared statements

### API Call Optimization

- Batch calendar event fetches
- Implement request deduplication
- Cache calendar events for short duration
- Use partial responses from Google APIs

### Client-Side Optimization

- Lazy load Google Identity Services library
- Prefetch integration status on app load
- Debounce settings updates
- Optimize re-renders with React.memo

## Migration Strategy

### Phase 1: Supabase Setup

1. Create Supabase project
2. Configure Google OAuth provider in Supabase dashboard
3. Create database tables with RLS policies
4. Set up environment variables
5. Test Supabase connection

### Phase 2: Client Integration

1. Install Supabase client library
2. Create Supabase client and auth context
3. Add Google sign-in button
4. Modify onboarding flow to use Supabase auth
5. Update settings page to remove API key inputs

### Phase 3: Server Integration

1. Install Supabase server library and googleapis
2. Create Supabase admin client
3. Implement authentication middleware
4. Create incremental OAuth endpoints
5. Implement token refresh middleware

### Phase 4: Integrations UI

1. Create integrations step in onboarding
2. Build connection manager component
3. Implement OAuth popup flow
4. Add integration status display
5. Add disconnect functionality

### Phase 5: Assistant Tools

1. Implement calendar tools
2. Implement Gmail tools
3. Implement memory tools
4. Test tool error handling
5. Add graceful degradation

### Phase 6: Migration of Existing Users

1. Keep existing localStorage settings as fallback
2. Prompt existing users to sign in with Google
3. Migrate localStorage data to Supabase
4. Deprecate localStorage after migration period

### Phase 7: Environment Variable Migration

1. Update deployment configs with API keys
2. Verify API keys load from environment
3. Update documentation
4. Test in production environment

## Deployment Considerations

### Supabase Setup

- Create production Supabase project
- Configure Google OAuth provider with production credentials
- Set up database tables and RLS policies
- Configure redirect URLs for production domain
- Enable email confirmations if needed

### Environment Setup

- Set all required environment variables
- Configure Supabase URL and keys
- Set up encryption keys for OAuth tokens
- Configure OAuth redirect URIs in Google Console
- Set production API keys (Gemini, Weather)

### Database Migration

- Run SQL migration scripts in Supabase SQL editor
- Verify RLS policies are active
- Test database access with service role key
- Set up automated backups in Supabase
- Test rollback procedures

### Monitoring

- Enable Supabase logging and monitoring
- Log OAuth failures
- Monitor token refresh rates
- Track API error rates
- Set up alerts in Supabase dashboard
- Monitor database performance

### Rollback Plan

- Keep old localStorage authentication as fallback
- Feature flag for new Supabase auth flow
- Database migration rollback scripts
- Gradual rollout strategy
- Ability to disable Google OAuth in Supabase dashboard
