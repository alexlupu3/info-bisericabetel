/** Romanian names of the stored content states and types. Stored values and the API stay in English. */
const STATE_LABELS: Record<string, string> = {
  draft: 'Ciornă',
  published: 'Publicat',
  archived: 'Arhivat',
  deleted: 'Șters',
}

const TYPE_LABELS: Record<string, string> = {
  card: 'Card',
  richtext: 'Text',
  poster: 'Poster',
  video: 'Video',
}

/** A value without a label is shown as stored. */
export const stateLabel = (state: string) => STATE_LABELS[state] ?? state
export const typeLabel = (type: string) => TYPE_LABELS[type] ?? type

/** A Romanian count: "1 element", "2 elemente", "20 de elemente" ("de" when the last two digits are 0 or 20–99). */
export function countLabel(n: number, one: string, many: string): string {
  if (n === 1) return `1 ${one}`
  const rest = n % 100
  return n === 0 || (rest >= 1 && rest <= 19) ? `${n} ${many}` : `${n} de ${many}`
}
