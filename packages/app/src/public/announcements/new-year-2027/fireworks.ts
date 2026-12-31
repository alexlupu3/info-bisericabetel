import confetti from 'canvas-confetti'

const DURATION_MS = 12000
/** Random pause between bursts. Never shorten it to under half a second (flashing, WCAG 2.3.1). */
const PAUSE_MIN_MS = 500
const PAUSE_MAX_MS = 2500

const between = (min: number, max: number) => min + Math.random() * (max - min)

/**
 * Fireworks on `canvas` for about twelve seconds. `nextColour` is asked before every burst.
 * Returns a function that stops them and clears the canvas.
 */
export function startFireworks(canvas: HTMLCanvasElement, nextColour: () => string): () => void {
  // On our own canvas: the library's default one would lie behind the modal dialog.
  const fire = confetti.create(canvas, { resize: true, disableForReducedMotion: true })
  const endsAt = performance.now() + DURATION_MS

  let timer: number | undefined

  const burst = () => {
    if (performance.now() > endsAt) return
    timer = window.setTimeout(burst, between(PAUSE_MIN_MS, PAUSE_MAX_MS))
    if (document.hidden) return
    const colour = nextColour()
    const shared = {
      origin: { x: between(0.12, 0.88), y: between(0.12, 0.5) },
      spread: 360,
      gravity: 0.6,
      decay: 0.92,
      shapes: ['circle' as const],
    }
    // A coloured shell around a smaller white heart.
    void fire({ ...shared, particleCount: 70, startVelocity: 30, ticks: 110, scalar: 0.7, colors: [colour, colour, '#ffffff'] })
    void fire({ ...shared, particleCount: 25, startVelocity: 15, ticks: 80, scalar: 0.5, colors: ['#ffffff'] })
  }

  burst()

  return () => {
    window.clearTimeout(timer)
    fire.reset()
  }
}
