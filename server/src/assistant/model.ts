import { z } from 'zod';
import { AppError } from '../errors.ts';

export interface Ask<T extends z.ZodType> {
  model: string;
  instructions: string;
  text: string;
  /** Notes with the right answer, to follow. */
  examples?: [string, z.input<T>][];
  /** The shape of the answer: the model is held to it, and the answer is checked again. */
  answer: T;
}

export interface Model {
  /** Models on the laptop. Throws when the language model is off. */
  installed(): Promise<string[]>;
  /** Loads a model ahead of its first question. */
  wake(model: string): Promise<void>;
  ask<T extends z.ZodType>(question: Ask<T>): Promise<z.infer<T>>;
}

const off = () => new AppError('assistant_unavailable', 'The assistant is not available right now');
const LOAD_AND_ANSWER_MS = 60_000;

const tagList = z.object({
  models: z.array(z.object({ name: z.string(), remote_host: z.string().optional(), remote_model: z.string().optional() })),
});
const chat = z.object({ message: z.object({ content: z.string() }) });

/** Talks to Ollama. The only file that knows which program runs the language model. */
export function createModel(url: string, request: typeof fetch = fetch): Model {
  async function call(path: string, ms: number, body?: object): Promise<unknown> {
    try {
      const response = await request(url + path, {
        method: body ? 'POST' : 'GET',
        headers: { 'content-type': 'application/json' },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(ms),
      });
      if (!response.ok) throw off();
      return await response.json();
    } catch {
      throw off();
    }
  }

  return {
    async installed() {
      const found = tagList.safeParse(await call('/api/tags', 3000));
      if (!found.success) throw off();
      // Ollama can also list models that run on its own servers; those are never used.
      return found.data.models
        .filter((m) => !m.remote_host && !m.remote_model && !/[:-]cloud$/.test(m.name))
        .map((m) => m.name)
        .sort();
    },

    async wake(model) {
      await call('/api/generate', LOAD_AND_ANSWER_MS, { model, stream: false });
    },

    async ask({ model, instructions, examples = [], text, answer }) {
      const reply = chat.safeParse(
        await call('/api/chat', LOAD_AND_ANSWER_MS, {
          model,
          messages: [
            { role: 'system', content: instructions },
            // Checked first, which also puts the fields in order: the model cannot go back to one it passed.
            ...examples.flatMap(([note, right]) => [
              { role: 'user', content: note },
              { role: 'assistant', content: JSON.stringify(answer.parse(right)) },
            ]),
            { role: 'user', content: text },
          ],
          stream: false,
          think: false,
          format: z.toJSONSchema(answer),
          options: { temperature: 0, num_predict: 1000 },
        }),
      );
      if (!reply.success) throw off();
      let content: unknown;
      try {
        content = JSON.parse(reply.data.message.content);
      } catch {
        content = undefined;
      }
      const checked = answer.safeParse(content);
      if (!checked.success) throw new AppError('invalid_input', 'I did not understand that. Try saying it another way.');
      return checked.data;
    },
  };
}
