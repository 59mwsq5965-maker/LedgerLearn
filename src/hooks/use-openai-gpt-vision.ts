import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import { postV1AiZWwyutGgvEgWwzSaChatCompletions } from '@/sdk/api-clients/OpenAIGPTVision';

export interface VisionAnalysisInput {
  imageUrl: string;
  prompt: string;
  stream?: boolean;
}

export interface VisionAnalysisResponse {
  content: string;
  id: string;
  model: string;
  finishReason: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

/**
 * Hook for analyzing images with GPT Vision API
 *
 * Used for:
 * - Extracting accounting questions from uploaded PDF images
 * - OCR and analysis of accounting problems
 * - Detecting question type (journal entry, T-account, financial statement sorting)
 */
export function useOpenAIGPTVisionMutation(): UseMutationResult<
  VisionAnalysisResponse,
  Error,
  VisionAnalysisInput
> {
  return useMutation({
    mutationFn: async (input: VisionAnalysisInput): Promise<VisionAnalysisResponse> => {
      if (!input.imageUrl) {
        throw new Error('Image URL is required');
      }

      if (!input.prompt) {
        throw new Error('Prompt text is required');
      }

      const response = await postV1AiZWwyutGgvEgWwzSaChatCompletions({
        body: {
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: input.prompt,
                },
                {
                  type: 'image_url',
                  image_url: {
                    url: input.imageUrl,
                  },
                },
              ],
            },
          ],
          stream: input.stream ?? false,
        },
        headers: {
          'X-CREAO-API-NAME': 'OpenAIGPTVision',
          'X-CREAO-API-PATH': '/v1/ai/zWwyutGgvEGWwzSa/chat/completions',
          'X-CREAO-API-ID': '68a5655cdeb2a0b2f64c013d',
        },
      });

      if (response.error) {
        throw new Error(
          response.error && typeof response.error === 'object' && 'message' in response.error
            ? String(response.error.message)
            : 'Vision analysis failed'
        );
      }

      if (!response.data) {
        throw new Error('No response data received from vision API');
      }

      const firstChoice = response.data.choices?.[0];
      if (!firstChoice) {
        throw new Error('No choices returned from vision API');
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
        },
      };
    },
  });
}
