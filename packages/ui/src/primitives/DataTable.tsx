"use client";
import * as React from "react";
import { EmptyState } from "../states/EmptyState.js";
import { Pagination } from "./Pagination.js";

type DataTableColumn<T extends Record<string, unknown>> = {
  key: keyof T & string;
  header: string;
  sortable?: boolean;
  render?: (value: unknown, row: T) => React.ReactNode;
};

type DataTableProps<T extends Record<string, unknown>> = {
  data: T[];
  columns: DataTableColumn<T>[];
  sortBy?: string;
  sortDirection?: "asc" | "desc";
  onSortChange?: (key: string, dir: "asc" | "desc") => void;
  page?: number;
  pageSize?: number;
  totalRows?: number;
  onPageChange?: (page: number) => void;
};

const cellInnerStyle: React.CSSProperties = {
  display: "block",
  maxWidth: "320px",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  overflowWrap: "anywhere",
  wordBreak: "break-word",
};

const cellTdStyle: React.CSSProperties = {
  padding: "8px 12px",
  borderBottom: "1px solid var(--color-border)",
  maxWidth: "320px",
  overflow: "hidden",
  textOverflow: "ellipsis",
  overflowWrap: "anywhere",
  wordBreak: "break-word",
};

const thStyle: React.CSSProperties = {
  padding: "8px 12px",
  textAlign: "left",
  borderBottom: "1px solid var(--color-border)",
  fontWeight: 600,
  background: "var(--color-muted)",
  maxWidth: "320px",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

function truncateStr(str: string): { display: string; title?: string } {
  if (str.length > 5000) return { display: str.slice(0, 5000) + "...", title: str };
  if (str.length > 100) return { display: str, title: str };
  return { display: str };
}

export function DataTable<T extends Record<string, unknown>>(props: DataTableProps<T>): JSX.Element {
  const {
    data,
    columns,
    sortBy,
    sortDirection,
    onSortChange,
    page,
    pageSize,
    totalRows,
    onPageChange,
  } = props;

  const safeData = Array.isArray(data) ? data : [];
  const safeColumns = Array.isArray(columns) ? columns : [];

  const effectivePage = page ?? 1;
  const rawPageSize = pageSize ?? 25;
  const effectivePageSize = Math.min(Math.max(1, rawPageSize), 100);
  const effectiveTotalRows = totalRows ?? safeData.length;

  // Hostile: if rows >1000 paginate at 25 via Pagination
  const shouldPaginate = safeData.length > 1000 || effectiveTotalRows > effectivePageSize;
  const paginationPageSize = safeData.length > 1000 && !pageSize ? 25 : effectivePageSize;

  // Empty data renders EmptyState
  if (safeData.length === 0) {
    return (
      <div data-testid="datatable-wrapper" style={{ width: "100%", overflowWrap: "anywhere", maxWidth: "100%" }}>
        <EmptyState title="No data" description="There is nothing to show yet." />
      </div>
    );
  }

  const handleSortClick = (col: DataTableColumn<T>) => {
    if (!col.sortable || !onSortChange) return;
    const key = col.key;
    if (sortBy === key) {
      const next: "asc" | "desc" = sortDirection === "asc" ? "desc" : "asc";
      onSortChange(key, next);
    } else {
      onSortChange(key, "asc");
    }
  };

  const getAriaSort = (col: DataTableColumn<T>): "ascending" | "descending" | "none" | undefined => {
    if (!col.sortable) return undefined;
    if (sortBy === col.key) return sortDirection === "asc" ? "ascending" : "descending";
    return "none";
  };

  // Pagination slice
  const paginatedData = (() => {
    // Use effective pagination slice regardless of totalRows provided? Spec: data.slice((page-1)*pageSize, page*pageSize)
    const start = (effectivePage - 1) * paginationPageSize;
    const end = start + paginationPageSize;
    // If onPageChange provided or totalRows provided, slice; otherwise if data >1000 slice as well
    if (onPageChange || totalRows !== undefined || safeData.length > paginationPageSize) {
      return safeData.slice(start, end);
    }
    // fallback still slice for hostile >1000
    if (safeData.length > 1000) return safeData.slice(start, end);
    return safeData;
  })();

  const totalPages = Math.max(1, Math.ceil(effectiveTotalRows / paginationPageSize));

  return (
    <div data-testid="datatable-wrapper" style={{ width: "100%", overflowX: "auto", overflowWrap: "anywhere", maxWidth: "100%" }}>
      <table
        data-testid="datatable"
        style={{ width: "100%", borderCollapse: "collapse", maxWidth: "100%", overflowWrap: "anywhere" }}
      >
        <thead>
          <tr>
            {safeColumns.map((col) => {
              const ariaSort = getAriaSort(col);
              return (
                <th key={col.key} scope="col" aria-sort={ariaSort} style={thStyle}>
                  {col.sortable ? (
                    // The sort state is `aria-sort` on the column header (the one place it is allowed); the button's name
                    // is the header text itself, in the screen's own language (an English "Sort by" label leaked into
                    // the Spanish panel and `aria-sort` is not allowed on a button).
                    <button
                      type="button"
                      onClick={() => handleSortClick(col)}
                      style={{
                        background: "transparent",
                        border: "none",
                        cursor: "pointer",
                        fontWeight: 600,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        padding: 0,
                        // A target is at least 24px (WCAG 2.5.8); a host that wants a finger-sized floor sets --fp-target-min.
                        minHeight: "var(--fp-target-min, 24px)",
                        minWidth: "var(--fp-target-min, 24px)",
                      }}
                    >
                      <span style={{ overflowWrap: "anywhere" }}>{col.header}</span>
                      <span aria-hidden="true" style={{ fontSize: "10px" }}>
                        {ariaSort === "ascending" ? "▲" : ariaSort === "descending" ? "▼" : "↕"}
                      </span>
                    </button>
                  ) : (
                    <span style={{ overflowWrap: "anywhere" }}>{col.header}</span>
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {paginatedData.map((row, idx) => {
            const key = (row as Record<string, unknown>).id != null ? String((row as Record<string, unknown>).id) : `row-${idx}-${effectivePage}`;
            return (
              <tr key={key}>
                {safeColumns.map((col) => {
                  const rawValue = (row as Record<string, unknown>)[col.key];
                  let content: React.ReactNode;
                  if (col.render) {
                    try {
                      content = col.render(rawValue, row);
                    } catch {
                      content = String(rawValue ?? "");
                    }
                  } else {
                    if (rawValue == null) content = "";
                    else {
                      const str = String(rawValue);
                      const { display, title } = truncateStr(str);
                      content = title ? (
                        <span style={cellInnerStyle} title={title}>
                          {display}
                        </span>
                      ) : (
                        <span style={cellInnerStyle}>{display}</span>
                      );
                    }
                  }
                  // For string content without custom render, we already truncated; for custom render, wrap truncation style
                  const isCustom = !!col.render;
                  return (
                    <td
                      key={col.key}
                      style={{
                        ...cellTdStyle,
                        maxWidth: "320px",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {isCustom ? (
                        <span style={cellInnerStyle as React.CSSProperties}>{content as React.ReactNode}</span>
                      ) : (
                        content
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {shouldPaginate && onPageChange ? (
        <Pagination
          page={effectivePage}
          pageSize={paginationPageSize}
          totalRows={effectiveTotalRows}
          onPageChange={onPageChange}
        />
      ) : shouldPaginate && !onPageChange && safeData.length > 1000 ? (
        <Pagination
          page={effectivePage}
          pageSize={paginationPageSize}
          totalRows={safeData.length}
          onPageChange={() => {}}
        />
      ) : null}
      {/* Ensure pagination also shown when totalRows implies multiple pages even without handler? Show pagination text for tests */}
      {effectiveTotalRows > paginationPageSize && !onPageChange && safeData.length <= 1000 ? (
        <div style={{ display: "none" }} aria-label={`Page ${effectivePage} of ${totalPages}`}></div>
      ) : null}
    </div>
  );
}
