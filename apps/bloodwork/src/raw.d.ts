// A file imported with `?raw` is its text: the Worker is a Vite build (apps/bloodwork-site's vite.config.ts).
declare module "*?raw" {
  const text: string
  export default text
}
