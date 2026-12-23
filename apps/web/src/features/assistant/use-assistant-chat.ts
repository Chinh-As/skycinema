import { ASSISTANT_HISTORY_MAX } from '@skycinema/contracts';
import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { demoResponse } from '../../lib/demo-response';
import {
  QUESTION_MAX_LENGTH,
  type AssistantAnswer,
  type ChatEntry,
  type ChatMessage,
  type ChatStatus,
} from './types';

export const ASSISTANT_DEMO_STATES = ['loading', 'error'] as const;
export type AssistantDemoState = (typeof ASSISTANT_DEMO_STATES)[number];

type AskVariables = {
  question: string;
  history: string[];
  signal: AbortSignal;
};

const EMPTY_ANSWER: AssistantAnswer = {
  source: null,
  segments: [],
  movies: [],
  links: [],
  suggestions: [],
};

export function useAssistantChat(demoState: AssistantDemoState | null) {
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const lastId = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const mutation = useMutation({
    mutationKey: ['assistant', 'ask'],
    mutationFn: async ({ question, history, signal }: AskVariables) => {
      if (demoState) return demoResponse(demoState, EMPTY_ANSWER);
      const { assistantApi } = await import('./assistant-api');
      return assistantApi.ask(question, { history, signal });
    },
  });

  const push = (message: ChatMessage) => {
    lastId.current += 1;
    const id = lastId.current;
    setEntries((previous) => [...previous, { ...message, id }]);
  };

  const run = (question: string, history: string[]) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    mutation.mutate(
      { question, history, signal: controller.signal },
      {
        onSuccess: (answer) => {
          if (controllerRef.current !== controller) return;
          controllerRef.current = null;
          push({ role: 'assistant', answer });
        },
      },
    );
  };

  const send = (input: string) => {
    const question = input.trim().slice(0, QUESTION_MAX_LENGTH);
    if (!question || mutation.isPending) return false;
    const history = entries
      .flatMap((entry) => (entry.role === 'user' ? [entry.text] : []))
      .slice(-ASSISTANT_HISTORY_MAX);
    push({ role: 'user', text: question });
    run(question, history);
    return true;
  };

  const retry = () => {
    if (!mutation.variables || !mutation.isError) return;
    run(mutation.variables.question, mutation.variables.history);
  };

  const cancel = () => {
    if (!mutation.isPending) return;
    controllerRef.current?.abort();
    controllerRef.current = null;
    mutation.reset();
    push({ role: 'notice', text: 'Đã dừng câu trả lời.' });
  };

  const status: ChatStatus = mutation.isPending
    ? 'pending'
    : mutation.isError
      ? 'error'
      : 'idle';

  return { entries, status, send, retry, cancel };
}

export type AssistantChat = ReturnType<typeof useAssistantChat>;
