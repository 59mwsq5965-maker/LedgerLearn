import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import { createChatCompletion } from '@/sdk/api-clients/OpenAIGPTChat';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatCompletionInput {
  messages: ChatMessage[];
  model?: string;
}

export interface ChatCompletionResponse {
  content: string;
  id: string;
  model: string;
  finishReason: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    reasoningTokens?: number;
  };
}

/**
 * Hook for OpenAI GPT Chat completions
 *
 * Used for:
 * - Generating step-by-step explanations for accounting problems (Premium feature)
 * - Providing detailed mistake analysis when users make incorrect placements
 * - Generating problem variations for retry mode (Premium feature)
 */
export function useOpenAIGPTChatMutation(): UseMutationResult<
  ChatCompletionResponse,
  Error,
  ChatCompletionInput
> {
  return useMutation({
    mutationFn: async (input: ChatCompletionInput): Promise<ChatCompletionResponse> => {
      if (!input.messages || input.messages.length === 0) {
        throw new Error('At least one message is required');
      }

      const invalidMessage = input.messages.find(
        (msg) => !msg.role || !msg.content || !['system', 'user', 'assistant'].includes(msg.role)
      );

      if (invalidMessage) {
        throw new Error('All messages must have valid role and content');
      }

      const response = await createChatCompletion({
        body: {
          model: input.model ?? 'MaaS_4.1',
          messages: input.messages,
        },
        headers: {
          'X-CREAO-API-NAME': 'OpenAIGPTChat',
          'X-CREAO-API-PATH': '/v1/ai/zWwyutGgvEGWwzSa/chat/completions',
          'X-CREAO-API-ID': '688a0b64dc79a2533460892c',
        },
      });

      if (response.error) {
        throw new Error(
          response.error && typeof response.error === 'object' && 'message' in response.error
            ? String(response.error.message)
            : 'Chat completion failed'
        );
      }

      if (!response.data) {
        throw new Error('No response data received from chat API');
      }

      const firstChoice = response.data.choices?.[0];
      if (!firstChoice) {
        throw new Error('No choices returned from chat API');
      }

      return {
        content: firstChoice.message.content,
        id: response.data.id,
        model: response.data.model,
        finishReason: firstChoice.finish_reason,
        usage: {
          promptTokens: response.data.usage.prompt_tokens,
          completionTokens: response.data.usage.completion_tokens,
          totalTokens: response.data.usage.total_tokens,
          reasoningTokens: response.data.usage.completion_tokens_details?.reasoning_tokens,
        },
      };
    },
  });
}
