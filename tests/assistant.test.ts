import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assistantQuestionSchema, errorSchema } from '@skycinema/contracts';
import { createApp } from '../services/core/src/app';
import type {
  AssistantModel,
  AssistantModelRequest,
} from '../services/core/src/modules/assistant/assistant.model';
import {
  interpretQuestion,
  redactPersonalData,
  type AssistantCatalog,
} from '../services/core/src/modules/assistant/assistant.service';
import { createGeminiModel } from '../services/core/src/modules/assistant/gemini-model';

const movieId = '00000000-0000-4000-8000-000000000301';
const otherMovieId = '00000000-0000-4000-8000-000000000306';
const cinemaId = '00000000-0000-4000-8000-000000000402';
const now = new Date('2026-12-22T18:30:00Z');

const catalog: AssistantCatalog = {
  movies: [
    {
      id: movieId,
      title: 'Mùa Hoa Đá',
      ageRating: 'T13',
      releaseState: 'now-showing',
      description: 'Mùa hoa nở.',
      genres: [],
    },
    {
      id: otherMovieId,
      title: 'Gió Đầu Mùa',
      ageRating: 'P',
      releaseState: 'now-showing',
      description: 'Cánh diều.',
      genres: [],
    },
  ],
  cinemas: [{ id: cinemaId, name: 'SkyCinema Hải Châu' }],
};

const modelAnswer = {
  kind: 'schedule',
  movie: 'M1',
  cinema: 'C1',
  date: '2026-12-24',
  timeSlot: 'evening',
  format: 'none',
  picks: [],
};

function fakeModel(answer: unknown) {
  const generateJson = vi.fn(async (_request: AssistantModelRequest) => answer);
  return { generateJson } satisfies AssistantModel;
}

const ask = (question: string, history: string[] = []) => ({
  question,
  history,
});

describe('assistant contract', () => {
  it('trims the question and rejects empty, long or unknown input', () => {
    expect(assistantQuestionSchema.parse({ question: '  Hi  ' })).toEqual(
      ask('Hi'),
    );
    for (const body of [
      { question: '   ' },
      { question: 'a'.repeat(201) },
      { question: 'Hi', history: ['1', '2', '3', '4'] },
      { question: 'Hi', userId: 'x' },
    ]) {
      expect(assistantQuestionSchema.safeParse(body).success).toBe(false);
    }
  });
});

describe('assistant interpretation', () => {
  it('maps catalogue references back to real ids', async () => {
    const intent = await interpretQuestion(
      fakeModel(modelAnswer),
      catalog,
      ask('mùa hoa đá tối thứ 5 ở hải châu'),
      now,
    );
    expect(intent).toEqual({
      kind: 'schedule',
      movieId,
      cinemaId,
      date: '2026-12-24',
      timeSlot: 'evening',
      format: null,
      movieIds: [],
    });
  });

  it('drops references and dates that do not exist', async () => {
    const intent = await interpretQuestion(
      fakeModel({
        ...modelAnswer,
        kind: 'recommend',
        movie: 'M99',
        cinema: 'M1',
        date: '2026-02-31',
        picks: ['M2', 'M2', 'M7', 'none', 'M1'],
      }),
      catalog,
      ask('gợi ý phim'),
      now,
    );
    expect(intent).toMatchObject({
      movieId: null,
      cinemaId: null,
      date: null,
      movieIds: [otherMovieId, movieId],
    });
  });

  it('sends the Vietnam date and never sends personal data', async () => {
    const model = fakeModel(modelAnswer);
    await interpretQuestion(
      model,
      catalog,
      ask('Gửi lịch tối nay tới an@example.com', ['Số tôi là 0912 345 678']),
      now,
    );
    const sent = model.generateJson.mock.calls[0]?.[0];
    expect(sent?.instructions).toContain('"today":"2026-12-23"');
    expect(sent?.instructions).not.toContain(movieId);
    expect(JSON.parse(sent?.input ?? '')).toEqual({
      previousQuestions: ['Số tôi là [số điện thoại]'],
      question: 'Gửi lịch tối nay tới [email]',
    });
  });

  it('keeps dates and prices when redacting', () => {
    expect(redactPersonalData('ngày 24/12/2026 giá 95.000 đ lúc 19:30')).toBe(
      'ngày 24/12/2026 giá 95.000 đ lúc 19:30',
    );
    expect(redactPersonalData('+84912345678, vé SKC-AB12-CD')).toBe(
      '[số điện thoại], vé [mã vé]',
    );
  });

  it('rejects an answer outside the schema', async () => {
    await expect(
      interpretQuestion(
        fakeModel({ ...modelAnswer, kind: 'delete-movie' }),
        catalog,
        ask('x'),
        now,
      ),
    ).rejects.toMatchObject({ reason: 'schema_mismatch' });
  });
});

describe('Gemini adapter', () => {
  let server: Server | undefined;

  afterEach(async () => {
    server?.closeAllConnections();
    await new Promise((resolve) =>
      server ? server.close(resolve) : resolve(null),
    );
    server = undefined;
  });

  async function startServer(
    status: number,
    payload: unknown,
    onRequest?: (headers: unknown, body: string) => void,
    busyTimes = 0,
  ) {
    let remainingBusy = busyTimes;
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        onRequest?.(req.headers, body);
        if (remainingBusy > 0) {
          remainingBusy -= 1;
          res.writeHead(503).end('{}');
          return;
        }
        if (payload === undefined) return;
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(payload));
      });
    });
    await new Promise<void>((resolve) =>
      server?.listen(0, '127.0.0.1', resolve),
    );
    const { port } = server.address() as AddressInfo;
    return createGeminiModel({
      apiKey: 'test-key',
      model: 'test-model',
      url: `http://127.0.0.1:${port}`,
      timeoutMs: 300,
    });
  }

  const input = { instructions: 'i', input: 'q', schema: { type: 'object' } };
  const completed = (text: string) => ({
    status: 'completed',
    steps: [
      { type: 'thought', signature: 'x' },
      { type: 'model_output', content: [{ type: 'text', text }] },
    ],
  });

  it('asks for structured output without storing the request', async () => {
    const onRequest = vi.fn();
    const model = await startServer(200, completed('{"ok":true}'), onRequest);
    await expect(model.generateJson(input)).resolves.toEqual({ ok: true });
    const [headers, body] = onRequest.mock.calls[0] ?? [];
    expect(headers).toMatchObject({ 'x-goog-api-key': 'test-key' });
    expect(JSON.parse(body)).toMatchObject({
      model: 'test-model',
      system_instruction: 'i',
      input: 'q',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: input.schema,
      },
    });
  });

  it.each([
    ['quota', 429, { error: {} }, 'http_429'],
    ['invalid key', 400, [{ error: {} }], 'http_400'],
    ['broken JSON', 200, completed('{"ok":'), 'invalid_json'],
    ['unknown shape', 200, { hello: 1 }, 'invalid_response'],
    ['cut off', 200, { status: 'incomplete', steps: [] }, 'incomplete'],
    ['timeout', 200, undefined, 'timeout'],
  ])('reports %s as a model error', async (_name, status, payload, reason) => {
    const model = await startServer(status, payload);
    await expect(model.generateJson(input)).rejects.toMatchObject({ reason });
  });

  it('retries once when Gemini is overloaded', async () => {
    const onRequest = vi.fn();
    const model = await startServer(
      200,
      completed('{"ok":true}'),
      onRequest,
      1,
    );
    await expect(model.generateJson(input)).resolves.toEqual({ ok: true });
    expect(onRequest).toHaveBeenCalledTimes(2);
  });

  it.each([
    [503, 2],
    [429, 1],
  ])('stops after HTTP %i with %i request(s)', async (status, requests) => {
    const onRequest = vi.fn();
    const model = await startServer(status, {}, onRequest);
    await expect(model.generateJson(input)).rejects.toMatchObject({
      reason: `http_${status}`,
    });
    expect(onRequest).toHaveBeenCalledTimes(requests);
  });

  it('reports a network failure', async () => {
    const model = createGeminiModel({
      apiKey: 'k',
      model: 'm',
      url: 'http://127.0.0.1:1',
    });
    await expect(model.generateJson(input)).rejects.toMatchObject({
      reason: 'network',
    });
  });
});

describe('POST /api/v1/assistant/intents', () => {
  const path = '/api/v1/assistant/intents';

  it('rejects invalid questions', async () => {
    const app = createApp({ assistantModel: null });
    const response = await request(app)
      .post(path)
      .send({ question: '' })
      .expect(400);
    expect(errorSchema.parse(response.body).error.code).toBe(
      'VALIDATION_ERROR',
    );
  });

  it('answers 503 when no key is configured', async () => {
    const app = createApp({ assistantModel: null });
    const response = await request(app)
      .post(path)
      .send({ question: 'Phim gì hay?' })
      .expect(503);
    expect(errorSchema.parse(response.body).error.code).toBe(
      'ASSISTANT_UNAVAILABLE',
    );
  });

  it('limits each address to 10 questions a minute', async () => {
    const app = createApp({ assistantModel: null });
    for (let index = 0; index < 10; index += 1) {
      await request(app).post(path).send({ question: 'x' }).expect(503);
    }
    await request(app).post(path).send({ question: 'x' }).expect(429);
  });

  it('is published in Swagger', async () => {
    const response = await request(createApp())
      .get('/openapi.json')
      .expect(200);
    expect(response.body.paths[path].post.responses['503']).toBeDefined();
  });
});
