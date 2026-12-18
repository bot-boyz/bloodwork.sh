// Files Remotion's webpack imports as URLs (asset/resource).
declare module "*.mp3" {
  const url: string
  export default url
}

declare module "*.svg" {
  const url: string
  export default url
}
