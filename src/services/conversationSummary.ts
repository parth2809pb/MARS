/**
 * Conversation Summary Service
 * Uses Gemini API to transcribe and summarize conversations
 */

import { GoogleGenerativeAI } from '@google/generative-ai';

interface ConversationSummaryResult {
  summary: string;
  keyPoints: string[];
  preferences: string[];
  facts: string[];
}

/**
 * Generate a comprehensive summary of the conversation
 * This uses Gemini to analyze the conversation context and create a meaningful summary
 */
export async function generateConversationSummary(
  conversationContext: string,
  geminiApiKey: string
): Promise<ConversationSummaryResult> {
  try {
    const genAI = new GoogleGenerativeAI(geminiApiKey);
    const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite-preview-09-2025' });

    const prompt = `You are analyzing a voice conversation between a user and an AI assistant named MARS. 
Based on the conversation context below, provide a comprehensive summary.

Conversation Context:
${conversationContext}

Please provide:
1. A brief summary (2-3 sentences) of what was discussed
2. Key points or topics covered
3. Any personal preferences mentioned by the user
4. Any personal facts or information shared by the user

Format your response as JSON:
{
  "summary": "Brief summary here",
  "keyPoints": ["point 1", "point 2", ...],
  "preferences": ["preference 1", "preference 2", ...],
  "facts": ["fact 1", "fact 2", ...]
}

If no preferences or facts were mentioned, use empty arrays.`;

    const result = await model.generateContent(prompt);
    const response = await result.response;
    const text = response.text();
    
    // Extract JSON from response (handle markdown code blocks)
    let jsonText = text;
    const jsonMatch = text.match(/```json\n([\s\S]*?)\n```/);
    if (jsonMatch) {
      jsonText = jsonMatch[1];
    } else {
      // Try to find JSON object in the text
      const objectMatch = text.match(/\{[\s\S]*\}/);
      if (objectMatch) {
        jsonText = objectMatch[0];
      }
    }

    const parsed = JSON.parse(jsonText);
    
    return {
      summary: parsed.summary || 'Conversation summary not available',
      keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints : [],
      preferences: Array.isArray(parsed.preferences) ? parsed.preferences : [],
      facts: Array.isArray(parsed.facts) ? parsed.facts : [],
    };
  } catch (error) {
    console.error('Failed to generate conversation summary:', error);
    
    // Return a basic summary based on the context
    return {
      summary: 'Had a conversation with MARS assistant',
      keyPoints: [],
      preferences: [],
      facts: [],
    };
  }
}
