export async function readPages<T>(
  fetchPage: (first: number, last: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
) {
  const pageSize = 200;
  const rows: T[] = [];
  for (let first = 0; ; first += pageSize) {
    const { data, error } = await fetchPage(first, first + pageSize - 1);
    if (error || !data) throw new Error("The records could not be loaded.");
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}
