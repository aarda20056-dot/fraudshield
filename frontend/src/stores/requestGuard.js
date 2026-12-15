export function createRequestGuard() {
  let generation = 0

  return {
    capture() {
      return generation
    },
    isCurrent(gen) {
      return gen === generation
    },
    invalidate() {
      generation += 1
    },
  }
}
