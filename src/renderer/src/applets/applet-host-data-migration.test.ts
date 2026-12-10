import { describe, expect, it } from 'vitest';
import type { ParentToAppletMessage, ToolDataExport } from '@theweave/api';
import {
  DATA_MIGRATION_TIMEOUT_MS,
  requestDataMigrationSupport,
  requestExportData,
  requestImportData,
  type PostToApplet,
} from './data-migration-host';

const data: ToolDataExport = {
  formatVersion: '1',
  mimeType: 'application/json',
  bytes: new Uint8Array([1, 2, 3]),
};

interface Sent {
  message: ParentToAppletMessage;
  timeoutMs: number | undefined;
}

function fakePost(sent: Sent[], result: unknown): PostToApplet {
  return <T>(message: ParentToAppletMessage, timeoutMs?: number) => {
    sent.push({ message, timeoutMs });
    return Promise.resolve(result as T);
  };
}

describe('data migration host requests', () => {
  it('sends data-migration-support with the default timeout', async () => {
    const sent: Sent[] = [];
    const support = { canExport: true, canImport: false };
    expect(await requestDataMigrationSupport(fakePost(sent, support))).toEqual(support);
    expect(sent).toEqual([{ message: { type: 'data-migration-support' }, timeoutMs: undefined }]);
  });
  it('sends export-data and resolves the bytes', async () => {
    const sent: Sent[] = [];
    expect(await requestExportData(fakePost(sent, data))).toEqual(data);
    expect(sent[0].message).toEqual({ type: 'export-data' });
    expect(sent[0].timeoutMs).toBe(DATA_MIGRATION_TIMEOUT_MS);
  });
  it('sends import-data with the data', async () => {
    const sent: Sent[] = [];
    const result = { imported: 1, skipped: 0, warnings: [] };
    expect(await requestImportData(fakePost(sent, result), data)).toEqual(result);
    expect(sent[0].message).toEqual({ type: 'import-data', data });
    expect(sent[0].timeoutMs).toBe(DATA_MIGRATION_TIMEOUT_MS);
  });
  it('uses a ten minute timeout for export and import', () => {
    expect(DATA_MIGRATION_TIMEOUT_MS).toBe(600000);
  });
});
