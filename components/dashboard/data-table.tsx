"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { FileText, ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";

export interface Column<T> {
  key: string;
  header: string;
  className?: string;
  sortKey?: string;
  /** Show this column as the card title in the phone layout (defaults to the first labelled column). */
  primary?: boolean;
  /** Hide this column in the phone card layout. */
  hideOnMobile?: boolean;
  render: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  loading?: boolean;
  emptyMessage?: string;
  emptyAction?: { label: string; onClick: () => void };
  onRowClick?: (row: T) => void;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  onSort?: (key: string) => void;
}

function isSelectColumn<T>(col: Column<T>) {
  return col.key === "select" || col.key === "checkbox";
}

function isActionColumn<T>(col: Column<T>) {
  return col.header === "" && !isSelectColumn(col);
}

function EmptyBlock({
  message,
  action,
}: {
  message: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="flex flex-col items-center gap-3">
      <FileText className="size-8 text-muted-foreground/30" />
      <p className="text-[13px] text-muted-foreground">{message}</p>
      {action && (
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs"
          onClick={action.onClick}
        >
          {action.label}
        </Button>
      )}
    </div>
  );
}

export function DataTable<T>({
  columns,
  data,
  loading,
  emptyMessage = "No data found.",
  emptyAction,
  onRowClick,
  sortBy,
  sortOrder,
  onSort,
}: DataTableProps<T>) {
  const skeletonWidths = ["w-24", "w-32", "w-20", "w-28", "w-16"];

  const selectCol = columns.find(isSelectColumn);
  const actionCols = columns.filter(isActionColumn);
  const contentCols = columns.filter(
    (c) => !isSelectColumn(c) && !isActionColumn(c)
  );
  const primaryCol = contentCols.find((c) => c.primary) ?? contentCols[0];
  const detailCols = contentCols.filter(
    (c) => c !== primaryCol && !c.hideOnMobile
  );
  const hasCorner = Boolean(selectCol) || actionCols.length > 0;

  function renderHeader(col: Column<T>) {
    if (col.sortKey && onSort) {
      const isActive = sortBy === col.sortKey;
      return (
        <button
          onClick={() => onSort(col.sortKey!)}
          className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
        >
          {col.header}
          {isActive ? (
            sortOrder === "asc" ? (
              <ArrowUp className="size-3" />
            ) : (
              <ArrowDown className="size-3" />
            )
          ) : (
            <ArrowUpDown className="size-3 opacity-40" />
          )}
        </button>
      );
    }
    return col.header;
  }

  function renderCorner(row: T) {
    if (!hasCorner) return null;
    return (
      <div
        className="flex shrink-0 items-center gap-1"
        onClick={(e) => e.stopPropagation()}
      >
        {selectCol && <span className="flex items-center">{selectCol.render(row)}</span>}
        {actionCols.map((col) => (
          <span key={col.key} className="flex items-center">
            {col.render(row)}
          </span>
        ))}
      </div>
    );
  }

  /* ---------------------------------------------------------------- */
  /*  Phone layout (< md): one compact card per row                    */
  /* ---------------------------------------------------------------- */
  const mobileCards = loading ? (
    <div className="space-y-2 md:hidden">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="rounded-lg border bg-card p-3">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-10" />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3 w-16" />
          </div>
        </div>
      ))}
    </div>
  ) : data.length === 0 ? (
    <div className="rounded-lg border bg-card px-4 py-10 md:hidden">
      <EmptyBlock message={emptyMessage} action={emptyAction} />
    </div>
  ) : (
    <div className="space-y-2 md:hidden">
      {data.map((row, i) => (
        <div
          key={i}
          role={onRowClick ? "button" : undefined}
          tabIndex={onRowClick ? 0 : undefined}
          onClick={() => onRowClick?.(row)}
          onKeyDown={(e) => {
            if (!onRowClick) return;
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onRowClick(row);
            }
          }}
          className={cn(
            "rounded-lg border bg-card p-3 transition-colors",
            onRowClick &&
              "cursor-pointer active:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1 break-words text-sm font-medium [&_*]:whitespace-normal">
              {primaryCol ? primaryCol.render(row) : null}
            </div>
            {renderCorner(row)}
          </div>
          {detailCols.length > 0 && (
            <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-border/60 pt-2.5">
              {detailCols.map((col) => (
                <div
                  key={col.key}
                  className={cn(
                    "min-w-0",
                    col.className?.includes("text-right") && "text-right"
                  )}
                >
                  <dt className="text-[10px] font-medium uppercase leading-tight tracking-wide text-muted-foreground">
                    {col.header}
                  </dt>
                  <dd className="mt-0.5 break-words text-[13px] leading-snug [&_*]:whitespace-normal">
                    {col.render(row)}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      ))}
    </div>
  );

  /* ---------------------------------------------------------------- */
  /*  Tablet / desktop layout (md+): the real table                    */
  /* ---------------------------------------------------------------- */
  const desktopTable = loading ? (
    <div className="hidden overflow-hidden overflow-x-auto rounded-lg border md:block">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50 hover:bg-muted/50">
            {columns.map((col) => (
              <TableHead
                key={col.key}
                className={cn(
                  "h-10 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground",
                  col.className
                )}
              >
                {col.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {Array.from({ length: 5 }).map((_, i) => (
            <TableRow key={i} className="h-12">
              {columns.map((col, ci) => (
                <TableCell key={col.key}>
                  <Skeleton
                    className={`h-4 ${skeletonWidths[ci % skeletonWidths.length]}`}
                  />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  ) : (
    <div className="hidden overflow-hidden overflow-x-auto rounded-lg border md:block">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50 hover:bg-muted/50">
            {columns.map((col) => (
              <TableHead
                key={col.key}
                className={cn(
                  "h-10 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground",
                  col.className
                )}
              >
                {renderHeader(col)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.length === 0 ? (
            <TableRow>
              <TableCell colSpan={columns.length} className="py-12 text-center">
                <EmptyBlock message={emptyMessage} action={emptyAction} />
              </TableCell>
            </TableRow>
          ) : (
            data.map((row, i) => (
              <TableRow
                key={i}
                onClick={() => onRowClick?.(row)}
                className={cn(
                  "h-12 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/50",
                  onRowClick && "cursor-pointer"
                )}
              >
                {columns.map((col) => (
                  <TableCell
                    key={col.key}
                    className={cn("text-[13px]", col.className)}
                  >
                    {col.render(row)}
                  </TableCell>
                ))}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );

  return (
    <>
      {mobileCards}
      {desktopTable}
    </>
  );
}
