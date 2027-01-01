export interface CloudSaveStateMeta {
  id: number;
  gameId: string;
  gameTitle: string;
  platform: string;
  slot: 1 | 2;
  sizeBytes: number;
  updatedAt: string;
}

export interface CloudSaveStatesListResponse {
  totalUsed: number;
  maxTotal: number;
  maxPerGame: number;
  states: CloudSaveStateMeta[];
}

export interface CloudSaveStatePutResponse {
  state: CloudSaveStateMeta;
  totalUsed: number;
  maxTotal: number;
  maxPerGame: number;
}

export interface CloudSaveStateDeleteResponse {
  ok: true;
  totalUsed: number;
  maxTotal: number;
  maxPerGame: number;
}

export const CLOUD_SAVE_MAX_TOTAL = 20;
export const CLOUD_SAVE_MAX_PER_GAME = 2;

export class CloudSaveApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'CloudSaveApiError';
    this.status = status;
  }
}

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { error?: unknown; detail?: unknown };
    if (typeof data?.error === 'string' && data.error.trim()) {
      return data.error.trim();
    }
    if (typeof data?.detail === 'string' && data.detail.trim()) {
      return data.detail.trim();
    }
  } catch {
    // Non-JSON response
  }
  return fallback;
}

export async function listCloudSaveStates(
  gameId?: string,
  signal?: AbortSignal
): Promise<CloudSaveStatesListResponse> {
  const query = gameId ? `?gameId=${encodeURIComponent(gameId)}` : '';
  const response = await fetch(`/api/emulator/states${query}`, {
    method: 'GET',
    credentials: 'include',
    headers: {
      'X-Requested-With': 'WatchlistWheel',
    },
    signal,
  });

  if (!response.ok) {
    const msg = await parseErrorMessage(
      response,
      response.status === 401
        ? 'Войдите в аккаунт для доступа к облачным сохранениям.'
        : 'Не удалось загрузить список облачных сохранений.'
    );
    throw new CloudSaveApiError(response.status, msg);
  }

  return (await response.json()) as CloudSaveStatesListResponse;
}

export async function uploadCloudSaveState(params: {
  gameId: string;
  slot: 1 | 2;
  gameTitle: string;
  platform: string;
  buffer: ArrayBuffer;
  signal?: AbortSignal;
}): Promise<CloudSaveStatePutResponse> {
  const { gameId, slot, gameTitle, platform, buffer, signal } = params;
  const response = await fetch(
    `/api/emulator/states/${encodeURIComponent(gameId)}/${slot}`,
    {
      method: 'PUT',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Requested-With': 'WatchlistWheel',
        'X-Game-Title': encodeURIComponent(gameTitle),
        'X-Game-Platform': encodeURIComponent(platform),
      },
      body: buffer,
      signal,
    }
  );

  if (!response.ok) {
    const msg = await parseErrorMessage(
      response,
      response.status === 401
        ? 'Сессия истекла. Войдите снова для сохранения в облако.'
        : 'Не удалось сохранить состояние в облако.'
    );
    throw new CloudSaveApiError(response.status, msg);
  }

  return (await response.json()) as CloudSaveStatePutResponse;
}

export async function downloadCloudSaveState(
  gameId: string,
  slot: 1 | 2,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  const response = await fetch(
    `/api/emulator/states/${encodeURIComponent(gameId)}/${slot}`,
    {
      method: 'GET',
      credentials: 'include',
      headers: {
        'X-Requested-With': 'WatchlistWheel',
      },
      signal,
    }
  );

  if (!response.ok) {
    const msg = await parseErrorMessage(
      response,
      response.status === 404
        ? 'Слот сохранения пуст или был удалён.'
        : 'Не удалось скачать сохранение из облака.'
    );
    throw new CloudSaveApiError(response.status, msg);
  }

  return response.arrayBuffer();
}

export async function deleteCloudSaveState(
  gameId: string,
  slot: 1 | 2,
  signal?: AbortSignal
): Promise<CloudSaveStateDeleteResponse> {
  const response = await fetch(
    `/api/emulator/states/${encodeURIComponent(gameId)}/${slot}`,
    {
      method: 'DELETE',
      credentials: 'include',
      headers: {
        'X-Requested-With': 'WatchlistWheel',
      },
      signal,
    }
  );

  if (!response.ok) {
    const msg = await parseErrorMessage(
      response,
      'Не удалось удалить облачное сохранение.'
    );
    throw new CloudSaveApiError(response.status, msg);
  }

  return (await response.json()) as CloudSaveStateDeleteResponse;
}

export function formatCloudSaveSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 Б';
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) {
    const kb = bytes / 1024;
    return `${kb >= 100 ? Math.round(kb) : kb.toFixed(1)} КБ`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}

export function formatCloudSaveDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}
