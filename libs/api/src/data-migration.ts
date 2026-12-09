import { AppClient } from '@holochain/client';
import type { AppletHash } from './types.js';

/**
 * Data of one Tool instance in a form that a later version of the Tool can import.
 */
export interface ToolDataExport {
  /** Chosen by the tool. importData of a later version must accept every formatVersion the tool ever produced. */
  formatVersion: string;
  /** For example 'application/json' or 'application/zip'. */
  mimeType: string;
  bytes: Uint8Array;
}

export interface ToolDataImportResult {
  imported: number;
  skipped: number;
  warnings: string[];
}

export interface DataMigrationSupport {
  canExport: boolean;
  canImport: boolean;
}

export type ExportDataFn = (
  appletClient: AppClient,
  appletHash: AppletHash,
) => Promise<ToolDataExport>;

export type ImportDataFn = (
  appletClient: AppClient,
  appletHash: AppletHash,
  data: ToolDataExport,
) => Promise<ToolDataImportResult>;

export type DataMigrationMessage =
  | { type: 'data-migration-support' }
  | { type: 'export-data' }
  | { type: 'import-data'; data: ToolDataExport };

export class DataMigrationNotSupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DataMigrationNotSupportedError';
  }
}

/**
 * Runs a data migration request from Moss against the functions a Tool registered.
 */
export async function handleDataMigrationMessage(
  services: { exportData?: ExportDataFn; importData?: ImportDataFn },
  appletClient: AppClient,
  appletHash: AppletHash,
  message: DataMigrationMessage,
): Promise<DataMigrationSupport | ToolDataExport | ToolDataImportResult> {
  switch (message.type) {
    case 'data-migration-support':
      return {
        canExport: services.exportData !== undefined,
        canImport: services.importData !== undefined,
      };
    case 'export-data':
      if (!services.exportData) {
        throw new DataMigrationNotSupportedError('This Tool does not implement exportData.');
      }
      return services.exportData(appletClient, appletHash);
    case 'import-data':
      if (!services.importData) {
        throw new DataMigrationNotSupportedError('This Tool does not implement importData.');
      }
      return services.importData(appletClient, appletHash, message.data);
  }
}
