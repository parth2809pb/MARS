/**
 * Standardized error codes for assistant tools
 */
export const ErrorCodes = {
  INTEGRATION_NOT_CONNECTED: 'INTEGRATION_NOT_CONNECTED',
  INTEGRATION_DISCONNECTED: 'INTEGRATION_DISCONNECTED',
  INSUFFICIENT_SCOPE: 'INSUFFICIENT_SCOPE',
  SCOPE_UPGRADE_REQUIRED: 'SCOPE_UPGRADE_REQUIRED',
  TOKEN_REFRESH_FAILED: 'TOKEN_REFRESH_FAILED',
  REFRESH_TOKEN_INVALID: 'REFRESH_TOKEN_INVALID',
  API_ERROR: 'API_ERROR',
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
  INVALID_REQUEST: 'INVALID_REQUEST',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
};

/**
 * Custom error class for assistant tool errors
 */
export class AssistantError extends Error {
  constructor(code, userMessage, details = {}) {
    super(userMessage);
    this.name = 'AssistantError';
    this.code = code;
    this.userMessage = userMessage;
    this.details = details;
    this.timestamp = new Date().toISOString();
  }

  toJSON() {
    return {
      error: this.name,
      code: this.code,
      message: this.userMessage,
      details: this.details,
      timestamp: this.timestamp,
    };
  }
}

/**
 * Create a standardized error response
 */
export const createErrorResponse = (code, userMessage, details = {}) => {
  return {
    error: true,
    code,
    message: userMessage,
    details,
    timestamp: new Date().toISOString(),
  };
};

/**
 * User-friendly error messages
 */
export const ErrorMessages = {
  [ErrorCodes.INTEGRATION_NOT_CONNECTED]: (provider) =>
    `${provider} is not connected. Please connect it in Settings to use this feature.`,
  
  [ErrorCodes.INTEGRATION_DISCONNECTED]: (provider) =>
    `${provider} has been disconnected. Please reconnect it in Settings.`,
  
  [ErrorCodes.INSUFFICIENT_SCOPE]: (provider, requiredScope) =>
    `Additional permissions are needed to perform this action. Please grant ${provider} access to ${requiredScope}.`,
  
  [ErrorCodes.SCOPE_UPGRADE_REQUIRED]: (provider, action) =>
    `To ${action}, you need to grant additional permissions to ${provider}.`,
  
  [ErrorCodes.TOKEN_REFRESH_FAILED]: (provider) =>
    `Failed to refresh ${provider} access. Please try again or reconnect in Settings.`,
  
  [ErrorCodes.REFRESH_TOKEN_INVALID]: (provider) =>
    `Your ${provider} authorization has expired. Please reconnect it in Settings.`,
  
  [ErrorCodes.API_ERROR]: (provider, action) =>
    `Failed to ${action} with ${provider}. Please try again later.`,
  
  [ErrorCodes.RATE_LIMIT_EXCEEDED]: (provider) =>
    `Too many requests to ${provider}. Please wait a moment and try again.`,
  
  [ErrorCodes.INVALID_REQUEST]: (details) =>
    `Invalid request: ${details}`,
  
  [ErrorCodes.INTERNAL_ERROR]: () =>
    `An unexpected error occurred. Please try again.`,
};

/**
 * Handle errors with retry logic
 */
export const withRetry = async (fn, maxRetries = 3, delayMs = 1000) => {
  let lastError;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      
      // Don't retry on certain errors
      if (error.code === ErrorCodes.INTEGRATION_NOT_CONNECTED ||
          error.code === ErrorCodes.INSUFFICIENT_SCOPE ||
          error.code === ErrorCodes.REFRESH_TOKEN_INVALID) {
        throw error;
      }
      
      // Don't retry on last attempt
      if (attempt === maxRetries) {
        break;
      }
      
      // Wait before retrying
      await new Promise(resolve => setTimeout(resolve, delayMs * attempt));
    }
  }
  
  throw lastError;
};

/**
 * Log error for debugging
 */
export const logError = (context, error, metadata = {}) => {
  console.error(`[${context}] Error:`, {
    message: error.message,
    code: error.code,
    stack: error.stack,
    ...metadata,
    timestamp: new Date().toISOString(),
  });
};

/**
 * Check if error is retryable
 */
export const isRetryableError = (error) => {
  const retryableCodes = [
    ErrorCodes.API_ERROR,
    ErrorCodes.TOKEN_REFRESH_FAILED,
  ];
  
  return retryableCodes.includes(error.code) ||
         error.message?.includes('ECONNRESET') ||
         error.message?.includes('ETIMEDOUT') ||
         error.message?.includes('503') ||
         error.message?.includes('429');
};
