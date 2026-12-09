import type {
  DataMigrationSupport,
  ParentToAppletMessage,
  ToolDataExport,
  ToolDataImportResult,
} from '@theweave/api';

/** Exporting or importing a whole Tool instance can take far longer than an ordinary request. */
export const DATA_MIGRATION_TIMEOUT_MS = 10 * 60 * 1000;

export type PostToApplet = <T>(message: ParentToAppletMessage, timeoutMs?: number) => Promise<T>;

export function requestDataMigrationSupport(post: PostToApplet): Promise<DataMigrationSupport> {
  return post<DataMigrationSupport>({ type: 'data-migration-support' });
}

export function requestExportData(post: PostToApplet): Promise<ToolDataExport> {
  return post<ToolDataExport>({ type: 'export-data' }, DATA_MIGRATION_TIMEOUT_MS);
}

export function requestImportData(
  post: PostToApplet,
  data: ToolDataExport,
): Promise<ToolDataImportResult> {
  return post<ToolDataImportResult>({ type: 'import-data', data }, DATA_MIGRATION_TIMEOUT_MS);
}
