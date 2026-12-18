// While someone is reading or copying the setup prompt, the reels hold still, so the prompt doesn't change under them.
let holds = 0

export const holdReels = (): void => {
  holds += 1
}

export const releaseReels = (): void => {
  holds = Math.max(0, holds - 1)
}

export const reelsHeld = (): boolean => holds > 0
