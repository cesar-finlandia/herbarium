"use client";
import * as React from "react";
import { EmptyState } from "../states/EmptyState.js";

type TableColumn = { key: string; header: string; sortable?: boolean };
type TableProps = {
  columns: TableColumn[];
  rows: Record<string, unknown>[];
  caption?: string;
};

const cellStyle: React.CSSProperties = {
  padding: "8px 12px",
  textAlign: "left",
  borderBottom: "1px solid var(--color-border)",
  maxWidth: "320px",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  overflowWrap: "anywhere",
  wordBreak: "break-word",
};

const tableWrapperStyle: React.CSSProperties = {
  width: "100%",
  overflowX: "auto",
  overflowWrap: "anywhere",
  maxWidth: "100%",
};

function truncateHostile(value: unknown): { display: React.ReactNode; title?: string } {
  if (value == null) return { display: "" };
  const str = String(value);
  if (str.length > 5000) {
    return { display: str.slice(0, 5000) + "...", title: str };
  }
  if (str.length > 100) return { display: str, title: str };
  return { display: str };
}

export function Table(props: TableProps): JSX.Element {
  const { columns, rows, caption } = props;
  const safeColumns = Array.isArray(columns) ? columns : [];
  const safeRows = Array.isArray(rows) ? rows : [];

  // Hostile array: paginate indication handled by DataTable; Table just renders all but ensures no throw
  return (
    <div style={tableWrapperStyle} data-testid="table-wrapper">
      <table
        style={{ width: "100%", borderCollapse: "collapse", overflowWrap: "anywhere", maxWidth: "100%" }}
        data-testid="table"
      >
        {caption ? <caption style={{ captionSide: "top", padding: "8px", fontWeight: 600 }}>{caption}</caption> : null}
        <thead>
          <tr>
            {safeColumns.map((col) => (
              <th
                key={col.key}
                scope="col"
                style={{
                  ...cellStyle,
                  fontWeight: 600,
                  background: "var(--color-muted)",
                  whiteSpace: "nowrap",
                }}
                aria-sort={col.sortable ? "none" : undefined}
              >
                {col.sortable ? (
                  <button
                    type="button"
                    aria-sort="none"
                    style={{
                      background: "transparent",
                      border: "none",
                      cursor: "pointer",
                      fontWeight: 600,
                      padding: 0,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                    }}
                  >
                    <span style={{ overflowWrap: "anywhere" }}>{col.header}</span>
                    <span aria-hidden="true" style={{ fontSize: "12px" }}>
                      ↕
                    </span>
                  </button>
                ) : (
                  <span style={{ overflowWrap: "anywhere" }}>{col.header}</span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {safeRows.map((row, idx) => {
            const key = row.id != null ? String(row.id) : `row-${idx}`;
            return (
              <tr key={key}>
                {safeColumns.map((col) => {
                  const raw = row[col.key];
                  const { display, title } = truncateHostile(raw);
                  return (
                    <td
                      key={col.key}
                      {...(title ? { title } : {})}
                      style={{
                        ...cellStyle,
                        maxWidth: "320px",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        overflowWrap: "anywhere",
                        whiteSpace: "nowrap",
                      }}
                    >
                      <span
                        style={{
                          display: "block",
                          maxWidth: "320px",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {display as string}
                      </span>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {safeRows.length === 0 ? (
        <div data-testid="table-empty">
          <EmptyState title="No data" description="There is nothing to show yet." />
        </div>
      ) : null}
    </div>
  );
}
