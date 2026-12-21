/**
 * Pure TypeScript serializers for extracted document data.
 * Supports JSON, XML, CSV, YAML, TSV, and SQL output formats.
 */

export type DataFormat = "json" | "xml" | "csv" | "yaml" | "tsv" | "sql";

export type FormatInfo = {
  id: DataFormat;
  label: string;
  hint: string;
  extension: string;
  mimeType: string;
};

export const DATA_FORMATS: FormatInfo[] = [
  {
    id: "json",
    label: "JSON",
    hint: "APIs, Webhooks & Modern Apps",
    extension: ".json",
    mimeType: "application/json",
  },
  {
    id: "xml",
    label: "XML",
    hint: "Tally, SAP, Legacy ERP & SOAP",
    extension: ".xml",
    mimeType: "application/xml",
  },
  {
    id: "csv",
    label: "CSV",
    hint: "Excel, Google Sheets & Power BI",
    extension: ".csv",
    mimeType: "text/csv",
  },
  {
    id: "yaml",
    label: "YAML",
    hint: "Automation, Config & Pipelines",
    extension: ".yaml",
    mimeType: "application/x-yaml",
  },
  {
    id: "tsv",
    label: "TSV",
    hint: "LIMS, Clinical Lab Software & Spreadsheets",
    extension: ".tsv",
    mimeType: "text/tab-separated-values",
  },
  {
    id: "sql",
    label: "SQL",
    hint: "PostgreSQL, MySQL & Data Warehouses",
    extension: ".sql",
    mimeType: "application/sql",
  },
];

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function sanitizeXmlTag(name: string): string {
  let tag = name.replace(/[^a-zA-Z0-9_-]/g, "_");
  if (/^[0-9]/.test(tag)) tag = "_" + tag;
  return tag || "item";
}

function toXmlValue(value: unknown, indent: string = ""): string {
  if (value === null || value === undefined) {
    return `${indent}<null/>`;
  }
  if (typeof value === "boolean") {
    return `${indent}${value}`;
  }
  if (typeof value === "number") {
    return `${indent}${value}`;
  }
  if (typeof value === "string") {
    return `${indent}${escapeXml(value)}`;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return "";
    const items = value
      .map((item, i) => {
        if (typeof item === "object" && item !== null) {
          return `${indent}<item index="${i}">\n${toXmlObject(item as Record<string, unknown>, indent + "  ")}\n${indent}</item>`;
        }
        return `${indent}<item index="${i}">${toXmlValue(item, "")}</item>`;
      })
      .join("\n");
    return items;
  }
  if (typeof value === "object") {
    return `\n${toXmlObject(value as Record<string, unknown>, indent + "  ")}\n${indent}`;
  }
  return `${indent}${String(value)}`;
}

function toXmlObject(obj: Record<string, unknown>, indent: string = ""): string {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const tag = sanitizeXmlTag(key);
    if (value === null || value === undefined) {
      lines.push(`${indent}<${tag}/>`);
    } else if (Array.isArray(value)) {
      if (value.length === 0) {
        lines.push(`${indent}<${tag}/>`);
      } else {
        lines.push(`${indent}<${tag}>`);
        lines.push(toXmlValue(value, indent + "  "));
        lines.push(`${indent}</${tag}>`);
      }
    } else if (typeof value === "object") {
      lines.push(`${indent}<${tag}>`);
      lines.push(toXmlObject(value as Record<string, unknown>, indent + "  "));
      lines.push(`${indent}</${tag}>`);
    } else {
      lines.push(`${indent}<${tag}>${toXmlValue(value, "")}</${tag}>`);
    }
  }
  return lines.join("\n");
}

export function toXml(data: Record<string, unknown>): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<document>",
    toXmlObject(data, "  "),
    "</document>",
  ];
  return lines.join("\n");
}

function escapeYamlString(str: string): string {
  if (
    /[\n\r:#{}\[\],&*?|<>=!%@`]/.test(str) ||
    str.trim() !== str ||
    str === ""
  ) {
    return `"${str.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r")}"`;
  }
  return str;
}

function toYamlValue(value: unknown, indent: string = ""): string {
  if (value === null || value === undefined) {
    return "null";
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (typeof value === "number") {
    return String(value);
  }
  if (typeof value === "string") {
    return escapeYamlString(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    const items = value.map((item) => {
      if (typeof item === "object" && item !== null && !Array.isArray(item)) {
        const objLines = toYamlObject(item as Record<string, unknown>, indent + "  ");
        const firstLine = objLines.split("\n")[0];
        const rest = objLines.split("\n").slice(1).join("\n");
        return `${indent}- ${firstLine}${rest ? "\n" + rest : ""}`;
      }
      return `${indent}- ${toYamlValue(item, indent + "  ")}`;
    });
    return "\n" + items.join("\n");
  }
  if (typeof value === "object") {
    return "\n" + toYamlObject(value as Record<string, unknown>, indent + "  ");
  }
  return String(value);
}

function toYamlObject(obj: Record<string, unknown>, indent: string = ""): string {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const escapedKey = /[:\s]/.test(key) ? `"${key}"` : key;
    if (value === null || value === undefined) {
      lines.push(`${indent}${escapedKey}: null`);
    } else if (typeof value === "object" && !Array.isArray(value)) {
      lines.push(`${indent}${escapedKey}:${toYamlValue(value, indent)}`);
    } else if (Array.isArray(value)) {
      if (value.length === 0) {
        lines.push(`${indent}${escapedKey}: []`);
      } else {
        lines.push(`${indent}${escapedKey}:${toYamlValue(value, indent)}`);
      }
    } else {
      lines.push(`${indent}${escapedKey}: ${toYamlValue(value, indent)}`);
    }
  }
  return lines.join("\n");
}

export function toYaml(data: Record<string, unknown>): string {
  return toYamlObject(data, "");
}

function flattenForTable(
  data: Record<string, unknown>,
  prefix: string = ""
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(data)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value === null || value === undefined) {
      result[fullKey] = "";
    } else if (Array.isArray(value)) {
      if (value.length === 0) {
        result[fullKey] = "";
      } else if (value.every((v) => typeof v !== "object" || v === null)) {
        result[fullKey] = value.map((v) => (v === null ? "" : String(v))).join("; ");
      } else {
        value.forEach((item, i) => {
          if (typeof item === "object" && item !== null) {
            const nested = flattenForTable(item as Record<string, unknown>, `${fullKey}[${i}]`);
            Object.assign(result, nested);
          } else {
            result[`${fullKey}[${i}]`] = item === null ? "" : String(item);
          }
        });
      }
    } else if (typeof value === "object") {
      const nested = flattenForTable(value as Record<string, unknown>, fullKey);
      Object.assign(result, nested);
    } else {
      result[fullKey] = String(value);
    }
  }
  return result;
}

function escapeCsvField(value: string): string {
  if (value.includes('"') || value.includes(",") || value.includes("\n") || value.includes("\r")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function escapeTsvField(value: string): string {
  return value.replace(/\t/g, " ").replace(/\n/g, " ").replace(/\r/g, "");
}

export function toCsv(data: Record<string, unknown>): string {
  const flat = flattenForTable(data);
  const headers = Object.keys(flat);
  const values = Object.values(flat);
  const headerRow = headers.map(escapeCsvField).join(",");
  const valueRow = values.map(escapeCsvField).join(",");
  return `${headerRow}\n${valueRow}`;
}

export function toTsv(data: Record<string, unknown>): string {
  const flat = flattenForTable(data);
  const headers = Object.keys(flat);
  const values = Object.values(flat);
  const headerRow = headers.map(escapeTsvField).join("\t");
  const valueRow = values.map(escapeTsvField).join("\t");
  return `${headerRow}\n${valueRow}`;
}

function escapeSqlString(value: string): string {
  return value.replace(/'/g, "''");
}

function toSqlValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "NULL";
  }
  if (typeof value === "boolean") {
    return value ? "TRUE" : "FALSE";
  }
  if (typeof value === "number") {
    return String(value);
  }
  if (typeof value === "string") {
    return `'${escapeSqlString(value)}'`;
  }
  if (Array.isArray(value) || typeof value === "object") {
    return `'${escapeSqlString(JSON.stringify(value))}'`;
  }
  return `'${escapeSqlString(String(value))}'`;
}

function sanitizeSqlColumn(name: string): string {
  const sanitized = name.replace(/[^a-zA-Z0-9_]/g, "_");
  if (/^[0-9]/.test(sanitized)) return `_${sanitized}`;
  return sanitized || "column";
}

export function toSql(data: Record<string, unknown>, tableName: string = "extracted_document"): string {
  const flat = flattenForTable(data);
  const columns = Object.keys(flat).map(sanitizeSqlColumn);
  const values = Object.values(flat).map(toSqlValue);
  
  const lines: string[] = [
    "-- Auto-generated INSERT statement for extracted document data",
    `-- Table: ${tableName}`,
    "",
    `INSERT INTO ${tableName} (`,
    `  ${columns.join(",\n  ")}`,
    `) VALUES (`,
    `  ${values.join(",\n  ")}`,
    ");",
  ];
  return lines.join("\n");
}

export function formatData(data: Record<string, unknown>, format: DataFormat): string {
  switch (format) {
    case "json":
      return JSON.stringify(data, null, 2);
    case "xml":
      return toXml(data);
    case "csv":
      return toCsv(data);
    case "yaml":
      return toYaml(data);
    case "tsv":
      return toTsv(data);
    case "sql":
      return toSql(data);
  }
}

export function countLines(content: string): number {
  return content.split("\n").length;
}

export function countBytes(content: string): number {
  return new TextEncoder().encode(content).length;
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
