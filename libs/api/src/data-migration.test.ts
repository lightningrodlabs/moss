import { AppClient } from '@holochain/client';
import { describe, expect, it, vi } from 'vitest';
import {
  DataMigrationNotSupportedError,
  handleDataMigrationMessage,
  ToolDataExport,
} from './data-migration.js';

const client = {} as AppClient;
const hash = new Uint8Array(39);
const data: ToolDataExport = {
  formatVersion: '1',
  mimeType: 'application/json',
  bytes: new Uint8Array([1, 2]),
};

describe('handleDataMigrationMessage', () => {
  it('reports no support when the tool defines neither function', async () => {
    expect(
      await handleDataMigrationMessage({}, client, hash, { type: 'data-migration-support' }),
    ).toEqual({ canExport: false, canImport: false });
  });
  it('reports support per function', async () => {
    expect(
      await handleDataMigrationMessage({ exportData: async () => data }, client, hash, {
        type: 'data-migration-support',
      }),
    ).toEqual({ canExport: true, canImport: false });
  });
  it('calls exportData with the client and hash and returns its bytes', async () => {
    const exportData = vi.fn(async () => data);
    const out = await handleDataMigrationMessage({ exportData }, client, hash, {
      type: 'export-data',
    });
    expect(exportData).toHaveBeenCalledWith(client, hash);
    expect(out).toBe(data);
  });
  it('calls importData with the data', async () => {
    const importData = vi.fn(async () => ({ imported: 2, skipped: 0, warnings: [] }));
    const result = await handleDataMigrationMessage({ importData }, client, hash, {
      type: 'import-data',
      data,
    });
    expect(importData).toHaveBeenCalledWith(client, hash, data);
    expect(result).toEqual({ imported: 2, skipped: 0, warnings: [] });
  });
  it('rejects with DataMigrationNotSupportedError when the function is missing', async () => {
    await expect(
      handleDataMigrationMessage({}, client, hash, { type: 'export-data' }),
    ).rejects.toBeInstanceOf(DataMigrationNotSupportedError);
    await expect(
      handleDataMigrationMessage({}, client, hash, { type: 'import-data', data }),
    ).rejects.toBeInstanceOf(DataMigrationNotSupportedError);
  });
});
