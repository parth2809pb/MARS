/**
 * Automatic Conversation Memory System
 * Stores conversation summaries directly to database without function calls
 */

import { supabase } from '@/lib/supabase';
import { generateConversationSummary } from './conversationSummary';

interface ConversationTurn {
  timestamp: Date;
  userMessage?: string;
  assistantResponse?: string;
}

class ConversationMemoryManager {
  private conversation: ConversationTurn[] = [];
  private userId?: string;
  private accessToken?: string;
  private geminiApiKey?: string;
  private lastMemoryExtraction = Date.now();
  private readonly EXTRACTION_INTERVAL = 5 * 60 * 1000; // 5 minutes
  private readonly MIN_TURNS_FOR_EXTRACTION = 10;

  initialize(userId?: string, geminiApiKey?: string, accessToken?: string) {
    if (userId) {
      this.userId = userId;
    }
    if (geminiApiKey) {
      this.geminiApiKey = geminiApiKey;
    }
    if (accessToken) {
      this.accessToken = accessToken;
    }
  }

  addUserMessage(message: string) {
    this.conversation.push({
      timestamp: new Date(),
      userMessage: message,
    });
    this.checkForMemoryExtraction();
  }

  addAssistantResponse(response: string) {
    const lastTurn = this.conversation[this.conversation.length - 1];
    if (lastTurn && !lastTurn.assistantResponse) {
      lastTurn.assistantResponse = response;
    } else {
      this.conversation.push({
        timestamp: new Date(),
        assistantResponse: response,
      });
    }
    this.checkForMemoryExtraction();
  }

  private async checkForMemoryExtraction() {
    const now = Date.now();
    const shouldExtract = 
      now - this.lastMemoryExtraction > this.EXTRACTION_INTERVAL ||
      this.conversation.length >= this.MIN_TURNS_FOR_EXTRACTION;

    if (shouldExtract && this.conversation.length > 0) {
      await this.extractAndStoreMemories();
    }
  }

  private async extractAndStoreMemories() {
    if (!this.userId || this.conversation.length === 0) return;

    try {
      const conversationText = this.buildConversationText();
      const memories = this.extractKeyInformation(conversationText);
      
      // Store conversation summary directly to database
      const timestamp = new Date().toISOString();
      await this.storeMemoryDirect({
        key: `conversation_${timestamp}`,
        value: {
          summary: this.generateSummary(conversationText),
          timestamp,
          turnCount: this.conversation.length,
          fullConversation: conversationText.substring(0, 5000) // Limit size
        },
        metadata: { 
          type: 'conversation_summary',
          auto_extracted: true
        }
      });

      // Store extracted key information
      for (const memory of memories) {
        await this.storeMemoryDirect(memory);
      }

      console.log(`✅ Stored ${memories.length + 1} memories from conversation`);
      
      // Reset conversation buffer
      this.conversation = [];
      this.lastMemoryExtraction = Date.now();
      
    } catch (error) {
      console.error('Failed to extract memories:', error);
    }
  }

  private buildConversationText(): string {
    return this.conversation
      .map(turn => {
        let text = '';
        if (turn.userMessage) text += `User: ${turn.userMessage}\n`;
        if (turn.assistantResponse) text += `Assistant: ${turn.assistantResponse}\n`;
        return text;
      })
      .join('\n');
  }

  private extractKeyInformation(conversationText: string): Array<{key: string, value: any, metadata?: any}> {
    const memories: Array<{key: string, value: any, metadata?: any}> = [];
    
    // Extract function call patterns (what user asked for)
    const functionCallPattern = /User requested: (\w+)\((.*?)\)/g;
    let match;
    const userActivities: string[] = [];
    
    while ((match = functionCallPattern.exec(conversationText)) !== null) {
      const functionName = match[1];
      const args = match[2];
      
      // Store meaningful activities
      if (functionName === 'spotify_control') {
        try {
          const argsObj = JSON.parse(args);
          if (argsObj.action === 'search' && argsObj.query) {
            userActivities.push(`Searched for music: ${argsObj.query}`);
          }
        } catch (e) {
          // Ignore parse errors
        }
      } else if (functionName === 'web_search') {
        try {
          const argsObj = JSON.parse(args);
          if (argsObj.query) {
            userActivities.push(`Searched web for: ${argsObj.query}`);
          }
        } catch (e) {
          // Ignore
        }
      } else if (functionName === 'calendar_list') {
        userActivities.push('Checked calendar');
      } else if (functionName === 'get_weather') {
        userActivities.push('Checked weather');
      }
    }
    
    // Store user activities as a single memory
    if (userActivities.length > 0) {
      const key = `activities_${Date.now()}`;
      memories.push({
        key,
        value: { 
          activities: userActivities,
          extracted_at: new Date().toISOString() 
        },
        metadata: { type: 'user_activities', auto_extracted: true }
      });
    }
    
    // Extract personal preferences from any text responses
    const preferencePatterns = [
      /(?:my favorite|i like|i love|i prefer|i enjoy)\s+([^.!?\n]{3,100})/gi,
      /(?:my name is|call me|i'm called)\s+([^.!?\n]{3,50})/gi,
    ];

    preferencePatterns.forEach(pattern => {
      const matches = conversationText.match(pattern);
      if (matches) {
        matches.forEach(match => {
          const cleaned = match.trim();
          if (cleaned.length > 10 && cleaned.length < 200) {
            const key = `preference_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            memories.push({
              key,
              value: { text: cleaned, extracted_at: new Date().toISOString() },
              metadata: { type: 'preference', auto_extracted: true }
            });
          }
        });
      }
    });

    // Extract important facts
    const factPatterns = [
      /(?:i work at|my job is|i'm employed by|i work as)\s+([^.!?\n]{3,100})/gi,
      /(?:i live in|i'm from|my location is|i'm based in)\s+([^.!?\n]{3,100})/gi,
      /(?:my birthday is|i was born|my age is)\s+([^.!?\n]{3,100})/gi,
    ];

    factPatterns.forEach(pattern => {
      const matches = conversationText.match(pattern);
      if (matches) {
        matches.forEach(match => {
          const cleaned = match.trim();
          if (cleaned.length > 10 && cleaned.length < 200) {
            const key = `fact_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            memories.push({
              key,
              value: { text: cleaned, extracted_at: new Date().toISOString() },
              metadata: { type: 'personal_fact', auto_extracted: true }
            });
          }
        });
      }
    });

    return memories;
  }

  private generateSummary(conversationText: string): string {
    const lines = conversationText.split('\n').filter(line => line.trim());
    
    // Extract key activities from function calls
    const activities: string[] = [];
    lines.forEach(line => {
      if (line.includes('User requested:')) {
        const match = line.match(/User requested: (\w+)/);
        if (match) activities.push(match[1]);
      }
    });
    
    const activitySummary = activities.length > 0 
      ? `Activities: ${activities.join(', ')}. ` 
      : '';
    
    if (lines.length <= 10) {
      return activitySummary + conversationText;
    }
    
    // For longer conversations, show start, middle sample, and end
    const start = lines.slice(0, 3).join('\n');
    const end = lines.slice(-3).join('\n');
    return `${activitySummary}${start}\n... [${lines.length - 6} more exchanges] ...\n${end}`;
  }

  /**
   * Store memory directly to database (bypassing function call system)
   */
  private async storeMemoryDirect(params: {
    key: string;
    value: any;
    metadata?: any;
  }): Promise<void> {
    if (!this.userId) {
      console.warn('Cannot store memory: no user ID');
      return;
    }

    if (!this.accessToken) {
      console.warn('Cannot store memory: no access token');
      return;
    }

    try {
      // Add timeout to prevent hanging (10 seconds should be enough with proper auth)
      const timeoutPromise = new Promise<never>((_, reject) => 
        setTimeout(() => reject(new Error('Database timeout after 10 seconds')), 10000)
      );
      
      // Make direct HTTP request to Supabase REST API to avoid client issues
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
      
      const memoryData = {
        user_id: this.userId,
        key: params.key,
        value: typeof params.value === 'object' ? params.value : { data: params.value },
        metadata: params.metadata || {},
        updated_at: new Date().toISOString(),
      };
      
      const storePromise = fetch(`${supabaseUrl}/rest/v1/memories`, {
        method: 'POST',
        headers: {
          'apikey': supabaseAnonKey,
          'Authorization': `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json',
          'Prefer': 'resolution=merge-duplicates'
        },
        body: JSON.stringify(memoryData)
      }).then(async (response) => {
        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`HTTP ${response.status}: ${errorText}`);
        }
        return { error: null };
      });

      const { error } = await Promise.race([storePromise, timeoutPromise]);

      if (error) {
        throw error;
      }
    } catch (error) {
      console.error('Failed to store memory:', params.key);
      throw error;
    }
  }

  // Force memory extraction (called when conversation ends)
  async endConversation() {
    if (this.conversation.length > 0) {
      await this.extractAndStoreMemoriesWithAI();
    }
  }

  /**
   * Extract and store memories using AI summarization
   */
  private async extractAndStoreMemoriesWithAI() {
    if (!this.userId || this.conversation.length === 0) return;

    try {
      const conversationText = this.buildConversationText();
      
      // Use AI to generate comprehensive summary if API key available
      if (this.geminiApiKey && conversationText.length > 50) {
        const aiSummary = await generateConversationSummary(
          conversationText,
          this.geminiApiKey
        );
        
        // Store AI-generated summary
        const timestamp = new Date().toISOString();
        await this.storeMemoryDirect({
          key: `conversation_ai_${timestamp}`,
          value: {
            summary: aiSummary.summary,
            keyPoints: aiSummary.keyPoints,
            timestamp,
            turnCount: this.conversation.length,
            aiGenerated: true
          },
          metadata: { 
            type: 'conversation_summary',
            ai_generated: true
          }
        });

        // Store preferences as individual memories
        for (const preference of aiSummary.preferences) {
          await this.storeMemoryDirect({
            key: `preference_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            value: { text: preference, extracted_at: timestamp },
            metadata: { type: 'preference', ai_extracted: true }
          });
        }

        // Store facts as individual memories
        for (const fact of aiSummary.facts) {
          await this.storeMemoryDirect({
            key: `fact_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            value: { text: fact, extracted_at: timestamp },
            metadata: { type: 'personal_fact', ai_extracted: true }
          });
        }
      } else {
        // Fallback to pattern-based extraction
        await this.extractAndStoreMemories();
      }
      
      // Reset conversation buffer
      this.conversation = [];
      this.lastMemoryExtraction = Date.now();
      
    } catch (error) {
      console.error('Failed to extract memories with AI:', error);
      // Fallback to pattern-based extraction
      try {
        await this.extractAndStoreMemories();
      } catch (fallbackError) {
        console.error('Fallback extraction also failed:', fallbackError);
      }
    }
  }

  // Clear conversation buffer
  clearConversation() {
    this.conversation = [];
  }
}

// Global instance
export const conversationMemory = new ConversationMemoryManager();
