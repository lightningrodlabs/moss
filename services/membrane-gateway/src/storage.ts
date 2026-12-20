import fs from 'node:fs';
import path from 'node:path';

/**
 * Key-value storage in the shape of Workers KV or Durable Object storage, so
 * the handler runs on Cloudflare with a thin adapter and on a droplet with the
 * file storage below.
 */
export interface GatewayStorage {
  get(key: string): Promise<string | undefined>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  /** Keys that start with `prefix`, in ascending order. */
  list(prefix: string): Promise<string[]>;
}

export class MemoryStorage implements GatewayStorage {
  protected readonly data = new Map<string, string>();

  async get(key: string): Promise<string | undefined> {
    return this.data.get(key);
  }

  async put(key: string, value: string): Promise<void> {
    this.data.set(key, value);
  }

  async delete(key: string): Promise<void> {
    this.data.delete(key);
  }

  async list(prefix: string): Promise<string[]> {
    return [...this.data.keys()].filter((k) => k.startsWith(prefix)).sort();
  }
}

/** Memory storage written through to one JSON file, for a small droplet. */
export class FileStorage extends MemoryStorage {
  constructor(private readonly file: string) {
    super();
    if (fs.existsSync(file)) {
      const entries = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
      for (const [k, v] of Object.entries(entries)) this.data.set(k, v);
    }
  }

  async put(key: string, value: string): Promise<void> {
    await super.put(key, value);
    this.flush();
  }

  async delete(key: string): Promise<void> {
    await super.delete(key);
    this.flush();
  }

  private flush(): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(Object.fromEntries(this.data)));
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
}
