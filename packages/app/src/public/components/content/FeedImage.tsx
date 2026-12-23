interface Props {
  src: string
  alt: string
  /** Intrinsic size hint: reserves the box before the image loads (CLS, FR-072). Left out when unknown. */
  width?: number
  height?: number
  /** The first image of the page loads eagerly with high priority (LCP); the rest lazily. */
  eager?: boolean
  className?: string
}

export default function FeedImage({ src, alt, width, height, eager = false, className }: Props) {
  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={eager ? undefined : 'lazy'}
      fetchPriority={eager ? 'high' : undefined}
      decoding="async"
      className={className}
    />
  )
}
