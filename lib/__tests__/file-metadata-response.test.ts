import { describe, expect, it } from "vitest";
import { unwrapFileMetadataResponse } from "@/lib/file-metadata-response";

const metadata = {
  hashes: { sha256: "abc" },
  pdf: { title: "Lab Report", pageCount: 2 },
};

describe("unwrapFileMetadataResponse", () => {
  it("reads the data.fileMetadata envelope", () => {
    expect(
      unwrapFileMetadataResponse({
        success: true,
        message: "ok",
        data: {
          fileMetadata: metadata,
          extractedAt: "2026-12-21T00:00:00.000Z",
          cached: true,
        },
      })
    ).toEqual({
      fileMetadata: metadata,
      extractedAt: "2026-12-21T00:00:00.000Z",
      cached: true,
    });
  });

  it("reads a top-level fileMetadata envelope", () => {
    expect(
      unwrapFileMetadataResponse({
        fileMetadata: metadata,
        extractedAt: "2026-12-21T01:00:00.000Z",
        cached: false,
      })
    ).toEqual({
      fileMetadata: metadata,
      extractedAt: "2026-12-21T01:00:00.000Z",
      cached: false,
    });
  });

  it("keeps an explicit null fileMetadata instead of the wrapper object", () => {
    expect(
      unwrapFileMetadataResponse({
        data: { fileMetadata: null, extractedAt: null, cached: false },
      })
    ).toEqual({
      fileMetadata: null,
      extractedAt: null,
      cached: false,
    });
  });

  it("uses a data object that is the metadata itself", () => {
    expect(
      unwrapFileMetadataResponse({
        success: true,
        data: metadata,
      }).fileMetadata
    ).toEqual(metadata);
  });
});
