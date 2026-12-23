export const ROOT = 'Поля рукописи'
export const SUFFIX = '. Подклейки'
export const ARCHIVE = '9999 _Подклейки от удалённых глав'

export const leaf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
export const parent = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')))
export const stem = (path: string) => leaf(path).replace(/\.md$/i, '')
export const under = (path: string, dir: string) => path === dir || path.startsWith(dir + '/')
export const renamed = (path: string, old: string, next: string) =>
  under(path, old) ? next + path.slice(old.length) : path

export function folders(chapter: string) {
  const parts = chapter.split('/').slice(0, -1)
  return parts.map((_, i) => parts.slice(0, i + 1).join('/'))
}

export type Location = { source: string; target: string }
export const locationFor = (home: string, locations: Location[]) =>
  locations.filter((l) => under(home, l.source)).sort((a, b) => b.source.length - a.source.length)[0]

// A vault-relative catalog, not an absolute OS path or a traversal.
export function catalog(input: string) {
  const value = input.trim().replaceAll('\\', '/').replace(/\/+$/, '')
  if (!value || value.startsWith('/') || value.split('/').some((part) =>
    !part || part === '.' || part === '..' || part.startsWith('.') ||
    /[<>:"|?*\x00-\x1f]/.test(part) || /[. ]$/.test(part) ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)))
    throw Error('Укажи допустимый путь к каталогу внутри хранилища.')
  return value
}

export function directory(home: string, folder = false, archived = false, locations: Location[] = []) {
  const location = locationFor(home, locations)
  if (location) {
    const relative = home.slice(location.source.length).replace(/^\//, '')
    const parts = relative ? relative.split('/') : []
    if (!folder && parts.length) parts[parts.length - 1] = stem(home)
    return [location.target, ...(archived ? [ARCHIVE] : []), ...parts].join('/')
  }
  const parts = home.split('/')
  const root = folder || parts.length > 1 ? parts.shift() + SUFFIX : ROOT + '/Подклейки'
  if (!folder) parts[parts.length - 1] = stem(home)
  return [root, ...(archived ? [ARCHIVE] : []), ...parts].join('/')
}

export function safeName(input: string) {
  const name = Array.from(
    input
      .trim()
      .replace(/\.md$/i, '')
      .replace(/[\\/:*?"<>|\[\]#^\x00-\x1f]/g, ' '),
  )
    .slice(0, 60)
    .join('')
    .replace(/^[. ]+|[. ]+$/g, '')
    .replace(/\s+/g, ' ')
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name) ? '_' + name : name
}
