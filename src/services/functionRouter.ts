/**
 * Function Router
 * Routes Gemini function calls to appropriate tool services
 */

import { FunctionCall } from './gemini';
import { Settings, getApiKeys } from '@/state/settings';
import { webSearch } from '@/tools/websearch';
import { getCurrentWeather } from '@/tools/weather';
import { geolocateIP } from '@/tools/geo';
import { sendEmail, isSMTPConfigured } from '@/tools/email';
import { 
  getCurrentPlayback, 
  play, 
  pause, 
  skipNext, 
  skipPrevious, 
  setVolume, 
  search,
  refreshAccessToken 
} from '@/tools/spotify';
import { listCalendarEvents, createCalendarEvent, updateCalendarEvent } from '@/tools/calendar';
import { readGmail, sendGmail } from '@/tools/gmail';
import { storeMemory, recallMemory } from '@/tools/memory';

/**
 * Route function calls from Gemini to appropriate tools
 * @param call - Function call from Gemini
 * @param settings - User settings with API keys and configuration
 * @param authToken - Supabase auth token for API calls
 * @returns Function execution result
 */
export async function routeFunctionCall(
  call: FunctionCall,
  settings: Settings,
  authToken?: string
): Promise<any> {
  try {
    switch (call.name) {
      case 'web_search':
        return await handleWebSearch(call, settings);

      case 'get_weather':
        return await handleGetWeather(call, settings);

      case 'send_email':
        return await handleSendEmail(call, settings);

      case 'spotify_control':
        return await handleSpotifyControl(call, settings);

      case 'calendar_list':
        return await handleCalendarList(call, authToken);

      case 'calendar_create':
        return await handleCalendarCreate(call, authToken);

      case 'calendar_update':
        return await handleCalendarUpdate(call, authToken);

      case 'gmail_read':
        return await handleGmailRead(call, authToken);

      case 'gmail_send':
        return await handleGmailSend(call, authToken);

      case 'memory_store':
        return await handleMemoryStore(call, authToken);

      case 'memory_recall':
        return await handleMemoryRecall(call, authToken);

      default:
        throw new Error(`Unknown function: ${call.name}`);
    }
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Function execution failed',
    };
  }
}

/**
 * Handle web search function call
 */
async function handleWebSearch(call: FunctionCall, settings: Settings): Promise<any> {
  const { query } = call.args;

  try {
    const results = await webSearch(query);
    return {
      results: results.map(r => ({
        title: r.title,
        url: r.url,
        snippet: r.snippet,
      })),
      query,
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Web search failed',
    };
  }
}

/**
 * Handle get weather function call
 */
async function handleGetWeather(call: FunctionCall, settings: Settings): Promise<any> {
  const { city, lat, lon } = call.args;

  const { weatherApiKey } = getApiKeys();
  
  if (!weatherApiKey) {
    return {
      error: 'Weather service is not configured. Please add VITE_WEATHER_KEY to your .env file.',
    };
  }

  try {
    // Determine location
    let weatherParams: { city?: string; lat?: number; lon?: number } = {};

    // Use provided parameters first
    if (lat !== undefined && lon !== undefined) {
      weatherParams = { lat, lon };
    } else if (city) {
      weatherParams = { city };
    } else {
      // Try to use location from settings
      const hasManualCity = settings.locationOverride?.city && settings.locationOverride.city.trim() !== '';
      const hasManualCoords = settings.locationOverride?.lat !== undefined && 
                              settings.locationOverride?.lon !== undefined &&
                              !isNaN(settings.locationOverride.lat) &&
                              !isNaN(settings.locationOverride.lon);

      if (hasManualCity) {
        weatherParams = { city: settings.locationOverride.city };
      } else if (hasManualCoords) {
        weatherParams = {
          lat: settings.locationOverride.lat,
          lon: settings.locationOverride.lon,
        };
      } else {
        // Fall back to IP geolocation (default behavior)
        const location = await geolocateIP();
        weatherParams = { lat: location.lat, lon: location.lon };
      }
    }

    const weather = await getCurrentWeather(weatherParams, weatherApiKey);
    return {
      city: weather.city,
      temperature: weather.temp,
      condition: weather.condition,
      humidity: weather.humidity,
      windSpeed: weather.windSpeed,
      units: 'metric',
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Weather lookup failed',
    };
  }
}



/**
 * Handle send email function call
 */
async function handleSendEmail(call: FunctionCall, settings: Settings): Promise<any> {
  const { to, subject, html } = call.args;

  // Check if SMTP is configured
  const smtpConfig = {
    host: settings.smtpHost,
    port: settings.smtpPort,
    user: settings.smtpUser,
    pass: settings.smtpPass,
    from: settings.smtpFrom,
  };

  if (!isSMTPConfigured(smtpConfig)) {
    return {
      error: 'Email is not configured. Please add SMTP settings in the settings page.',
    };
  }

  try {
    const result = await sendEmail({ to, subject, html }, smtpConfig);
    return {
      success: true,
      messageId: result.messageId,
      to,
      subject,
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Email sending failed',
    };
  }
}

/**
 * Handle Spotify control function call
 */
async function handleSpotifyControl(call: FunctionCall, settings: Settings): Promise<any> {
  const { action, query, uri, volume } = call.args;

  if (!settings.spotifyConnected || !settings.spotifyAccessToken) {
    return {
      error: 'Spotify is not connected. Please connect Spotify in settings.',
    };
  }

  // Check if token needs refresh (within 5 minutes of expiry)
  let accessToken = settings.spotifyAccessToken;
  let tokenRefreshed = false;
  let newTokenExpiry: number | undefined;
  
  if (settings.spotifyTokenExpiry && Date.now() >= settings.spotifyTokenExpiry - 300000) {
    if (!settings.spotifyRefreshToken) {
      return {
        error: 'Spotify session expired. Please reconnect in settings.',
      };
    }
    
    try {
      const refreshed = await refreshAccessToken(settings.spotifyRefreshToken);
      accessToken = refreshed.accessToken;
      newTokenExpiry = Date.now() + (refreshed.expiresIn * 1000);
      tokenRefreshed = true;
    } catch (error) {
      return {
        error: 'Spotify session expired. Please reconnect in settings.',
      };
    }
  }

  // Helper to add token info to response
  const addTokenInfo = (response: any) => {
    if (tokenRefreshed) {
      return {
        ...response,
        _tokenRefreshed: true,
        _newAccessToken: accessToken,
        _newTokenExpiry: newTokenExpiry,
      };
    }
    return response;
  };

  try {
    switch (action) {
      case 'current': {
        const playback = await getCurrentPlayback(accessToken);
        if (!playback || !playback.track) {
          return addTokenInfo({
            message: 'No music is currently playing.',
          });
        }
        return addTokenInfo({
          isPlaying: playback.isPlaying,
          track: playback.track.name,
          artist: playback.track.artist,
          album: playback.track.album,
        });
      }

      case 'play': {
        await play(accessToken, uri);
        return addTokenInfo({
          success: true,
          message: uri ? 'Playing requested music' : 'Playback resumed',
        });
      }

      case 'pause': {
        await pause(accessToken);
        return addTokenInfo({
          success: true,
          message: 'Playback paused',
        });
      }

      case 'next': {
        await skipNext(accessToken);
        return addTokenInfo({
          success: true,
          message: 'Skipped to next track',
        });
      }

      case 'previous': {
        await skipPrevious(accessToken);
        return addTokenInfo({
          success: true,
          message: 'Went back to previous track',
        });
      }

      case 'volume': {
        if (volume === undefined) {
          return { error: 'Volume level is required' };
        }
        await setVolume(accessToken, volume);
        return addTokenInfo({
          success: true,
          message: `Volume set to ${volume}%`,
        });
      }

      case 'search': {
        if (!query) {
          return { error: 'Search query is required' };
        }
        const results = await search(accessToken, query, 'track');
        if (results.length === 0) {
          return addTokenInfo({
            message: `No results found for "${query}"`,
          });
        }
        // Play the first result
        await play(accessToken, results[0].uri);
        return addTokenInfo({
          success: true,
          track: results[0].name,
          artist: results[0].artist,
          message: `Playing "${results[0].name}" by ${results[0].artist}`,
        });
      }

      default:
        return { error: `Unknown action: ${action}` };
    }
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Spotify control failed',
    };
  }
}

/**
 * Handle calendar list function call
 */
async function handleCalendarList(call: FunctionCall, authToken?: string): Promise<any> {
  const { timeMin, timeMax, maxResults } = call.args;

  if (!authToken) {
    return { error: 'Not authenticated - please sign in' };
  }

  try {
    const events = await listCalendarEvents({ timeMin, timeMax, maxResults }, authToken);
    return {
      events,
      count: events.length,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Calendar list failed';
    
    if (errorMessage.includes('not connected')) {
      return {
        error: 'Calendar is not connected. Please connect your Google Calendar in settings to use this feature.',
      };
    }
    
    if (errorMessage.includes('SCOPE_UPGRADE_REQUIRED')) {
      return {
        error: 'Additional permissions needed. Please reconnect Calendar with the required permissions.',
      };
    }
    
    if (errorMessage.includes('timed out')) {
      return {
        error: 'Server is not responding. Please make sure the server is running on port 3000.',
      };
    }
    
    return { error: errorMessage };
  }
}

/**
 * Handle calendar create function call
 */
async function handleCalendarCreate(call: FunctionCall, authToken?: string): Promise<any> {
  if (!authToken) {
    return { error: 'Not authenticated - please sign in' };
  }
  const { summary, description, start, end, location, attendees } = call.args;

  try {
    const event = await createCalendarEvent({
      summary,
      description,
      start,
      end,
      location,
      attendees,
    }, authToken);
    return {
      success: true,
      event,
      message: `Event "${summary}" created successfully`,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Calendar create failed';
    
    if (errorMessage.includes('not connected')) {
      return {
        error: 'Calendar is not connected. Please connect your Google Calendar in settings to use this feature.',
      };
    }
    
    if (errorMessage.includes('SCOPE_UPGRADE_REQUIRED')) {
      return {
        error: 'Additional permissions needed to create events. Please reconnect Calendar with write permissions.',
      };
    }
    
    return { error: errorMessage };
  }
}

/**
 * Handle calendar update function call
 */
async function handleCalendarUpdate(call: FunctionCall, authToken?: string): Promise<any> {
  if (!authToken) {
    return { error: 'Not authenticated - please sign in' };
  }
  const { eventId, updates } = call.args;

  try {
    const event = await updateCalendarEvent({ eventId, updates }, authToken);
    return {
      success: true,
      event,
      message: 'Event updated successfully',
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Calendar update failed';
    
    if (errorMessage.includes('not connected')) {
      return {
        error: 'Calendar is not connected. Please connect your Google Calendar in settings to use this feature.',
      };
    }
    
    if (errorMessage.includes('SCOPE_UPGRADE_REQUIRED')) {
      return {
        error: 'Additional permissions needed to update events. Please reconnect Calendar with write permissions.',
      };
    }
    
    return { error: errorMessage };
  }
}

/**
 * Handle Gmail read function call
 */
async function handleGmailRead(call: FunctionCall, authToken?: string): Promise<any> {
  const { query, maxResults } = call.args;

  console.log('📧 handleGmailRead called with:', { query, maxResults });

  if (!authToken) {
    return { error: 'Not authenticated - please sign in' };
  }

  try {
    console.log('📧 Calling readGmail...');
    const messages = await readGmail({ query, maxResults }, authToken);
    console.log('✅ Gmail messages retrieved:', messages.length);
    return {
      messages,
      count: messages.length,
    };
  } catch (error) {
    console.error('❌ Gmail read error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Gmail read failed';
    
    if (errorMessage.includes('not connected')) {
      return {
        error: 'Gmail is not connected. Please connect your Gmail account in settings to use this feature.',
      };
    }
    
    if (errorMessage.includes('SCOPE_UPGRADE_REQUIRED')) {
      return {
        error: 'Additional permissions needed. Please reconnect Gmail with the required permissions.',
      };
    }
    
    if (errorMessage.includes('timed out')) {
      return {
        error: 'Server is not responding. Please make sure the server is running on port 3000.',
      };
    }
    
    return { error: errorMessage };
  }
}

/**
 * Handle Gmail send function call
 */
async function handleGmailSend(call: FunctionCall, authToken?: string): Promise<any> {
  if (!authToken) {
    return { error: 'Not authenticated - please sign in' };
  }
  const { to, subject, html, cc, bcc } = call.args;

  try {
    const result = await sendGmail({ to, subject, html, cc, bcc }, authToken);
    return {
      success: true,
      messageId: result.id,
      to,
      subject,
      message: `Email sent successfully to ${to}`,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Gmail send failed';
    
    if (errorMessage.includes('not connected')) {
      return {
        error: 'Gmail is not connected. Please connect your Gmail account in settings to use this feature.',
      };
    }
    
    if (errorMessage.includes('SCOPE_UPGRADE_REQUIRED')) {
      return {
        error: 'Additional permissions needed to send emails. Please reconnect Gmail with send permissions.',
      };
    }
    
    return { error: errorMessage };
  }
}

/**
 * Handle memory store function call
 */
async function handleMemoryStore(call: FunctionCall, authToken?: string): Promise<any> {
  const { key, value, metadata } = call.args;

  if (!authToken) {
    return { error: 'Not authenticated - please sign in' };
  }

  try {
    const memory = await storeMemory({ key, value, metadata }, authToken);
    return {
      success: true,
      memory,
      message: `Memory "${key}" stored successfully`,
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Memory store failed',
    };
  }
}

/**
 * Handle memory recall function call
 */
async function handleMemoryRecall(call: FunctionCall, authToken?: string): Promise<any> {
  const { key, limit } = call.args;

  if (!authToken) {
    return { error: 'Not authenticated - please sign in' };
  }

  try {
    const result = await recallMemory({ key, limit }, authToken);
    
    // If specific key requested, return single memory
    if (key && result && !Array.isArray(result)) {
      return {
        memory: result,
        key: result.key,
        value: result.value,
      };
    }
    
    // Return all memories
    return {
      memories: Array.isArray(result) ? result : [result],
      count: Array.isArray(result) ? result.length : 1,
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Memory recall failed',
    };
  }
}
