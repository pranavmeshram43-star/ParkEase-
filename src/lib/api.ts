let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const text = await response.text();
  let data: Record<string, unknown> = {};
  let jsonParseFailed = false;
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = {};
      jsonParseFailed = true;
    }
  }

  if (!response.ok) {
    const message = typeof data.error === 'string' ? data.error : `Request failed (${response.status})`;
    const code = typeof data.code === 'string' ? data.code : undefined;
    throw new ApiError(message, response.status, code);
  }

  if (jsonParseFailed) {
    throw new ApiError('Unexpected non-JSON response from server.', response.status);
  }

  return data as T;
}

export async function apiStreamSse<TResult>(
  path: string,
  body: unknown,
  handlers: {
    onChunk: (delta: string) => void;
    signal?: AbortSignal;
    timeoutMs?: number;
  },
): Promise<TResult> {
  const headers = new Headers({
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  });
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const timeoutSignal = AbortSignal.timeout(handlers.timeoutMs ?? 20_000);
  const combinedSignal = handlers.signal ? AbortSignal.any([handlers.signal, timeoutSignal]) : timeoutSignal;

  const response = await fetch(path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: combinedSignal,
  });

  if (!response.ok) {
    const text = await response.text();
    let message = `Request failed (${response.status})`;
    let code: string | undefined;
    if (text) {
      try {
        const data = JSON.parse(text) as Record<string, unknown>;
        if (typeof data.error === 'string') message = data.error;
        if (typeof data.code === 'string') code = data.code;
      } catch {
        // ignore parse error
      }
    }
    throw new ApiError(message, response.status, code);
  }

  if (!response.body) {
    throw new ApiError('Streaming response body unavailable.', 502);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult: TResult | null = null;

  const processEventBlock = (block: string) => {
    const lines = block.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const rawLine of lines) {
      const line = rawLine.replace(/\r$/, '');
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawData) as Record<string, unknown>;
    } catch {
      return;
    }

    if (eventName === 'chunk') {
      if (typeof parsed.delta === 'string' && parsed.delta) {
        handlers.onChunk(parsed.delta);
      }
    } else if (eventName === 'done') {
      finalResult = parsed as unknown as TResult;
    } else if (eventName === 'error') {
      const errMsg = typeof parsed.error === 'string' ? parsed.error : 'Gemini AI Copilot failed to respond.';
      const errStatus = typeof parsed.status === 'number' ? parsed.status : 502;
      const errCode = typeof parsed.code === 'string' ? parsed.code : undefined;
      throw new ApiError(errMsg, errStatus, errCode);
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sepIdx = buffer.indexOf('\n\n');
      while (sepIdx !== -1) {
        const block = buffer.slice(0, sepIdx);
        buffer = buffer.slice(sepIdx + 2);
        if (block.trim()) {
          processEventBlock(block);
        }
        sepIdx = buffer.indexOf('\n\n');
      }
    }
    if (buffer.trim()) {
      processEventBlock(buffer);
    }
  } finally {
    reader.releaseLock();
  }

  if (!finalResult) {
    throw new ApiError('Stream ended before Copilot finished responding.', 502);
  }

  return finalResult;
}
