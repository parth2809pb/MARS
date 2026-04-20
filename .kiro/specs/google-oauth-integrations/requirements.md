# Requirements Document

## Introduction

This feature enhances the Google authentication flow to implement incremental OAuth authorization, profile prefilling, and seamless Calendar and Gmail integrations. The system will follow least-privilege principles by requesting minimal scopes initially and upgrading permissions only when users need specific functionality. The feature includes secure server-side token management, persistent user data storage, and assistant tool integration for calendar and email operations.

## Glossary

- **GIS**: Google Identity Services, the authentication library used for initial sign-in
- **OAuth Client**: The application component that initiates OAuth flows with Google
- **Auth Server**: The backend server that handles OAuth callbacks and token management
- **Incremental Authorization**: The practice of requesting additional OAuth scopes after initial authentication
- **Access Token**: Short-lived credential used to access Google APIs
- **Refresh Token**: Long-lived credential used to obtain new access tokens
- **Integration Provider**: A third-party service (Calendar or Gmail) that requires OAuth consent
- **Onboarding Flow**: The multi-step process new users complete after initial sign-in
- **Assistant Tool**: A function available to the AI assistant for performing user actions
- **Memory Endpoint**: API routes that allow the assistant to store and retrieve user-specific facts
- **Session Hydration**: The process of loading user data and preferences when starting a new session

## Requirements

### Requirement 1

**User Story:** As a new user, I want my profile information automatically filled during onboarding, so that I don't have to manually enter information Google already knows.

#### Acceptance Criteria

1. WHEN the user completes Google sign-in via GIS, THE OAuth Client SHALL extract the profile name from the authentication response
2. THE OAuth Client SHALL prefill the Name field on the onboarding screen with the extracted profile name
3. THE Onboarding Flow SHALL display the prefilled name immediately after successful authentication
4. THE Onboarding Flow SHALL allow the user to modify the prefilled name before proceeding
5. WHEN the user proceeds from the name step, THE Onboarding Flow SHALL navigate to the location selection screen

### Requirement 2

**User Story:** As a user completing onboarding, I want to connect my Calendar and Gmail during setup, so that the assistant can help me manage my schedule and emails.

#### Acceptance Criteria

1. THE Onboarding Flow SHALL display an Integrations step after location selection
2. THE Integrations step SHALL present a "Connect Calendar" button and a "Connect Gmail" button
3. THE Integrations step SHALL provide a "Skip" option to complete onboarding without connecting integrations
4. WHEN the user clicks "Connect Calendar", THE OAuth Client SHALL open a new window to the Calendar incremental OAuth route
5. WHEN the user clicks "Connect Gmail", THE OAuth Client SHALL open a new window to the Gmail incremental OAuth route
6. WHEN the OAuth window closes, THE OAuth Client SHALL refresh the connection status display

### Requirement 3

**User Story:** As a user, I want the system to request only the permissions it needs when I connect Calendar, so that I maintain control over my data access.

#### Acceptance Criteria

1. WHEN the user initiates Calendar connection, THE Auth Server SHALL request minimal view scopes for calendar events
2. THE Auth Server SHALL NOT request calendar write scopes during initial Calendar connection
3. WHEN the user attempts to create a calendar event, THE Auth Server SHALL request calendar write scopes via incremental authorization
4. THE Auth Server SHALL add the new scopes to the existing authenticated session without requiring full re-authentication
5. IF the user denies the incremental scope request, THEN THE Assistant Tool SHALL fail gracefully with an informative message

### Requirement 4

**User Story:** As a user, I want the system to request only the permissions it needs when I connect Gmail, so that I minimize exposure of my email data.

#### Acceptance Criteria

1. WHEN the user initiates Gmail connection, THE Auth Server SHALL request gmail.readonly scope for reading emails
2. THE Auth Server SHALL request gmail.modify scope for modifying emails WHERE the user needs modification capabilities
3. THE Auth Server SHALL request gmail.send scope only when the user needs to send emails
4. THE Auth Server SHALL avoid requesting broader restricted scopes unless specifically required
5. THE Auth Server SHALL use incremental authorization to add Gmail scopes to the existing session

### Requirement 5

**User Story:** As a system administrator, I want API keys managed through environment variables, so that sensitive credentials are not exposed in user settings or client code.

#### Acceptance Criteria

1. THE OAuth Client SHALL read the Gemini API key from import.meta.env at build time
2. THE OAuth Client SHALL read the Weather API key from import.meta.env at build time
3. THE OAuth Client SHALL NOT render input fields for Gemini API key in the Settings interface
4. THE OAuth Client SHALL NOT render input fields for Weather API key in the Settings interface
5. THE OAuth Client SHALL NOT persist Gemini or Weather API keys in user settings storage

### Requirement 6

**User Story:** As a user, I want my authentication to persist across sessions, so that I don't have to reconnect my integrations every time I use the application.

#### Acceptance Criteria

1. WHEN the Auth Server receives an OAuth callback, THE Auth Server SHALL exchange the authorization code for tokens
2. THE Auth Server SHALL request offline access to obtain a refresh token
3. THE Auth Server SHALL encrypt the refresh token before storage
4. THE Auth Server SHALL store the encrypted refresh token in the database
5. THE Auth Server SHALL create a session for the authenticated user

### Requirement 7

**User Story:** As a user, I want my access tokens automatically refreshed, so that my integrations continue working without manual intervention.

#### Acceptance Criteria

1. THE Auth Server SHALL implement token refresh middleware for API requests
2. WHEN an access token expires, THE Auth Server SHALL use the refresh token to obtain a new access token
3. THE Auth Server SHALL rotate refresh tokens according to Google's security recommendations
4. THE Auth Server SHALL maintain access tokens with short expiration times (maximum 1 hour)
5. THE Auth Server SHALL store all tokens server-side and NOT expose them to the browser

### Requirement 8

**User Story:** As a developer, I want a structured data model for user information, so that the system can reliably persist and retrieve user data across sessions.

#### Acceptance Criteria

1. THE Auth Server SHALL create a users table containing user profile information
2. THE Auth Server SHALL create a settings table containing user preferences and configuration
3. THE Auth Server SHALL create an integrations table with fields for provider, scopes, and encrypted refresh token
4. THE Auth Server SHALL create a memories table keyed by userId with an updatedAt index
5. THE Auth Server SHALL persist onboarding decisions including name, location, and integration statuses

### Requirement 9

**User Story:** As a user, I want my preferences and integrations available on any device, so that I have a consistent experience across all my devices.

#### Acceptance Criteria

1. WHEN a user starts a new session, THE Auth Server SHALL retrieve user data from the database
2. THE Auth Server SHALL hydrate the session with stored name, location, and integration statuses
3. THE OAuth Client SHALL display the user's persisted preferences in the interface
4. THE Auth Server SHALL synchronize changes to user preferences across all active sessions
5. THE Auth Server SHALL maintain data consistency when the user accesses the application from multiple devices simultaneously

### Requirement 10

**User Story:** As an AI assistant, I want to access the user's calendar through authorized tools, so that I can help manage their schedule.

#### Acceptance Criteria

1. THE Assistant Tool SHALL provide a calendar_list function that retrieves calendar events
2. THE Assistant Tool SHALL provide a calendar_create function that creates new calendar events
3. THE Assistant Tool SHALL provide a calendar_update function that modifies existing calendar events
4. WHEN the assistant calls a calendar tool, THE Assistant Tool SHALL use the user's Calendar integration access token
5. IF the user has not granted Calendar integration consent, THEN THE Assistant Tool SHALL return an error indicating missing authorization

### Requirement 11

**User Story:** As an AI assistant, I want to access the user's Gmail through authorized tools, so that I can help manage their email communications.

#### Acceptance Criteria

1. THE Assistant Tool SHALL provide a gmail_read function that accepts a query parameter
2. THE Assistant Tool SHALL provide a gmail_send function that accepts to, subject, and html parameters
3. WHEN the assistant calls gmail_read, THE Assistant Tool SHALL use the granted gmail.readonly scope
4. WHEN the assistant calls gmail_send, THE Assistant Tool SHALL use the granted gmail.send scope
5. IF the user skipped Gmail integration, THEN THE Assistant Tool SHALL fail gracefully with an informative message

### Requirement 12

**User Story:** As an AI assistant, I want to store and recall user-specific information, so that I can provide personalized assistance across sessions.

#### Acceptance Criteria

1. THE Memory Endpoint SHALL provide a POST route for storing user-specific facts
2. THE Memory Endpoint SHALL provide a GET route for retrieving stored facts by userId
3. THE Memory Endpoint SHALL index memories by userId and updatedAt timestamp
4. WHEN a new session starts, THE Auth Server SHALL seed the assistant session with stored memories
5. THE Memory Endpoint SHALL persist memories durably across application restarts
