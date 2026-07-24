import { useCallback, useMemo, useState } from 'react';

export type SortDirection = 'asc' | 'desc';

export interface TableSortState<T extends string> {
  column: T | null;
  direction: SortDirection | null;
}

export function useTableSort<T extends string>() {
  const [sort, setSort] = useState<TableSortState<T>>({
    column: null,
    direction: null,
  });

  const toggleSort = useCallback((column: T) => {
    setSort(current => {
      if (current.column !== column) {
        return { column, direction: 'asc' };
      }
      if (current.direction === 'asc') {
        return { column, direction: 'desc' };
      }
      return { column: null, direction: null };
    });
  }, []);

  return { sort, toggleSort };
}

export function sortRecords<T>(
  records: T[],
  sort: TableSortState<string>,
  getValue: (record: T, column: string) => string | number
): T[] {
  if (!sort.column || !sort.direction) {
    return records;
  }

  const column = sort.column;
  const direction = sort.direction;

  return [...records].sort((left, right) => {
    const leftValue = getValue(left, column);
    const rightValue = getValue(right, column);

    let comparison = 0;
    if (typeof leftValue === 'number' && typeof rightValue === 'number') {
      comparison = leftValue - rightValue;
    } else {
      comparison = String(leftValue).localeCompare(String(rightValue), undefined, {
        numeric: true,
        sensitivity: 'base',
      });
    }

    return direction === 'asc' ? comparison : -comparison;
  });
}

export function useSortedRecords<T>(
  records: T[],
  sort: TableSortState<string>,
  getValue: (record: T, column: string) => string | number
) {
  return useMemo(() => sortRecords(records, sort, getValue), [records, sort, getValue]);
}
