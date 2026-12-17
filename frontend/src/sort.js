// numeric: APP-9 comes before APP-10
const text = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/** Sorted copy of `rows` by value(row); dir is 1 or -1. Empty (null) values always go last. */
export function sortRows(rows, value, dir) {
  return rows.map((row) => ({ row, v: value(row) })).sort((a, b) => {
    if (a.v == null || b.v == null) return (a.v == null) - (b.v == null)
    return dir * (typeof a.v === 'string' ? text.compare(a.v, b.v) : a.v - b.v)
  }).map((x) => x.row)
}
