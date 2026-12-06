export interface FileComparisonResult {
  identical: boolean;
  reason: string;
  sourceSize: number;
  destinationSize?: number;
  sourceHash?: string;
  destinationHash?: string;
}

const WORKER_SOURCE = `
self.onmessage = async (event) => {
  const { id, file } = event.data;
  try {
    const buffer = await file.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hex = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    self.postMessage({ id, hex });
  } catch (err) {
    self.postMessage({
      id,
      error: err instanceof Error ? err.message : 'Hash calculation failed',
    });
  }
};
`;

let hashWorker: Worker | null = null;
let workerFailed = false;
let nextRequestId = 1;
const pendingRequests = new Map<
  number,
  { resolve: (hex: string) => void; reject: (err: Error) => void }
>();

function getHashWorker(): Worker | null {
  if (workerFailed || typeof Worker === 'undefined' || typeof Blob === 'undefined') {
    return null;
  }
  if (hashWorker) return hashWorker;

  try {
    const blob = new Blob([WORKER_SOURCE], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    URL.revokeObjectURL(url);

    worker.onmessage = (event: MessageEvent<{ id: number; hex?: string; error?: string }>) => {
      const { id, hex, error } = event.data;
      const pending = pendingRequests.get(id);
      if (!pending) return;
      pendingRequests.delete(id);
      if (error) {
        pending.reject(new Error(error));
      } else {
        pending.resolve(hex ?? '');
      }
    };

    worker.onerror = () => {
      workerFailed = true;
      hashWorker = null;
      for (const [, pending] of pendingRequests) {
        pending.reject(new Error('Hash worker encountered an error.'));
      }
      pendingRequests.clear();
    };

    hashWorker = worker;
    return hashWorker;
  } catch {
    workerFailed = true;
    return null;
  }
}

async function computeSha256MainThread(file: Blob): Promise<string> {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(hashBuffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeSha256(file: Blob): Promise<string> {
  const worker = getHashWorker();
  if (!worker) {
    return computeSha256MainThread(file);
  }

  return new Promise<string>((resolve, reject) => {
    const id = nextRequestId++;
    pendingRequests.set(id, { resolve, reject });
    try {
      worker.postMessage({ id, file });
    } catch {
      pendingRequests.delete(id);
      computeSha256MainThread(file).then(resolve, reject);
    }
  }).catch(() => computeSha256MainThread(file));
}

export async function compareFiles(
  sourceFile: File,
  destinationFile: File | null
): Promise<FileComparisonResult> {
  if (!destinationFile) {
    return {
      identical: false,
      reason: 'File does not exist in destination',
      sourceSize: sourceFile.size,
    };
  }

  // Size mismatch optimization before computing SHA-256 checksums
  if (sourceFile.size !== destinationFile.size) {
    return {
      identical: false,
      reason: `Size changed (${destinationFile.size} B -> ${sourceFile.size} B)`,
      sourceSize: sourceFile.size,
      destinationSize: destinationFile.size,
    };
  }

  const [sourceHash, destinationHash] = await Promise.all([
    computeSha256(sourceFile),
    computeSha256(destinationFile),
  ]);

  const identical = sourceHash === destinationHash;
  return {
    identical,
    reason: identical
      ? 'Identical content (SHA-256 match)'
      : 'Content differs (SHA-256 mismatch)',
    sourceSize: sourceFile.size,
    destinationSize: destinationFile.size,
    sourceHash,
    destinationHash,
  };
}
