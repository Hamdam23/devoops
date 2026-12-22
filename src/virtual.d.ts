declare module 'virtual:course' {
  const course: import('../plugins/content').ModuleMeta[]
  export default course
}
declare module 'virtual:search' {
  const entries: import('../plugins/content').SearchEntry[]
  export default entries
}
declare module '*.md' {
  const lesson: import('../plugins/content').Lesson
  export default lesson
}
