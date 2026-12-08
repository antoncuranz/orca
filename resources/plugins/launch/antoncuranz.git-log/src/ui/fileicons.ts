// File type icons as Orca's Source Control shows them when no icon theme is set: the same
// Lucide icons (ISC License, Copyright (c) Lucide Contributors, https://lucide.dev) and mapping.

const ICONS = {
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  'database': '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/>',
  'file': '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/>',
  'file-archive': '<path d="M13.659 22H18a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v11.5"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M8 12v-1"/><path d="M8 18v-2"/><path d="M8 7V6"/><circle cx="8" cy="20" r="2"/>',
  'file-axis-3d': '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="m8 18 4-4"/><path d="M8 10v8h8"/>',
  'file-box': '<path d="M14.5 22H18a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v3.8"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M11.7 14.2 7 17l-4.7-2.8"/><path d="M3 13.1a2 2 0 0 0-.999 1.76v3.24a2 2 0 0 0 .969 1.78L6 21.7a2 2 0 0 0 2.03.01L11 19.9a2 2 0 0 0 1-1.76V14.9a2 2 0 0 0-.97-1.78L8 11.3a2 2 0 0 0-2.03-.01z"/><path d="M7 17v5"/>',
  'file-braces': '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M10 12a1 1 0 0 0-1 1v1a1 1 0 0 1-1 1 1 1 0 0 1 1 1v1a1 1 0 0 0 1 1"/><path d="M14 18a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1 1 1 0 0 1-1-1v-1a1 1 0 0 0-1-1"/>',
  'file-chart-column': '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M8 18v-1"/><path d="M12 18v-6"/><path d="M16 18v-3"/>',
  'file-code': '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M10 12.5 8 15l2 2.5"/><path d="m14 12.5 2 2.5-2 2.5"/>',
  'file-cog': '<path d="M15 8a1 1 0 0 1-1-1V2a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8z"/><path d="M20 8v12a2 2 0 0 1-2 2h-4.182"/><path d="m3.305 19.53.923-.382"/><path d="M4 10.592V4a2 2 0 0 1 2-2h8"/><path d="m4.228 16.852-.924-.383"/><path d="m5.852 15.228-.383-.923"/><path d="m5.852 20.772-.383.924"/><path d="m8.148 15.228.383-.923"/><path d="m8.53 21.696-.382-.924"/><path d="m9.773 16.852.922-.383"/><path d="m9.773 19.148.922.383"/><circle cx="7" cy="18" r="3"/>',
  'file-diff': '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M9 10h6"/><path d="M12 13V7"/><path d="M9 17h6"/>',
  'file-image': '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><circle cx="10" cy="12" r="2"/><path d="m20 17-1.296-1.296a2.41 2.41 0 0 0-3.408 0L9 22"/>',
  'file-key': '<path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M4 12v6"/><path d="M4 14h2"/><path d="M9.65 22H18a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v4"/><circle cx="4" cy="20" r="2"/>',
  'file-lock': '<path d="M4 9.8V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2h-3"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M9 17v-2a2 2 0 0 0-4 0v2"/><rect width="8" height="5" x="3" y="17" rx="1"/>',
  'file-music': '<path d="M11.65 22H18a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v10.35"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M8 20v-7l3 1.474"/><circle cx="6" cy="20" r="2"/>',
  'file-play': '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M15.033 13.44a.647.647 0 0 1 0 1.12l-4.065 2.352a.645.645 0 0 1-.968-.56v-4.704a.645.645 0 0 1 .967-.56z"/>',
  'file-sliders': '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M8 12h8"/><path d="M10 11v2"/><path d="M8 17h8"/><path d="M14 16v2"/>',
  'file-spreadsheet': '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M8 13h2"/><path d="M14 13h2"/><path d="M8 17h2"/><path d="M14 17h2"/>',
  'file-terminal': '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="m8 16 2-2-2-2"/><path d="M12 18h4"/>',
  'file-text': '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  'file-type': '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M11 18h2"/><path d="M12 12v6"/><path d="M9 13v-.5a.5.5 0 0 1 .5-.5h5a.5.5 0 0 1 .5.5v.5"/>',
  'folder': '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  'folder-open': '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>'
} as const

type IconName = keyof typeof ICONS

/** Whole file names (lower case), by icon. */
const BY_NAME: Partial<Record<IconName, string>> = {
  'file-box': 'bun.lock bun.lockb cargo.lock cargo.toml composer.json composer.lock gemfile go.mod go.sum package-lock.json package.json pipfile pnpm-lock.yaml pnpm-workspace.yaml poetry.lock pom.xml pyproject.toml requirements-dev.txt requirements.txt yarn.lock',
  'file-braces': '.eslintrc.json .prettierrc.json',
  'file-cog': 'cmakelists.txt dockerfile meson.build settings.gradle settings.gradle.kts',
  'file-key': 'codeowners copying license notice',
  'file-lock': 'security security.md',
  'file-sliders': '.babelrc .dockerignore .editorconfig .eslintrc .eslintrc.cjs .eslintrc.js .eslintrc.yaml .eslintrc.yml .gitattributes .gitignore .npmrc .prettierrc .prettierrc.yaml .prettierrc.yml components.json postcss.config.cjs postcss.config.js postcss.config.mjs postcss.config.ts tailwind.config.cjs tailwind.config.js tailwind.config.mjs tailwind.config.ts tsconfig.json vite.config.js vite.config.mjs vite.config.ts vitest.config.js vitest.config.mjs vitest.config.ts',
  'file-terminal': 'makefile',
  'file-text': 'agents.md authors changelog changelog.md contributing contributing.md readme readme.md todo'
}

/** File extensions (lower case, without the dot), by icon. */
const BY_EXTENSION: Partial<Record<IconName, string>> = {
  'database': 'db duckdb prisma sql sqlite sqlite3',
  'file-archive': '7z br bz2 dmg gz iso rar tar tar.bz2 tar.gz tar.xz tbz2 tgz txz xz zip',
  'file-axis-3d': 'blend fbx glb gltf obj stl',
  'file-braces': 'gql graphql json json5 jsonc proto',
  'file-chart-column': 'ipynb mmd ppt pptx',
  'file-code': 'astro c cc cjs clj cpp cs cts cxx dart erl ex exs fs fsx go h hpp hrl hs htm html java js jsx kt kts lua mjs mts nim php pl pm py r rb rs scala sol svelte swift ts tsx vb vue xhtml xml zig',
  'file-cog': 'gradle',
  'file-diff': 'diff patch',
  'file-image': 'ai avif bmp eps gif heic ico jpeg jpg png psd svg tif tiff webp',
  'file-key': 'asc cer crt gpg key pem pub',
  'file-lock': 'lock p12 pfx',
  'file-music': 'aac flac m4a mp3 ogg opus wav',
  'file-play': 'avi m4v mkv mov mp4 mpeg mpg webm',
  'file-sliders': 'cfg conf hcl ini properties tf tfvars toml yaml yml',
  'file-spreadsheet': 'csv ods tsv xls xlsx',
  'file-terminal': 'bash bat cmd fish nu ps1 sh zsh',
  'file-text': 'adoc doc docx log md mdx pdf qmd rmarkdown rmd rst rtf tex txt',
  'file-type': 'css eot less otf sass scss ttf woff woff2'
}

const invert = (table: Partial<Record<IconName, string>>) =>
  new Map(Object.entries(table).flatMap(([icon, keys]) => keys!.split(' ').map((key) => [key, icon as IconName])))

const iconByName = invert(BY_NAME)
const iconByExtension = invert(BY_EXTENSION)
const MULTI_PART_EXTENSIONS = ['tar.bz2', 'tar.gz', 'tar.xz']

export function fileIconName(path: string): IconName {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  const known = iconByName.get(name)
  if (known) return known
  if (name === '.env' || name.startsWith('.env.')) return 'file-lock'
  if (name.startsWith('dockerfile.')) return 'file-cog'
  if (name.startsWith('makefile.')) return 'file-terminal'
  const dot = name.lastIndexOf('.')
  const extension = MULTI_PART_EXTENSIONS.find((ext) => name.endsWith(`.${ext}`)) ?? (dot > 0 ? name.slice(dot + 1) : '')
  return iconByExtension.get(extension) ?? 'file'
}

export function lucideIcon(name: IconName, cls = ''): SVGSVGElement {
  const template = document.createElement('template')
  template.innerHTML = `<svg class="icon ${cls}" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`
  return template.content.firstElementChild as SVGSVGElement
}
