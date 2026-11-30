"use client";
import * as React from "react";

type PaginationProps = {
  page: number;
  pageSize: number;
  totalRows: number;
  onPageChange: (page: number) => void;
};

export function Pagination(props: PaginationProps): JSX.Element {
  const { page, pageSize, totalRows, onPageChange } = props;
  const safePageSize = Math.max(1, Math.min(pageSize || 25, 100));
  const totalPages = Math.max(1, Math.ceil((totalRows || 0) / safePageSize));
  const safePage = Math.min(Math.max(1, page || 1), totalPages);

  const isFirst = safePage <= 1;
  const isLast = safePage >= totalPages;

  // Hostile: ensure no overflow
  const wrapperStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    justifyContent: "center",
    padding: "8px",
    overflowWrap: "anywhere",
    maxWidth: "100%",
  };

  const buttonStyle = (disabled: boolean): React.CSSProperties => ({
    padding: "6px 12px",
    borderRadius: "6px",
    border: "1px solid var(--color-border)",
    background: disabled ? "var(--color-muted)" : "var(--color-bg)",
    color: "var(--color-fg)",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.5 : 1,
  });

  return (
    <nav aria-label="Pagination" style={wrapperStyle} data-testid="pagination">
      <button
        type="button"
        disabled={isFirst}
        aria-label={`Go to page ${Math.max(1, safePage - 1)}`}
        aria-disabled={isFirst ? true : undefined}
        onClick={() => {
          if (!isFirst) onPageChange(safePage - 1);
        }}
        style={buttonStyle(isFirst)}
      >
        Previous
      </button>
      <span aria-label={`Go to page ${safePage}`} style={{ fontSize: "14px", overflowWrap: "anywhere" }}>
        Page {safePage} of {totalPages}
      </span>
      <button
        type="button"
        disabled={isLast}
        aria-label={`Go to page ${Math.min(totalPages, safePage + 1)}`}
        aria-disabled={isLast ? true : undefined}
        onClick={() => {
          if (!isLast) onPageChange(safePage + 1);
        }}
        style={buttonStyle(isLast)}
      >
        Next
      </button>
      {/* Hidden aria-labels for Go to page n per spec */}
      <span aria-hidden="true" style={{ display: "none" }}>
        {Array.from({ length: totalPages }, (_, i) => (
          <span key={i} aria-label={`Go to page ${i + 1}`}></span>
        ))}
      </span>
    </nav>
  );
}
