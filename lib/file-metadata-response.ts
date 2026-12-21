export type FileMetadataEnvelope = {
  fileMetadata: Record<string, unknown> | null;
  extractedAt: string | null;
  cached: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readExtractedAt(source: Record<string, unknown>): string | null {
  return typeof source.extractedAt === "string" ? source.extractedAt : null;
}

function readCached(source: Record<string, unknown>): boolean {
  return source.cached === true;
}

function readFileMetadata(
  source: Record<string, unknown>
): Record<string, unknown> | null {
  if (!Object.prototype.hasOwnProperty.call(source, "fileMetadata")) return null;
  return isRecord(source.fileMetadata) ? source.fileMetadata : null;
}

const EMPTY: FileMetadataEnvelope = {
  fileMetadata: null,
  extractedAt: null,
  cached: false,
};

/**
 * Accepts both backend envelopes:
 * `{ data: { fileMetadata, extractedAt, cached } }` and `{ fileMetadata, extractedAt, cached }`.
 * A `data` object that is the metadata itself (no `fileMetadata` key) is used as-is.
 */
export function unwrapFileMetadataResponse(payload: unknown): FileMetadataEnvelope {
  const root = isRecord(payload) ? payload : null;
  if (!root) return EMPTY;

  const data = isRecord(root.data) ? root.data : null;

  if (data && Object.prototype.hasOwnProperty.call(data, "fileMetadata")) {
    return {
      fileMetadata: readFileMetadata(data),
      extractedAt: readExtractedAt(data),
      cached: readCached(data),
    };
  }

  if (Object.prototype.hasOwnProperty.call(root, "fileMetadata")) {
    return {
      fileMetadata: readFileMetadata(root),
      extractedAt: readExtractedAt(root),
      cached: readCached(root),
    };
  }

  if (data) {
    return {
      fileMetadata: data,
      extractedAt: readExtractedAt(data),
      cached: readCached(data),
    };
  }

  return EMPTY;
}
