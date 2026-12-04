export type ProviderName = 'ollama' | 'gemini' | 'anthropic' | 'compatible-local';

export type ProviderConfig = {
  kind: ProviderName;
  model: string;
  localOrigin?: string;
};

export type GenerationRequest = {
  instructions: string;
  data: string;
  schema: Record<string, unknown>;
  outputTokens: number;
  reasoning?: boolean;
  sourceText?: boolean;
  variation?: boolean;
  signal: AbortSignal;
};

export type Generation = {
  model: string;
  output: unknown;
  inputTokens: number | null;
  outputTokens: number | null;
  durationMs: number;
  stopReason?: 'stop' | 'length';
};

type Json = Record<string, unknown>;

function object(value: unknown): Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Json : {};
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function tokens(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function localOrigin(input: string): string {
  const url = new URL(input);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('The local inference endpoint must be a bare HTTP loopback origin.');
  }
  return url.origin;
}

export function createHttpProvider(config: ProviderConfig) {
  if (!['ollama', 'gemini', 'anthropic', 'compatible-local'].includes(config.kind)
    || !/^[a-zA-Z0-9][a-zA-Z0-9.:_/-]{0,179}$/.test(config.model)
    || config.model.split('/').some(part => part === '..')) {
    throw new Error('Choose a supported provider and an explicit model identifier.');
  }
  const { kind, model } = config;
  const local = kind === 'ollama' || kind === 'compatible-local';
  const base = local ? localOrigin(config.localOrigin ?? (kind === 'ollama' ? 'http://127.0.0.1:11434' : 'http://127.0.0.1:8080')) : '';
  const token = kind === 'gemini' ? process.env.GEMINI_API_KEY : kind === 'anthropic' ? process.env.ANTHROPIC_API_KEY : undefined;
  if (!local && !token) throw new Error('Configure server-side credentials for the approved provider.');

  return {
    kind,
    model,
    local,
    async generate(request: GenerationRequest): Promise<Generation> {
      request.signal.throwIfAborted();
      const standard = [
        { role: 'system', content: request.instructions },
        { role: 'user', content: request.data },
      ];
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      let endpoint: string;
      let body: Json;
      switch (kind) {
        case 'ollama':
          endpoint = base + '/api/chat';
          body = { model, messages: standard, stream: false, think: request.reasoning ?? false,
            ...(request.sourceText ? {} : { format: request.schema }),
            options: { num_ctx: 8192, num_predict: request.outputTokens,
              ...(request.reasoning && /^qwen3\.5(?::|$)/i.test(model)
                ? { temperature: 0.6, top_p: 0.95, top_k: 20, min_p: 0, presence_penalty: 0, repeat_penalty: 1 }
                : { temperature: request.variation ? 0.2 : 0 }) } };
          break;
        case 'compatible-local':
          endpoint = base + '/v1/chat/completions';
          body = { model, messages: standard, max_tokens: request.outputTokens, temperature: 0,
            response_format: { type: 'json_schema', json_schema: { name: 'decision', strict: true, schema: request.schema } } };
          break;
        case 'gemini':
          endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
          headers['x-goog-api-key'] = token!;
          body = { systemInstruction: { parts: [{ text: request.instructions }] },
            contents: [{ role: 'user', parts: [{ text: request.data }] }],
            generationConfig: { responseMimeType: 'application/json', responseJsonSchema: request.schema,
              maxOutputTokens: request.outputTokens, temperature: 0 } };
          break;
        case 'anthropic':
          endpoint = 'https://api.anthropic.com/v1/messages';
          headers['x-api-key'] = token!;
          headers['anthropic-version'] = '2023-06-01';
          body = { model, system: request.instructions, messages: [standard[1]], max_tokens: request.outputTokens,
            tools: [{ name: 'submit_decision', description: 'Return the bounded TABLIFT decision.', input_schema: request.schema }],
            tool_choice: { type: 'tool', name: 'submit_decision' } };
          break;
      }
      const start = performance.now();
      const response = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(body),
        redirect: 'error', signal: request.signal });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error('Provider request failed (HTTP ' + response.status + ').');
      }
      const reader = response.body?.getReader();
      if (!reader) throw new Error('The provider returned an empty body.');
      const parts: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 512 * 1024) {
          await reader.cancel();
          throw new Error('The provider response exceeded the size limit.');
        }
        parts.push(value);
      }
      const data = object(JSON.parse(Buffer.concat(parts).toString('utf8')));
      const stopReason = kind === 'ollama' && (data.done_reason === 'stop' || data.done_reason === 'length') ? data.done_reason : undefined;
      let actual: string;
      let value: unknown;
      let inputTokens: number | null;
      let outputTokens: number | null;
      switch (kind) {
        case 'ollama':
          actual = text(data.model);
          value = request.sourceText ? text(object(data.message).content).trim() : JSON.parse(text(object(data.message).content));
          inputTokens = tokens(data.prompt_eval_count);
          outputTokens = tokens(data.eval_count);
          break;
        case 'compatible-local': {
          const usage = object(data.usage);
          actual = text(data.model);
          value = JSON.parse(text(object(object(array(data.choices)[0]).message).content));
          inputTokens = tokens(usage.prompt_tokens);
          outputTokens = tokens(usage.completion_tokens);
          break;
        }
        case 'gemini': {
          const usage = object(data.usageMetadata);
          const parts = array(object(object(array(data.candidates)[0]).content).parts).map(object);
          actual = text(data.modelVersion);
          value = JSON.parse(parts.filter(part => part.thought !== true).map(part => text(part.text)).join(''));
          inputTokens = tokens(usage.promptTokenCount);
          const candidateTokens = tokens(usage.candidatesTokenCount);
          outputTokens = candidateTokens === null ? null : candidateTokens + (tokens(usage.thoughtsTokenCount) ?? 0);
          break;
        }
        case 'anthropic': {
          const usage = object(data.usage);
          actual = text(data.model);
          value = array(data.content).map(object).find(part =>
            part.type === 'tool_use' && part.name === 'submit_decision')?.input;
          inputTokens = tokens(usage.input_tokens);
          outputTokens = tokens(usage.output_tokens);
          break;
        }
      }
      if (!actual || actual.length > 200 || value === undefined) throw new Error('The provider did not return model identity and a structured response.');
      return { model: actual, output: value, inputTokens, outputTokens,
        durationMs: Math.round(performance.now() - start), ...(stopReason ? { stopReason } : {}) };
    },
  };
}
