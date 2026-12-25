import {
  type ColumnDef,
  type ColumnFiltersState,
  type SortingState,
  type VisibilityState,
  type PaginationState,
  type Updater,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";

type DataTableSortOption = {
  label: string;
  column: string;
};

type DataTableFilterOption = {
  label: string;
  value: string;
};

type DataTableFilter = {
  label: string;
  column: string;
  options: DataTableFilterOption[];
};

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];

  searchColumn?: string;
  searchPlaceholder?: string;
  pageSize?: number;
  pageSizeOptions?: number[];
  showPagination?: boolean;
  showPageSizeSelector?: boolean;
  title: string;
  showHeader?: boolean;
  showTitle?: boolean;
  sortOptions?: DataTableSortOption[];
  defaultSort?: {
    column: string;
    direction: "asc" | "desc";
  };
  filters?: DataTableFilter[];
  hiddenColumns?: string[];
  paginationKey?: string;
  /** Shows each row as this card below the xl breakpoint, where a wide table doesn't fit. */
  renderCard?: (row: TData) => ReactNode;
}

export function DataTable<TData, TValue>({
  columns,
  data,
  searchColumn,
  searchPlaceholder = "Search...",
  pageSize = 10,
  pageSizeOptions = [10, 20, 50, 100],
  showPagination = true,
  showPageSizeSelector = false,
  title,
  showHeader = true,
  showTitle = true,
  sortOptions = [],
  defaultSort,
  filters = [],
  hiddenColumns = [],
  paginationKey = title,
  renderCard,
}: DataTableProps<TData, TValue>) {
  const [searchParams, setSearchParams] = useSearchParams();
  const pageKey = `table.${paginationKey}.page`;
  const sizeKey = `table.${paginationKey}.size`;
  const requestedPage = Number(searchParams.get(pageKey) ?? 1);
  const requestedSize = Number(searchParams.get(sizeKey) ?? pageSize);
  const pagination: PaginationState = {
    pageIndex: Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage - 1 : 0,
    pageSize: Number.isSafeInteger(requestedSize) && requestedSize > 0 &&
      (requestedSize === pageSize || pageSizeOptions.includes(requestedSize)) ? requestedSize : pageSize,
  };
  const updatePagination = (updater: Updater<PaginationState>, replace = false) => {
    const next = typeof updater === "function" ? updater(pagination) : updater;
    if (next.pageIndex === pagination.pageIndex && next.pageSize === pagination.pageSize) return;
    setSearchParams((current) => {
      const params = new URLSearchParams(current);
      if (next.pageIndex === 0) params.delete(pageKey);
      else params.set(pageKey, String(next.pageIndex + 1));
      if (next.pageSize === pageSize) params.delete(sizeKey);
      else params.set(sizeKey, String(next.pageSize));
      return params;
    }, { replace, preventScrollReset: true });
  };
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [rowSelection, setRowSelection] = useState({});
  const [sorting, setSorting] = useState<SortingState>(() => {
    if (defaultSort) {
      return [
        {
          id: defaultSort.column,
          desc: defaultSort.direction === "desc",
        },
      ];
    }

    if (sortOptions.length > 0) {
      return [{ id: sortOptions[0].column, desc: false }];
    }

    return [];
  });
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(
    () => Object.fromEntries(hiddenColumns.map((col) => [col, false]))
  );
  const [activeFilters, setActiveFilters] = useState<Record<string, string>>(
    () => Object.fromEntries(filters.map((filter) => [filter.column, "all"]))
  );

  const table = useReactTable({
    data,
    columns,
    state: {
      columnFilters,
      rowSelection,
      sorting,
      columnVisibility,
      pagination,
    },
    onPaginationChange: updatePagination,
    autoResetPageIndex: false,
    onColumnFiltersChange: (updater) => {
      setColumnFilters(updater);
      updatePagination({ ...pagination, pageIndex: 0 }, true);
    },
    onRowSelectionChange: setRowSelection,
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    initialState: {
      pagination: { pageSize },
    },
  });

  const currentSortColumn = sorting[0]?.id ?? "";
  const currentSortDirection = sorting[0]?.desc ? "desc" : "asc";
  const filteredRowCount = table.getFilteredRowModel().rows.length;
  const lastPageIndex = Math.max(0, Math.ceil(filteredRowCount / pagination.pageSize) - 1);

  useEffect(() => {
    // An empty array can be a temporary loading state; preserve the saved page.
    if (data.length > 0 && pagination.pageIndex > lastPageIndex) {
      updatePagination({ ...pagination, pageIndex: lastPageIndex }, true);
    }
  }, [data.length, pagination.pageIndex, pagination.pageSize, lastPageIndex]);

  return (
    <div>
      {showHeader && (
        <div className={`flex items-center ${showTitle ? "justify-between" : "justify-start"}`}>
          {showTitle ? <h1 className="text-3xl font-bold">{title}</h1> : null}
          <div className={`flex items-center gap-2 ${showTitle ? "flex-wrap justify-end" : "w-full flex-nowrap justify-start overflow-x-auto"}`}>
            {filters.map((filter) => (
              <Select
                key={filter.column}
                value={activeFilters[filter.column] ?? "all"}
                onValueChange={(value) => {
                  setActiveFilters((prev) => ({
                    ...prev,
                    [filter.column]: value,
                  }));
                  table
                    .getColumn(filter.column)
                    ?.setFilterValue(value === "all" ? undefined : value);
                }}
              >
                <SelectTrigger className="w-[180px] bg-card">
                  <SelectValue placeholder={filter.label} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All {filter.label}</SelectItem>
                  {filter.options.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ))}

            {sortOptions.length > 0 && (
              <>
                <Select
                  value={currentSortColumn}
                  onValueChange={(column) => {
                    setSorting((prev) => {
                      const desc = prev[0]?.desc ?? false;
                      return [{ id: column, desc }];
                    });
                  }}
                >
                  <SelectTrigger className="w-[190px] bg-card">
                    <SelectValue placeholder="Sort by" />
                  </SelectTrigger>
                  <SelectContent>
                    {sortOptions.map((option) => (
                      <SelectItem key={option.column} value={option.column}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  value={currentSortDirection}
                  onValueChange={(direction) => {
                    setSorting((prev) => {
                      const column = prev[0]?.id ?? sortOptions[0].column;
                      return [{ id: column, desc: direction === "desc" }];
                    });
                  }}
                >
                  <SelectTrigger className="w-[170px] bg-card">
                    <SelectValue placeholder="Order" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="desc">Newest / Z to A</SelectItem>
                    <SelectItem value="asc">Oldest / A to Z</SelectItem>
                  </SelectContent>
                </Select>
              </>
            )}

            {searchColumn && (
              <Input
                placeholder={searchPlaceholder}
                value={
                  (table.getColumn(searchColumn)?.getFilterValue() as string) ??
                  ""
                }
                onChange={(e) =>
                  table.getColumn(searchColumn)?.setFilterValue(e.target.value)
                }
                className={showTitle ? "max-w-sm bg-card" : "w-60 max-w-none shrink-0 bg-card"}
              />
            )}
          </div>
        </div>
      )}

      {renderCard && (
        <div className="my-6 grid gap-3 xl:hidden">
          {table.getRowModel().rows.length ? (
            table.getRowModel().rows.map((row) => (
              <div key={row.id} className="rounded-lg border bg-card p-4">
                {renderCard(row.original)}
              </div>
            ))
          ) : (
            <div className="rounded-lg border bg-card py-10 text-center text-sm text-muted-foreground">
              No results found
            </div>
          )}
        </div>
      )}

      <div className={renderCard ? "hidden xl:block" : undefined}>
      <Table className="my-6">
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <TableHead
                  key={header.id}
                  className="py-4 bg-card hover:bg-card font-bold"
                >
                  {header.isPlaceholder
                    ? null
                    : flexRender(
                        header.column.columnDef.header,
                        header.getContext()
                      )}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>

        <TableBody>
          {table.getRowModel().rows.length ? (
            table.getRowModel().rows.map((row) => (
              <TableRow
                key={row.id}
                data-state={row.getIsSelected() && "selected"}
              >
                {row.getVisibleCells().map((cell) => (
                  <TableCell
                    key={cell.id}
                    className="py-2 bg-card hover:bg-card"
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow className="bg-card hover:bg-card">
              <TableCell
                colSpan={columns.length}
                className="h-24 text-center text-muted-foreground"
              >
                No results found
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      </div>

      {showPagination &&
        (table.getPageCount() > 1 || showPageSizeSelector) && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span>
                Page {table.getState().pagination.pageIndex + 1} of{" "}
                {Math.max(table.getPageCount(), 1)}
              </span>
              <span>|</span>
              <span>{table.getFilteredRowModel().rows.length} rows</span>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {showPageSizeSelector && (
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">
                    Rows per page
                  </span>
                  <Select
                    value={`${table.getState().pagination.pageSize}`}
                    onValueChange={(value) => {
                      table.setPagination({ pageIndex: 0, pageSize: Number(value) });
                    }}
                  >
                    <SelectTrigger className="w-[90px] bg-card">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {pageSizeOptions.map((option) => (
                        <SelectItem key={option} value={`${option}`}>
                          {option}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <Button
                onClick={() => table.previousPage()}
                disabled={!table.getCanPreviousPage()}
              >
                <ChevronLeft />
                Prev
              </Button>

              <Button
                onClick={() => table.nextPage()}
                disabled={!table.getCanNextPage()}
              >
                Next
                <ChevronRight />
              </Button>
            </div>
          </div>
        )}
    </div>
  );
}
