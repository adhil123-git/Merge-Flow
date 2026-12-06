import { normalizeRelativePath } from '@/utils/pathValidation';

export class MockFileHandle implements FileSystemFileHandle {
  readonly kind = 'file' as const;
  name: string;
  private content: Uint8Array;
  private lastModified: number;
  private throwOnWrite: boolean;

  constructor(name: string, content: string | Uint8Array = '', throwOnWrite = false) {
    this.name = name;
    this.content =
      typeof content === 'string' ? new TextEncoder().encode(content) : content;
    this.lastModified = Date.now();
    this.throwOnWrite = throwOnWrite;
  }

  setThrowOnWrite(flag: boolean): void {
    this.throwOnWrite = flag;
  }

  async getFile(): Promise<File> {
    const copy = new Uint8Array(this.content);
    const file = new File([copy], this.name, {
      type: this.name.endsWith('.json') ? 'application/json' : 'text/plain',
      lastModified: this.lastModified,
    });
    // Ensure arrayBuffer and text work reliably in jsdom
    if (typeof file.arrayBuffer !== 'function' || true) {
      Object.defineProperty(file, 'arrayBuffer', {
        value: async () => copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength),
      });
      Object.defineProperty(file, 'text', {
        value: async () => new TextDecoder().decode(copy),
      });
    }
    return file;
  }

  async createWritable(): Promise<FileSystemWritableFileStream> {
    if (this.throwOnWrite) {
      throw new Error(`Simulated write error for ${this.name}`);
    }
    let pending: Uint8Array | null = null;
    let aborted = false;

    const writable = {
      write: async (data: FileSystemWriteChunkType) => {
        if (aborted) throw new Error('Writable aborted');
        if (this.throwOnWrite) {
          throw new Error(`Simulated write failure for ${this.name}`);
        }
        if (typeof data === 'string') {
          pending = new TextEncoder().encode(data);
        } else if (data instanceof Blob) {
          pending = new Uint8Array(await data.arrayBuffer());
        } else if (data instanceof ArrayBuffer) {
          pending = new Uint8Array(data);
        } else if (ArrayBuffer.isView(data)) {
          pending = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        }
      },
      close: async () => {
        if (!aborted && pending !== null) {
          this.content = pending;
          this.lastModified = Date.now();
        }
      },
      abort: async () => {
        aborted = true;
        pending = null;
      },
    };

    return writable as unknown as FileSystemWritableFileStream;
  }

  async isSameEntry(other: FileSystemHandle): Promise<boolean> {
    return other === (this as unknown as FileSystemHandle);
  }

  readText(): string {
    return new TextDecoder().decode(this.content);
  }
}

export class MockDirectoryHandle implements FileSystemDirectoryHandle {
  readonly kind = 'directory' as const;
  name: string;
  private children = new Map<string, MockDirectoryHandle | MockFileHandle>();
  private permission: PermissionState = 'granted';
  private requestResult: PermissionState = 'granted';
  private forceWriteFailure = false;

  constructor(name: string, permission: PermissionState = 'granted') {
    this.name = name;
    this.permission = permission;
    this.requestResult = permission === 'denied' ? 'denied' : 'granted';
  }

  setForceWriteFailure(flag: boolean): void {
    this.forceWriteFailure = flag;
  }

  setPermission(state: PermissionState, nextRequestResult?: PermissionState): void {
    this.permission = state;
    if (nextRequestResult) {
      this.requestResult = nextRequestResult;
    }
  }

  async queryPermission(): Promise<PermissionState> {
    return this.permission;
  }

  async requestPermission(): Promise<PermissionState> {
    this.permission = this.requestResult;
    return this.permission;
  }

  private findChildKeyCaseInsensitive(name: string): string | undefined {
    const lower = name.toLowerCase();
    for (const key of this.children.keys()) {
      if (key.toLowerCase() === lower) return key;
    }
    return undefined;
  }

  async getDirectoryHandle(
    name: string,
    options?: FileSystemGetDirectoryOptions
  ): Promise<FileSystemDirectoryHandle> {
    const existingKey = this.findChildKeyCaseInsensitive(name);
    if (existingKey) {
      const entry = this.children.get(existingKey);
      if (entry instanceof MockDirectoryHandle) return entry;
      throw new DOMException('Type mismatch', 'TypeMismatchError');
    }
    if (options?.create) {
      const dir = new MockDirectoryHandle(name, 'granted');
      dir.setForceWriteFailure(this.forceWriteFailure);
      this.children.set(name, dir);
      return dir;
    }
    throw new DOMException(`Directory not found: ${name}`, 'NotFoundError');
  }

  async getFileHandle(
    name: string,
    options?: FileSystemGetFileOptions
  ): Promise<FileSystemFileHandle> {
    const existingKey = this.findChildKeyCaseInsensitive(name);
    if (existingKey) {
      const entry = this.children.get(existingKey);
      if (entry instanceof MockFileHandle) {
        if (this.forceWriteFailure) entry.setThrowOnWrite(true);
        return entry;
      }
      throw new DOMException('Type mismatch', 'TypeMismatchError');
    }
    if (options?.create) {
      const file = new MockFileHandle(name, '', this.forceWriteFailure);
      this.children.set(name, file);
      return file;
    }
    throw new DOMException(`File not found: ${name}`, 'NotFoundError');
  }

  async removeEntry(name: string): Promise<void> {
    const existingKey = this.findChildKeyCaseInsensitive(name);
    if (existingKey) this.children.delete(existingKey);
  }

  async isSameEntry(other: FileSystemHandle): Promise<boolean> {
    return other === (this as unknown as FileSystemHandle);
  }

  async resolve(possibleDescendant: FileSystemHandle): Promise<string[] | null> {
    if (possibleDescendant === (this as unknown as FileSystemHandle)) return [];
    for (const [name, child] of this.children.entries()) {
      if (child === (possibleDescendant as unknown as MockDirectoryHandle | MockFileHandle)) {
        return [name];
      }
      if (child instanceof MockDirectoryHandle) {
        const sub = await child.resolve(possibleDescendant);
        if (sub !== null) return [name, ...sub];
      }
    }
    return null;
  }

  async *entries(): AsyncIterableIterator<[string, FileSystemFileHandle | FileSystemDirectoryHandle]> {
    for (const [name, entry] of this.children.entries()) {
      yield [name, entry];
    }
  }

  async *keys(): AsyncIterableIterator<string> {
    for (const name of this.children.keys()) {
      yield name;
    }
  }

  async *values(): AsyncIterableIterator<FileSystemFileHandle | FileSystemDirectoryHandle> {
    for (const entry of this.children.values()) {
      yield entry;
    }
  }

  [Symbol.asyncIterator]() {
    return this.entries();
  }

  // Test helper: populate files from a path->content map
  async seedFiles(files: Record<string, string>): Promise<void> {
    for (const [rawPath, content] of Object.entries(files)) {
      const normalized = normalizeRelativePath(rawPath);
      const parts = normalized.split('/');
      const fileName = parts.pop()!;
      let current: MockDirectoryHandle = this;
      for (const seg of parts) {
        current = (await current.getDirectoryHandle(seg, {
          create: true,
        })) as MockDirectoryHandle;
      }
      current.children.set(fileName, new MockFileHandle(fileName, content));
    }
  }

  // Test helper: read back all files recursively
  async dumpFiles(prefix = ''): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    for (const [name, child] of this.children.entries()) {
      const rel = prefix ? `${prefix}/${name}` : name;
      if (child instanceof MockFileHandle) {
        out[rel] = child.readText();
      } else {
        Object.assign(out, await child.dumpFiles(rel));
      }
    }
    return out;
  }
}
