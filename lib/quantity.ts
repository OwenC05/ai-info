/** A number and the thing it counts, kept on one line by a non-breaking space: "25 minutes", "7 stories". */
export const quantity = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`;
