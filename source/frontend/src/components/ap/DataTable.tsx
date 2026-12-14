import { useMemo, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn, EmptyState, PillButton } from "./Kit";

export interface Column<T> {
  key: string;
  header: string;
  className?: string;
  cell: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  pageSize?: number;
  emptyTitle?: string;
  emptyDescription?: string;
}

export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  onRowClick,
  pageSize = 8,
  emptyTitle = "No records found",
  emptyDescription = "Adjust filters or trigger a new operation to populate this view.",
}: DataTableProps<T>) {
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const clamped = Math.min(page, pageCount - 1);
  const visible = useMemo(
    () => rows.slice(clamped * pageSize, clamped * pageSize + pageSize),
    [rows, clamped, pageSize],
  );

  if (rows.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div className="min-w-0 w-full">
      <div
        tabIndex={0}
        role="region"
        aria-label={caption}
        className="w-full max-w-full overflow-x-auto rounded-2xl border bg-card shadow-xs"
      >
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b bg-secondary/45">
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={cn(
                    "whitespace-nowrap px-4 py-3 text-xs font-medium text-muted-foreground",
                    c.className,
                  )}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {visible.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  "transition-colors hover:bg-secondary/35",
                  onRowClick && "cursor-pointer",
                )}
              >
                {columns.map((c) => (
                  <td key={c.key} className={cn("px-4 py-3 align-middle", c.className)}>
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pageCount > 1 && (
        <div className="mt-3 flex items-center justify-end gap-2 text-xs text-muted-foreground">
          <span>
            {clamped * pageSize + 1}–{Math.min(rows.length, clamped * pageSize + pageSize)} of {rows.length}
          </span>
          <PillButton
            variant="outline"
            size="sm"
            className="size-8 px-0"
            disabled={clamped === 0}
            onClick={() => setPage(clamped - 1)}
            aria-label="Previous page"
          >
            <ChevronLeft className="size-4" />
          </PillButton>
          <PillButton
            variant="outline"
            size="sm"
            className="size-8 px-0"
            disabled={clamped >= pageCount - 1}
            onClick={() => setPage(clamped + 1)}
            aria-label="Next page"
          >
            <ChevronRight className="size-4" />
          </PillButton>
        </div>
      )}
    </div>
  );
}
