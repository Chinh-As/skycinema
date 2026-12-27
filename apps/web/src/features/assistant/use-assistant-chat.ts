import {
  ASSISTANT_TURN_REPLY_MAX,
  type AssistantTurn,
} from '@skycinema/contracts';
import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { demoResponse } from '../../lib/demo-response';
import {
  QUESTION_MAX_LENGTH,
  type AnswerSegment,
  type AssistantAnswer,
  type ChatEntry,
  type ChatMessage,
  type ChatStatus,
  type Viewing,
} from './types';

export const ASSISTANT_DEMO_STATES = ['loading', 'error'] as const;
export type AssistantDemoState = (typeof ASSISTANT_DEMO_STATES)[number];

type AskVariables = {
  question: string;
  conversation: AssistantTurn[];
  viewing: Viewing;
  signal: AbortSignal;
};

const REMEMBERED_TURNS = 10;
const NOTHING_VIEWED: Viewing = { movieId: null, showtimeId: null };

const EMPTY_ANSWER: AssistantAnswer = {
  source: null,
  language: 'vi',
  lead: [],
  segments: [],
  movies: [],
  links: [],
  suggestions: [],
};

function describeAnswer({ lead, segments, movies }: AssistantAnswer) {
  const join = (part: AnswerSegment[]) => part.map(({ text }) => text).join('');
  const titles = movies.map((movie) => movie.title).join(', ');
  return [join(lead), titles && `[Phim đang hiện: ${titles}]`, join(segments)]
    .filter(Boolean)
    .join(' ')
    .slice(0, ASSISTANT_TURN_REPLY_MAX)
    .trim();
}

export function toConversation(entries: ChatEntry[]): AssistantTurn[] {
  const turns: AssistantTurn[] = [];
  for (const entry of entries) {
    if (entry.role === 'user') {
      turns.push({ question: entry.text, reply: '' });
      continue;
    }
    const turn = turns.at(-1);
    if (turn && entry.role === 'assistant') {
      turn.reply = describeAnswer(entry.answer);
    }
  }
  return turns.slice(-REMEMBERED_TURNS);
}

export function useAssistantChat(
  demoState: AssistantDemoState | null,
  viewing: Viewing = NOTHING_VIEWED,
) {
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const lastId = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const mutation = useMutation({
    mutationKey: ['assistant', 'ask'],
    mutationFn: async ({
      question,
      conversation,
      viewing: viewed,
      signal,
    }: AskVariables) => {
      if (demoState) return demoResponse(demoState, EMPTY_ANSWER);
      const { assistantApi } = await import('./assistant-api');
      return assistantApi.ask(question, {
        conversation,
        viewing: viewed,
        signal,
      });
    },
  });

  const push = (message: ChatMessage) => {
    lastId.current += 1;
    const id = lastId.current;
    setEntries((previous) => [...previous, { ...message, id }]);
  };

  const run = (
    question: string,
    conversation: AssistantTurn[],
    viewed: Viewing,
  ) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    mutation.mutate(
      {
        question,
        conversation,
        viewing: viewed,
        signal: controller.signal,
      },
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
    const conversation = toConversation(entries);
    push({ role: 'user', text: question });
    run(question, conversation, viewing);
    return true;
  };

  const retry = () => {
    if (!mutation.variables || !mutation.isError) return;
    const { question, conversation, viewing: viewed } = mutation.variables;
    run(question, conversation, viewed);
  };

  const cancel = () => {
    if (!mutation.isPending) return;
    controllerRef.current?.abort();
    controllerRef.current = null;
    mutation.reset();
    push({ role: 'notice', text: 'Đã dừng câu trả lời.' });
  };

  const clear = () => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    mutation.reset();
    setEntries([]);
  };

  const status: ChatStatus = mutation.isPending
    ? 'pending'
    : mutation.isError
      ? 'error'
      : 'idle';

  return { entries, status, send, retry, cancel, clear };
}

export type AssistantChat = ReturnType<typeof useAssistantChat>;
