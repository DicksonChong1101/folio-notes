// Shared by the API and editor. Remove metadata, retaining Markdown block prefixes.
export const plain = s => s.replace(/^\uFFF9\uFFF9D:\uFFFB$/gm,'---').replace(/\uFFF9\uFFF9P[0-4]\d{3}:|\uFFF9\uFFF9C[\uE000-\uE01F](?:[0-6-]|#[\da-fA-F]{6}){2}:|\uFFF9\uFFF9[\uE000-\uE01F]|[\uFFF9\uFFFB]/g,'')
export const fitsNote = s => s.length<=600000 && plain(s).length<=20000
