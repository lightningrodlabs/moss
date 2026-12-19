import type { SeedCipher } from '../feedback/reporterSeed';

/** Where a group's membrane lives: a gateway, the group on it, and the key to publish. */
export interface MembraneTarget {
  id: string;
  name: string;
  /** The Moss group (DNA hash) whose tools may use this target. */
  mossGroupId: string;
  gatewayUrl: string;
  groupId: string;
  publishKey: string;
}

/** A target as tools and settings see it: never the key. */
export type MembraneTargetInfo = Omit<MembraneTarget, 'publishKey'>;

export interface TargetFile {
  read(): string | undefined;
  write(contents: string): void;
}

interface StoredTarget extends MembraneTargetInfo {
  key: { enc: 'safeStorage' | 'plain'; data: string };
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * The person's membrane targets, kept in one JSON file. A publish key is
 * encrypted with the OS keychain when it is available, and stored plain with
 * the file otherwise (the profile's lair keystore is the more valuable secret
 * in the same folder).
 */
export class MembraneTargetStore {
  private targets: StoredTarget[];

  constructor(
    private readonly file: TargetFile,
    private readonly cipher: SeedCipher,
  ) {
    this.targets = parse(file.read());
  }

  list(): MembraneTargetInfo[] {
    return this.targets.map(({ key: _key, ...info }) => info);
  }

  get(id: string): MembraneTarget | undefined {
    const stored = this.targets.find((t) => t.id === id);
    if (!stored) return undefined;
    const { key, ...info } = stored;
    const publishKey =
      key.enc === 'safeStorage'
        ? this.cipher.decrypt(Buffer.from(key.data, 'base64')).toString('utf8')
        : key.data;
    return { ...info, publishKey };
  }

  /** Adds or replaces a target. */
  put(target: MembraneTarget): void {
    validate(target);
    const encrypted = this.cipher.isEncryptionAvailable();
    const key = encrypted
      ? {
          enc: 'safeStorage' as const,
          data: this.cipher.encrypt(Buffer.from(target.publishKey, 'utf8')).toString('base64'),
        }
      : { enc: 'plain' as const, data: target.publishKey };
    const { publishKey: _k, ...info } = target;
    this.targets = [...this.targets.filter((t) => t.id !== target.id), { ...info, key }];
    this.save();
  }

  remove(id: string): void {
    this.targets = this.targets.filter((t) => t.id !== id);
    this.save();
  }

  private save(): void {
    this.file.write(JSON.stringify({ v: 1, targets: this.targets }, null, 2));
  }
}

function validate(t: MembraneTarget): void {
  if (!ID_PATTERN.test(t.id)) throw new Error('A target id is letters, digits, - and _');
  if (!ID_PATTERN.test(t.groupId)) throw new Error('A group id is letters, digits, - and _');
  if (typeof t.mossGroupId !== 'string' || !t.mossGroupId) {
    throw new Error('A target belongs to a Moss group');
  }
  if (!t.name.trim()) throw new Error('A target needs a name');
  if (!t.publishKey) throw new Error('A target needs a publish key');
  const url = new URL(t.gatewayUrl);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('The gateway URL must be http or https');
  }
}

function parse(raw: string | undefined): StoredTarget[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as { v?: unknown; targets?: unknown };
    if (data.v !== 1 || !Array.isArray(data.targets)) return [];
    return data.targets.filter(
      (t): t is StoredTarget =>
        typeof t === 'object' &&
        t !== null &&
        typeof t.id === 'string' &&
        typeof t.mossGroupId === 'string' &&
        typeof t.name === 'string' &&
        typeof t.gatewayUrl === 'string' &&
        typeof t.groupId === 'string' &&
        typeof t.key?.data === 'string' &&
        (t.key?.enc === 'safeStorage' || t.key?.enc === 'plain'),
    );
  } catch {
    return [];
  }
}
