import { ApiErrorResponse } from 'common';

export const isApiError = (error: unknown): error is ApiErrorResponse => {
  return (
    typeof error === 'object' &&
    error !== null &&
    ('data' in error || 'error' in error) &&
    'status' in error
  );
};

export const getErrorMessage = (error: unknown): string | null => {
  if (!error || !isApiError(error)) {
    return null;
  }

  let errorMessage: string;

  switch (error.status) {
    case 466:
      errorMessage = 'Method usage limit reached, try recreating the instance.';
      break;

    case 429:
      errorMessage = 'Too many requests';
      break;

    case 'FETCH_ERROR':
      errorMessage = 'Check that the data you entered is correct';
      break;

    default:
      errorMessage = 'Something went wrong, please try again.';
  }

  return errorMessage;
};

export const getNumber = (sender: string) => sender.slice(0, sender.indexOf('@'));

export const formatTimerValue = (value: number) => {
  const hours = Math.floor(value / 3600000);
  const minutes = Math.floor((value % 3600000) / 60000);
  const seconds = Math.floor((value % 60000) / 1000);

  return `${hours.toString().padStart(2, '0')}:${minutes
    .toString()
    .padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
};

// for css video layout
export function generateCssLayout(clientsNumber = 1) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pairs = (Array.from({ length: clientsNumber }) as any[][]).reduce(
    (acc, next, index, arr) => {
      if (index % 2 === 0) {
        acc.push(arr.slice(index, index + 2));
      }

      return acc;
    },
    []
  );

  const rowsNumber = pairs.length;
  const height = `${100 / rowsNumber}%`;

  return pairs
    .map((row, index, arr) => {
      if (index === arr.length - 1 && row.length === 1) {
        return [
          {
            width: '100%',
            height,
          },
        ];
      }

      return row.map(() => ({
        width: '50%',
        // height,
      }));
    })
    .flat();
}

// for inactive tab timers
export class WorkerInterval {
  private readonly worker: Worker;
  constructor(callback: () => void, interval: number) {
    const blob = new Blob([`setInterval(() => postMessage(0), ${interval});`]);
    const workerScript = URL.createObjectURL(blob);
    this.worker = new Worker(workerScript);
    this.worker.onmessage = callback;
  }

  stop() {
    this.worker.terminate();
  }
}

/** Time since a unix-seconds moment, as `mm:ss` or `h:mm:ss` once past an hour. */
export const elapsedSince = (startedAtSec: number, nowMs: number): string => {
  const total = Math.max(0, Math.floor((nowMs - startedAtSec * 1000) / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const mmss = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

  return hours > 0 ? `${hours}:${mmss}` : mmss;
};

/** An API address typed without a scheme would become a path on this site: give it https. */
export const normalizeApiUrl = (value: string): string => {
  const trimmed = value.trim().replace(/\/+$/, '');

  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
};
