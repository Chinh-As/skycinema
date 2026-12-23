import { z } from 'zod';
import { AssistantModelError, type AssistantModel } from './assistant.model';

const GEMINI_URL =
  'https://generativelanguage.googleapis.com/v1beta/interactions';
const REQUEST_TIMEOUT_MS = 8000;
const MAX_OUTPUT_TOKENS = 1024;
const OVERLOADED = 503;

const interactionSchema = z.object({
  status: z.string(),
  steps: z.array(
    z.object({
      type: z.string(),
      content: z
        .array(z.object({ type: z.string(), text: z.string().optional() }))
        .optional(),
    }),
  ),
});

function outputText(payload: unknown) {
  const interaction = interactionSchema.safeParse(payload);
  if (!interaction.success) throw new AssistantModelError('invalid_response');
  const { status, steps } = interaction.data;
  if (status !== 'completed') throw new AssistantModelError(status);
  return steps
    .filter((step) => step.type === 'model_output')
    .flatMap((step) => step.content ?? [])
    .map((content) => (content.type === 'text' ? (content.text ?? '') : ''))
    .join('');
}

export function createGeminiModel({
  apiKey,
  model,
  url = GEMINI_URL,
  timeoutMs = REQUEST_TIMEOUT_MS,
}: {
  apiKey: string;
  model: string;
  url?: string;
  timeoutMs?: number;
}): AssistantModel {
  return {
    async generateJson({ instructions, input, schema }) {
      try {
        const request = {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            model,
            system_instruction: instructions,
            input,
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema,
            },
            generation_config: {
              thinking_level: 'minimal',
              max_output_tokens: MAX_OUTPUT_TOKENS,
            },
          }),
          signal: AbortSignal.timeout(timeoutMs),
        };
        let response = await fetch(url, request);
        if (response.status === OVERLOADED) {
          response = await fetch(url, request);
        }
        if (!response.ok) {
          throw new AssistantModelError(`http_${response.status}`);
        }
        return JSON.parse(outputText(await response.json()));
      } catch (error) {
        if (error instanceof AssistantModelError) throw error;
        if (error instanceof SyntaxError) {
          throw new AssistantModelError('invalid_json');
        }
        throw new AssistantModelError(
          error instanceof Error && error.name === 'TimeoutError'
            ? 'timeout'
            : 'network',
        );
      }
    },
  };
}
