// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("pdfjs-dist", () => {
  const page = {
    getViewport: ({ scale }: { scale: number }) => ({
      width: 120 * scale,
      height: 160 * scale,
    }),
    render: () => ({ promise: Promise.resolve(), cancel: () => undefined }),
  };
  return {
    GlobalWorkerOptions: { workerSrc: "" },
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: 3,
        getPage: async () => page,
      }),
    }),
  };
});

const auth = {
  userData: {
    userId: "user_internal",
    userNumber: "123456789012",
    name: "Asha",
    email: "asha@example.com",
    avatar: "",
    organisationName: "Acme",
    organisations: [],
  },
  activeOrgId: "org-1",
  activeOrg: {
    organisationId: "org-1",
    name: "Acme",
    role: "owner",
    orgNumber: 42,
  },
};

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => auth,
}));

import { AccountSettings } from "@/components/settings/AccountSettings";
import { FileMetadataViewer } from "@/components/documents/FileMetadataViewer";
import { PdfPageViewer } from "@/components/documents/PdfPageViewer";
import { RawDataViewer } from "@/components/documents/RawDataViewer";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("document detail features", () => {
  it("switches raw data between all six formats", () => {
    render(
      <RawDataViewer
        data={{ vendor: "Acme Labs", total: 10 }}
        documentName="invoice.pdf"
        documentId="doc-1"
      />
    );

    expect(screen.getByRole("button", { name: /Download JSON/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^JSON/ }));

    for (const label of ["XML", "CSV", "YAML", "TSV", "SQL"]) {
      expect(screen.getByRole("button", { name: new RegExp(label) })).toBeTruthy();
    }

    fireEvent.click(screen.getByRole("button", { name: /Tally, SAP/i }));
    expect(document.body.textContent).toContain("<?xml");
    expect(document.body.textContent).toContain("Acme Labs");
    expect(screen.getByRole("button", { name: /Download XML/i })).toBeTruthy();
  });

  it("renders fullscreen, a bottom page bar, and turns pages from wheel events inside the frame", async () => {
    const { container } = render(<PdfPageViewer fileUrl="/api/documents/doc-1/file" />);

    expect(await screen.findByRole("button", { name: "Fullscreen" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Zoom in" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Previous" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /print/i })).toBeNull();

    const viewport = container.querySelector(".overscroll-contain") as HTMLDivElement;
    viewport.style.height = "400px";
    viewport.dispatchEvent(
      new WheelEvent("wheel", { deltaY: 200, bubbles: true, cancelable: true })
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "2" }).className).toContain("bg-gray-900");
    });
  });

  it("shows extracted file metadata from the proxy", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          fileMetadata: {
            hashes: { sha256: "abc123sha" },
            pdf: { title: "Lab Report", pageCount: 3, encrypted: false },
            security: { encrypted: false },
          },
        }),
      }))
    );

    render(
      <FileMetadataViewer
        documentId="doc-1"
        organisationId="org-1"
        documentInfo={{
          originalFilename: "report.pdf",
          mimeType: "application/pdf",
          size: 2048,
        }}
      />
    );

    expect(await screen.findByText("report.pdf")).toBeTruthy();
    expect(await screen.findByText("Lab Report")).toBeTruthy();
    expect(screen.getByText("abc123sha")).toBeTruthy();
    expect(screen.getByText("Unencrypted")).toBeTruthy();
  });

  it("shows the 12-digit user number with a copy control", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/sessions")) {
          return { ok: true, json: async () => ({ data: [] }) };
        }
        return { ok: true, json: async () => ({ billing: { paymentMethods: [] } }) };
      })
    );

    render(<AccountSettings />);

    expect(await screen.findByText("123456789012")).toBeTruthy();
    const row = screen.getByText("User ID").parentElement;
    const copy = row?.querySelector("button");
    expect(copy).toBeTruthy();
    fireEvent.click(copy!);
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith("123456789012");
    });
  });
});
