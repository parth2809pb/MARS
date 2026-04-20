/**
 * Gemini Live API Service
 * Manages bidirectional audio streaming with Google's Gemini Multimodal Live API
 */

import { conversationMemory } from './conversationMemory';

/**
 * Function definitions for Gemini function calling
 */
export const FUNCTION_DEFINITIONS = [
  {
    name: 'web_search',
    description: 'Search the web for current information. Use this when the user asks about recent events, news, or information that requires up-to-date data.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'The search query to look up on the web',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_weather',
    description: 'Get current weather information. ALWAYS use this function when the user asks about: weather, temperature, how hot/cold it is, if it\'s raining, forecast, or any weather-related question. Location is automatically detected.',
    parameters: {
      type: 'object',
      properties: {
        city: {
          type: 'string',
          description: 'City name (optional - will auto-detect if not provided)',
        },
        lat: {
          type: 'number',
          description: 'Latitude coordinate (optional)',
        },
        lon: {
          type: 'number',
          description: 'Longitude coordinate (optional)',
        },
      },
    },
  },
  {
    name: 'send_email',
    description: 'Send an email on behalf of the user. Always confirm with the user before sending. Use this when the user explicitly asks to send an email.',
    parameters: {
      type: 'object',
      properties: {
        to: {
          type: 'string',
          description: 'Recipient email address',
        },
        subject: {
          type: 'string',
          description: 'Email subject line',
        },
        html: {
          type: 'string',
          description: 'Email body in HTML format',
        },
      },
      required: ['to', 'subject', 'html'],
    },
  },
  {
    name: 'spotify_control',
    description: 'Control music playback on Spotify. Use this when the user mentions music, songs, or playback controls like play, pause, skip, next, previous, volume, or asks what is playing.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['play', 'pause', 'next', 'previous', 'volume', 'current', 'search'],
          description: 'The playback action to perform',
        },
        query: {
          type: 'string',
          description: 'Search query for tracks, artists, or albums (only for search action)',
        },
        uri: {
          type: 'string',
          description: 'Spotify URI to play (only for play action)',
        },
        volume: {
          type: 'number',
          description: 'Volume level from 0 to 100 (only for volume action)',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'calendar_list',
    description: 'List upcoming calendar events from the user\'s Google Calendar. Use this when the user asks about their schedule, meetings, appointments, or what they have coming up.',
    parameters: {
      type: 'object',
      properties: {
        timeMin: {
          type: 'string',
          description: 'Start time in ISO 8601 format (optional - defaults to now)',
        },
        timeMax: {
          type: 'string',
          description: 'End time in ISO 8601 format (optional)',
        },
        maxResults: {
          type: 'number',
          description: 'Maximum number of events to return (default: 10)',
        },
      },
    },
  },
  {
    name: 'calendar_create',
    description: 'Create a new event in the user\'s Google Calendar. Use this when the user asks to schedule a meeting, create an appointment, or add an event to their calendar.',
    parameters: {
      type: 'object',
      properties: {
        summary: {
          type: 'string',
          description: 'Event title/summary',
        },
        description: {
          type: 'string',
          description: 'Event description (optional)',
        },
        start: {
          type: 'object',
          description: 'Start time with dateTime (ISO 8601) and timeZone',
          properties: {
            dateTime: { type: 'string' },
            timeZone: { type: 'string' },
          },
        },
        end: {
          type: 'object',
          description: 'End time with dateTime (ISO 8601) and timeZone',
          properties: {
            dateTime: { type: 'string' },
            timeZone: { type: 'string' },
          },
        },
        location: {
          type: 'string',
          description: 'Event location (optional)',
        },
        attendees: {
          type: 'array',
          description: 'List of attendee email addresses (optional)',
          items: { type: 'string' },
        },
      },
      required: ['summary', 'start', 'end'],
    },
  },
  {
    name: 'calendar_update',
    description: 'Update an existing calendar event. Use this when the user wants to modify, reschedule, or change details of an existing event.',
    parameters: {
      type: 'object',
      properties: {
        eventId: {
          type: 'string',
          description: 'ID of the event to update',
        },
        updates: {
          type: 'object',
          description: 'Fields to update (summary, description, start, end, location, attendees)',
        },
      },
      required: ['eventId', 'updates'],
    },
  },
  {
    name: 'gmail_read',
    description: 'Search and read emails from the user\'s Gmail. Use this when the user asks about their emails, wants to check messages, or search for specific emails.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Gmail search query (e.g., "from:example@gmail.com", "is:unread", "subject:meeting")',
        },
        maxResults: {
          type: 'number',
          description: 'Maximum number of emails to return (default: 10)',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'gmail_send',
    description: 'Send an email via the user\'s Gmail account. ALWAYS confirm with the user before sending. Use this when the user explicitly asks to send an email.',
    parameters: {
      type: 'object',
      properties: {
        to: {
          type: 'string',
          description: 'Recipient email address',
        },
        subject: {
          type: 'string',
          description: 'Email subject line',
        },
        html: {
          type: 'string',
          description: 'Email body in HTML format',
        },
        cc: {
          type: 'string',
          description: 'CC recipients (optional)',
        },
        bcc: {
          type: 'string',
          description: 'BCC recipients (optional)',
        },
      },
      required: ['to', 'subject', 'html'],
    },
  },
  {
    name: 'memory_store',
    description: 'Store a fact or information about the user for future reference. Use this to remember user preferences, important details, or context that should persist across conversations.',
    parameters: {
      type: 'object',
      properties: {
        key: {
          type: 'string',
          description: 'Unique identifier for this memory (e.g., "favorite_color", "work_schedule")',
        },
        value: {
          type: 'string',
          description: 'The information to remember',
        },
        metadata: {
          type: 'object',
          description: 'Optional metadata about this memory',
        },
      },
      required: ['key', 'value'],
    },
  },
  {
    name: 'memory_recall',
    description: 'Retrieve stored information about the user. Use this to recall facts, preferences, or context from previous conversations.',
    parameters: {
      type: 'object',
      properties: {
        key: {
          type: 'string',
          description: 'Specific memory key to retrieve (optional - if omitted, returns all memories)',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of memories to return (default: 50)',
        },
      },
    },
  },
];

export interface GeminiConfig {
  apiKey: string;
  systemPrompt: string;
}

export interface FunctionCall {
  name: string;
  args: Record<string, any>;
  id: string;
}

export type FunctionHandler = (call: FunctionCall) => Promise<any>;

export class GeminiService {
  private ws: WebSocket | null = null;
  private apiKey: string = '';
  private onAudioResponseHandler: ((audio: ArrayBuffer) => void) | null = null;
  private onTextResponseHandler: ((text: string) => void) | null = null;
  private onErrorHandler: ((error: Error) => void) | null = null;
  private functionHandler: FunctionHandler | null = null;

  /**
   * Connect to Gemini Multimodal Live API via WebSocket
   * @param config - Gemini configuration with API key and system prompt
   */
  async connect(config: GeminiConfig): Promise<void> {
    try {
      this.apiKey = config.apiKey;
      
      if (!config.apiKey || config.apiKey === 'your_gemini_api_key') {
        throw new Error('Invalid Gemini API key. Please set VITE_GEMINI_KEY in your .env file.');
      }
      
      // Connect to Gemini Multimodal Live API
      const url = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent?key=${config.apiKey}`;
      
      this.ws = new WebSocket(url);
      
      return new Promise((resolve, reject) => {
        if (!this.ws) {
          reject(new Error('WebSocket not initialized'));
          return;
        }

        // Add timeout
        const timeout = setTimeout(() => {
          reject(new Error('Connection timeout - check your API key and network'));
        }, 10000);

        this.ws.onopen = () => {
          clearTimeout(timeout);
          // Send setup message
          const setupMessage = {
            setup: {
              model: 'models/gemini-live-2.5-flash-preview',
              generation_config: {
                response_modalities: ['AUDIO'],
                speech_config: {
                  voice_config: {
                    prebuilt_voice_config: {
                      voice_name: 'Puck'
                    }
                  }
                }
              },
              system_instruction: {
                parts: [{ text: config.systemPrompt }]
              },
              tools: [
                { function_declarations: FUNCTION_DEFINITIONS }
              ]
            }
          };
          
          this.ws?.send(JSON.stringify(setupMessage));
          resolve();
        };

        this.ws.onerror = (error) => {
          clearTimeout(timeout);
          reject(new Error('Failed to connect to Gemini Live API. Check your API key and ensure the Gemini API is enabled in Google Cloud Console.'));
        };

        this.ws.onmessage = async (event) => {
          await this.handleMessage(event.data);
        };

        this.ws.onclose = (event) => {
          // WebSocket closed
          // Only show error if it was an unexpected close (not clean)
          if (!event.wasClean && this.onErrorHandler) {
            this.onErrorHandler(new Error(`Connection closed unexpectedly: ${event.reason || 'Unknown reason'}`));
          }
        };
      });
    } catch (error) {
      throw new Error(`Failed to connect to Gemini: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Handle incoming WebSocket messages
   */
  private async handleMessage(data: string | Blob): Promise<void> {
    try {
      // If data is a Blob, convert to text first
      let messageText: string;
      if (data instanceof Blob) {
        messageText = await data.text();
      } else {
        messageText = data;
      }

      const message = JSON.parse(messageText);
      
      // Handle setup complete
      if (message.setupComplete) {
        return;
      }

      // Handle tool calls (new format)
      if (message.toolCall?.functionCalls) {
        for (const functionCall of message.toolCall.functionCalls) {
          await this.handleFunctionCall({
            name: functionCall.name,
            args: functionCall.args || {},
            id: functionCall.id
          });
        }
      }

      // Handle server content
      if (message.serverContent) {
        const parts = message.serverContent.modelTurn?.parts || [];
        
        for (const part of parts) {
          // Handle audio response
          if (part.inlineData?.mimeType?.startsWith('audio/pcm')) {
            const audioData = this.base64ToArrayBuffer(part.inlineData.data);
            if (this.onAudioResponseHandler) {
              this.onAudioResponseHandler(audioData);
            }
          }
          
          // Handle text response
          if (part.text) {
            // Track conversation for automatic memory
            conversationMemory.addAssistantResponse(part.text);
            
            if (this.onTextResponseHandler) {
              this.onTextResponseHandler(part.text);
            }
          }
          
          // Handle function calls (old format - keeping for compatibility)
          if (part.functionCall) {
            await this.handleFunctionCall({
              name: part.functionCall.name,
              args: part.functionCall.args,
              id: part.functionCall.id || Date.now().toString()
            });
          }
        }
      }

      // Handle errors in server content
      if (message.serverContent?.modelTurn?.parts) {
        // Ignore code execution attempts
      }

      // Handle tool call cancellation (no action needed)

    } catch (error) {
      if (this.onErrorHandler) {
        this.onErrorHandler(error instanceof Error ? error : new Error('Unknown error'));
      }
    }
  }

  /**
   * Convert base64 to ArrayBuffer
   */
  private base64ToArrayBuffer(base64: string): ArrayBuffer {
    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes.buffer;
  }

  /**
   * Convert ArrayBuffer to base64
   */
  private arrayBufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  /**
   * Send audio data to Gemini
   * @param audioData - Audio data as ArrayBuffer (PCM16 format)
   */
  async sendAudio(audioData: ArrayBuffer): Promise<void> {
    if (!this.ws) {
      throw new Error('Not connected to Gemini - WebSocket not initialized');
    }
    
    if (this.ws.readyState === WebSocket.CONNECTING) {
      throw new Error('Still connecting to Gemini - please wait');
    }
    
    if (this.ws.readyState === WebSocket.CLOSING || this.ws.readyState === WebSocket.CLOSED) {
      throw new Error('Connection to Gemini was closed - please reconnect');
    }
    
    if (this.ws.readyState !== WebSocket.OPEN) {
      throw new Error(`Not connected to Gemini - WebSocket state: ${this.ws.readyState}`);
    }

    try {
      const base64Audio = this.arrayBufferToBase64(audioData);
      
      this.ws.send(JSON.stringify({
        realtimeInput: {
          mediaChunks: [{
            mimeType: 'audio/pcm',
            data: base64Audio
          }]
        }
      }));
    } catch (error) {
      if (this.onErrorHandler) {
        this.onErrorHandler(error instanceof Error ? error : new Error('Unknown error'));
      }
      throw error;
    }
  }

  /**
   * Send text message to Gemini
   * @param text - Text message to send
   */
  async sendText(text: string): Promise<void> {
    if (!this.ws) {
      throw new Error('Not connected to Gemini - WebSocket not initialized');
    }
    
    if (this.ws.readyState === WebSocket.CONNECTING) {
      throw new Error('Still connecting to Gemini - please wait');
    }
    
    if (this.ws.readyState === WebSocket.CLOSING || this.ws.readyState === WebSocket.CLOSED) {
      throw new Error('Connection to Gemini was closed - please reconnect');
    }
    
    if (this.ws.readyState !== WebSocket.OPEN) {
      throw new Error(`Not connected to Gemini - WebSocket state: ${this.ws.readyState}`);
    }

    try {
      this.ws.send(JSON.stringify({
        clientContent: {
          turns: [{
            role: 'user',
            parts: [{ text }]
          }],
          turnComplete: true
        }
      }));
    } catch (error) {
      if (this.onErrorHandler) {
        this.onErrorHandler(error instanceof Error ? error : new Error('Unknown error'));
      }
      throw error;
    }
  }

  /**
   * Send function result back to Gemini
   * @param callId - Function call ID
   * @param result - Function execution result
   */
  async sendFunctionResult(callId: string, result: any): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Not connected to Gemini');
    }

    try {
      const message = {
        toolResponse: {
          functionResponses: [{
            id: callId,
            response: result
          }]
        }
      };
      
      this.ws.send(JSON.stringify(message));
    } catch (error) {
      if (this.onErrorHandler) {
        this.onErrorHandler(error instanceof Error ? error : new Error('Unknown error'));
      }
      throw error;
    }
  }

  /**
   * Handle function call from Gemini
   * @param call - Function call details
   */
  private async handleFunctionCall(call: FunctionCall): Promise<void> {
    if (!this.functionHandler) {
      await this.sendFunctionResult(call.id, {
        error: 'No function handler registered',
      });
      return;
    }

    try {
      const result = await this.functionHandler(call);
      await this.sendFunctionResult(call.id, result);
    } catch (error) {
      const errorResult = {
        error: error instanceof Error ? error.message : 'Function execution failed',
      };
      await this.sendFunctionResult(call.id, errorResult);
    }
  }

  /**
   * Register function call handler
   * @param handler - Function to handle function calls
   */
  onFunctionCall(handler: FunctionHandler): void {
    this.functionHandler = handler;
  }

  /**
   * Register audio response handler
   * @param handler - Function to handle audio responses
   */
  onAudioResponse(handler: (audio: ArrayBuffer) => void): void {
    this.onAudioResponseHandler = handler;
  }

  /**
   * Register text response handler
   * @param handler - Function to handle text responses
   */
  onTextResponse(handler: (text: string) => void): void {
    this.onTextResponseHandler = handler;
  }

  /**
   * Register error handler
   * @param handler - Function to handle errors
   */
  onError(handler: (error: Error) => void): void {
    this.onErrorHandler = handler;
  }

  /**
   * Get message count for memory tracking
   */
  getMessageCount(): number {
    return 0; // Not tracked in streaming mode
  }

  /**
   * Disconnect from Gemini
   */
  disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  /**
   * Check if connected
   */
  isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }
}
