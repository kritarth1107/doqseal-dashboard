"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, Copy, Download } from "lucide-react";
import { toast } from "sonner";
import {
  DATA_FORMATS,
  DataFormat,
  FormatInfo,
  formatData,
  countLines,
  countBytes,
  formatByteSize,
} from "@/lib/rawDataFormats";

type Props = {
  data: Record<string, unknown>;
  documentName: string;
  documentId: string;
};

type TokenType =
  | "key"
  | "string"
  | "number"
  | "boolean"
  | "null"
  | "punctuation"
  | "tag"
  | "attribute"
  | "keyword"
  | "comment"
  | "default";

type Token = {
  type: TokenType;
  value: string;
};

function tokenizeJson(content: string): Token[][] {
  const lines = content.split("\n");
  return lines.map((line) => {
    const tokens: Token[] = [];
    let i = 0;
    while (i < line.length) {
      const ch = line[i];

      if (/\s/.test(ch)) {
        let ws = ch;
        while (i + 1 < line.length && /\s/.test(line[i + 1])) {
          ws += line[++i];
        }
        tokens.push({ type: "default", value: ws });
        i++;
        continue;
      }

      if (ch === '"') {
        let str = ch;
        i++;
        while (i < line.length && line[i] !== '"') {
          if (line[i] === "\\") str += line[i++];
          str += line[i++];
        }
        if (i < line.length) str += line[i++];
        const isKey = line.substring(i).trimStart().startsWith(":");
        tokens.push({ type: isKey ? "key" : "string", value: str });
        continue;
      }

      if (/[{}\[\],:]/.test(ch)) {
        tokens.push({ type: "punctuation", value: ch });
        i++;
        continue;
      }

      if (/[-\d]/.test(ch)) {
        let num = ch;
        i++;
        while (i < line.length && /[\d.eE+-]/.test(line[i])) {
          num += line[i++];
        }
        tokens.push({ type: "number", value: num });
        continue;
      }

      const remaining = line.substring(i);
      if (remaining.startsWith("true") || remaining.startsWith("false")) {
        const val = remaining.startsWith("true") ? "true" : "false";
        tokens.push({ type: "boolean", value: val });
        i += val.length;
        continue;
      }
      if (remaining.startsWith("null")) {
        tokens.push({ type: "null", value: "null" });
        i += 4;
        continue;
      }

      tokens.push({ type: "default", value: ch });
      i++;
    }
    return tokens;
  });
}

function tokenizeXml(content: string): Token[][] {
  const lines = content.split("\n");
  return lines.map((line) => {
    const tokens: Token[] = [];
    let i = 0;
    while (i < line.length) {
      if (line.substring(i).startsWith("<!--")) {
        const endIdx = line.indexOf("-->", i + 4);
        const comment =
          endIdx >= 0 ? line.substring(i, endIdx + 3) : line.substring(i);
        tokens.push({ type: "comment", value: comment });
        i += comment.length;
        continue;
      }

      if (line[i] === "<") {
        let tag = "<";
        i++;
        const isClosing = line[i] === "/";
        if (isClosing) {
          tag += "/";
          i++;
        }
        const isDecl = line[i] === "?";
        if (isDecl) {
          tag += "?";
          i++;
        }
        while (i < line.length && /[a-zA-Z0-9_:-]/.test(line[i])) {
          tag += line[i++];
        }
        tokens.push({ type: "tag", value: tag });

        while (i < line.length && line[i] !== ">" && line[i] !== "/" && line[i] !== "?") {
          if (/\s/.test(line[i])) {
            let ws = "";
            while (i < line.length && /\s/.test(line[i])) ws += line[i++];
            tokens.push({ type: "default", value: ws });
            continue;
          }
          if (/[a-zA-Z_]/.test(line[i])) {
            let attr = "";
            while (i < line.length && /[a-zA-Z0-9_:-]/.test(line[i])) attr += line[i++];
            tokens.push({ type: "attribute", value: attr });
            continue;
          }
          if (line[i] === "=") {
            tokens.push({ type: "punctuation", value: "=" });
            i++;
            continue;
          }
          if (line[i] === '"' || line[i] === "'") {
            const q = line[i];
            let str = q;
            i++;
            while (i < line.length && line[i] !== q) str += line[i++];
            if (i < line.length) str += line[i++];
            tokens.push({ type: "string", value: str });
            continue;
          }
          tokens.push({ type: "default", value: line[i++] });
        }

        if (line[i] === "/" || line[i] === "?") {
          tokens.push({ type: "tag", value: line[i++] });
        }
        if (line[i] === ">") {
          tokens.push({ type: "tag", value: ">" });
          i++;
        }
        continue;
      }

      let text = "";
      while (i < line.length && line[i] !== "<") text += line[i++];
      if (text) tokens.push({ type: "default", value: text });
    }
    return tokens;
  });
}

function tokenizeYaml(content: string): Token[][] {
  const lines = content.split("\n");
  return lines.map((line) => {
    const tokens: Token[] = [];
    const commentIdx = line.indexOf("#");
    const beforeComment = commentIdx >= 0 ? line.substring(0, commentIdx) : line;
    const afterComment = commentIdx >= 0 ? line.substring(commentIdx) : "";

    let i = 0;
    while (i < beforeComment.length) {
      if (/\s/.test(beforeComment[i])) {
        let ws = "";
        while (i < beforeComment.length && /\s/.test(beforeComment[i])) ws += beforeComment[i++];
        tokens.push({ type: "default", value: ws });
        continue;
      }

      if (beforeComment[i] === "-" && (i === 0 || /\s/.test(beforeComment[i - 1]))) {
        tokens.push({ type: "punctuation", value: "-" });
        i++;
        continue;
      }

      if (beforeComment[i] === ":" && i + 1 < beforeComment.length && /\s/.test(beforeComment[i + 1])) {
        tokens.push({ type: "punctuation", value: ":" });
        i++;
        continue;
      }

      const colonIdx = beforeComment.indexOf(":", i);
      if (colonIdx > i && !tokens.some((t) => t.type === "key")) {
        const key = beforeComment.substring(i, colonIdx);
        if (!/[\n:]/.test(key.replace(/["']/g, ""))) {
          tokens.push({ type: "key", value: key });
          i = colonIdx;
          continue;
        }
      }

      const remaining = beforeComment.substring(i);
      if (remaining.match(/^(true|false|null|~)\b/)) {
        const match = remaining.match(/^(true|false|null|~)/)?.[0] ?? "";
        tokens.push({ type: match === "null" || match === "~" ? "null" : "boolean", value: match });
        i += match.length;
        continue;
      }

      if (/^-?[\d.]+([eE][+-]?\d+)?/.test(remaining)) {
        const match = remaining.match(/^-?[\d.]+([eE][+-]?\d+)?/)?.[0] ?? "";
        tokens.push({ type: "number", value: match });
        i += match.length;
        continue;
      }

      if (beforeComment[i] === '"' || beforeComment[i] === "'") {
        const q = beforeComment[i];
        let str = q;
        i++;
        while (i < beforeComment.length && beforeComment[i] !== q) {
          if (beforeComment[i] === "\\") str += beforeComment[i++];
          str += beforeComment[i++];
        }
        if (i < beforeComment.length) str += beforeComment[i++];
        tokens.push({ type: "string", value: str });
        continue;
      }

      let text = "";
      while (
        i < beforeComment.length &&
        !/[\s:"\[\]{},-]/.test(beforeComment[i])
      ) {
        text += beforeComment[i++];
      }
      if (text) tokens.push({ type: "string", value: text });
      else {
        tokens.push({ type: "default", value: beforeComment[i] ?? "" });
        i++;
      }
    }

    if (afterComment) {
      tokens.push({ type: "comment", value: afterComment });
    }

    return tokens;
  });
}

function tokenizeSql(content: string): Token[][] {
  const keywords = new Set([
    "INSERT",
    "INTO",
    "VALUES",
    "SELECT",
    "FROM",
    "WHERE",
    "AND",
    "OR",
    "NULL",
    "TRUE",
    "FALSE",
    "CREATE",
    "TABLE",
    "INDEX",
    "PRIMARY",
    "KEY",
    "NOT",
    "DEFAULT",
  ]);
  const lines = content.split("\n");
  return lines.map((line) => {
    const tokens: Token[] = [];
    if (line.startsWith("--")) {
      tokens.push({ type: "comment", value: line });
      return tokens;
    }

    let i = 0;
    while (i < line.length) {
      if (/\s/.test(line[i])) {
        let ws = "";
        while (i < line.length && /\s/.test(line[i])) ws += line[i++];
        tokens.push({ type: "default", value: ws });
        continue;
      }

      if (line[i] === "'") {
        let str = "'";
        i++;
        while (i < line.length && line[i] !== "'") {
          if (line[i] === "'" && line[i + 1] === "'") {
            str += "''";
            i += 2;
          } else {
            str += line[i++];
          }
        }
        if (i < line.length) str += line[i++];
        tokens.push({ type: "string", value: str });
        continue;
      }

      if (/[(),;]/.test(line[i])) {
        tokens.push({ type: "punctuation", value: line[i++] });
        continue;
      }

      if (/[a-zA-Z_]/.test(line[i])) {
        let word = "";
        while (i < line.length && /[a-zA-Z0-9_]/.test(line[i])) word += line[i++];
        const upper = word.toUpperCase();
        if (keywords.has(upper)) {
          tokens.push({ type: "keyword", value: word });
        } else if (upper === "NULL") {
          tokens.push({ type: "null", value: word });
        } else if (upper === "TRUE" || upper === "FALSE") {
          tokens.push({ type: "boolean", value: word });
        } else {
          tokens.push({ type: "default", value: word });
        }
        continue;
      }

      if (/[\d.-]/.test(line[i])) {
        let num = "";
        while (i < line.length && /[\d.eE+-]/.test(line[i])) num += line[i++];
        tokens.push({ type: "number", value: num });
        continue;
      }

      tokens.push({ type: "default", value: line[i++] });
    }
    return tokens;
  });
}

function tokenizePlain(content: string): Token[][] {
  return content.split("\n").map((line) => [{ type: "default" as const, value: line }]);
}

function tokenize(content: string, format: DataFormat): Token[][] {
  switch (format) {
    case "json":
      return tokenizeJson(content);
    case "xml":
      return tokenizeXml(content);
    case "yaml":
      return tokenizeYaml(content);
    case "sql":
      return tokenizeSql(content);
    default:
      return tokenizePlain(content);
  }
}

const TOKEN_COLORS: Record<TokenType, { light: string; dark: string }> = {
  key: { light: "#0550ae", dark: "#79c0ff" },
  string: { light: "#0a3069", dark: "#a5d6ff" },
  number: { light: "#0550ae", dark: "#79c0ff" },
  boolean: { light: "#cf222e", dark: "#ff7b72" },
  null: { light: "#6e7781", dark: "#8b949e" },
  punctuation: { light: "#24292f", dark: "#c9d1d9" },
  tag: { light: "#116329", dark: "#7ee787" },
  attribute: { light: "#953800", dark: "#ffa657" },
  keyword: { light: "#cf222e", dark: "#ff7b72" },
  comment: { light: "#6e7781", dark: "#8b949e" },
  default: { light: "#24292f", dark: "#c9d1d9" },
};

function HighlightedCode({
  tokens,
  isDark,
}: {
  tokens: Token[][];
  isDark: boolean;
}) {
  return (
    <div className="flex">
      <div className="shrink-0 select-none text-right pr-4 text-zinc-400 dark:text-zinc-600 border-r border-zinc-200 dark:border-zinc-800">
        {tokens.map((_, i) => (
          <div key={i} className="leading-relaxed">
            {i + 1}
          </div>
        ))}
      </div>
      <pre className="flex-1 pl-4 overflow-x-auto">
        {tokens.map((line, lineIdx) => (
          <div key={lineIdx} className="leading-relaxed">
            {line.length === 0 ? (
              "\n"
            ) : (
              line.map((token, tokenIdx) => (
                <span
                  key={tokenIdx}
                  style={{ color: isDark ? TOKEN_COLORS[token.type].dark : TOKEN_COLORS[token.type].light }}
                >
                  {token.value}
                </span>
              ))
            )}
          </div>
        ))}
      </pre>
    </div>
  );
}

export function RawDataViewer({ data, documentName, documentId }: Props) {
  const [format, setFormat] = useState<DataFormat>("json");
  const [copied, setCopied] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const selectedFormat = DATA_FORMATS.find((f) => f.id === format) ?? DATA_FORMATS[0];
  const content = useMemo(() => formatData(data, format), [data, format]);
  const tokens = useMemo(() => tokenize(content, format), [content, format]);
  const lineCount = countLines(content);
  const byteCount = countBytes(content);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      toast.success("Copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Copy failed");
    }
  };

  const handleDownload = () => {
    const blob = new Blob([content], { type: selectedFormat.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const baseName = documentName.replace(/\.[^/.]+$/, "") || documentId;
    a.download = `${baseName}${selectedFormat.extension}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSelectFormat = (f: FormatInfo) => {
    setFormat(f.id);
    setDropdownOpen(false);
  };

  const isDark =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark");

  return (
    <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden bg-white dark:bg-zinc-950/60">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-zinc-100 dark:border-zinc-800">
        <div className="flex items-center gap-3">
          <div className="relative">
            <button
              type="button"
              onClick={() => setDropdownOpen(!dropdownOpen)}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
            >
              {selectedFormat.label}
              <ChevronDown className="w-4 h-4 text-zinc-500" />
            </button>

            {dropdownOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setDropdownOpen(false)}
                />
                <div className="absolute left-0 top-full mt-1 z-20 w-72 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg shadow-xl overflow-hidden">
                  {DATA_FORMATS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => handleSelectFormat(f)}
                      className={`w-full text-left px-4 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors ${
                        f.id === format ? "bg-zinc-50 dark:bg-zinc-800" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-zinc-900 dark:text-zinc-100">
                          {f.label}
                        </span>
                        <code className="text-[10px] px-1.5 py-0.5 bg-zinc-100 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-400 rounded">
                          {f.extension}
                        </code>
                      </div>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {f.hint}
                      </p>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            {lineCount} lines · {formatByteSize(byteCount)}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#2563eb] text-white rounded-lg hover:bg-[#1d4ed8] transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Download {selectedFormat.label}
          </button>
        </div>
      </div>

      {/* Code content */}
      <div className="p-4 text-[12px] font-mono overflow-x-auto max-h-[70vh] bg-zinc-50 dark:bg-zinc-900/50">
        <HighlightedCode tokens={tokens} isDark={isDark} />
      </div>
    </div>
  );
}
