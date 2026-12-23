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
