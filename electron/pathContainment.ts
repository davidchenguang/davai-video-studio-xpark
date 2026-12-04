import { isAbsolute, relative, resolve, win32 as win32Path } from 'node:path'

/**
 * Lexical path-containment policy shared by media deletion and media serving.
 *
 * This module deliberately has no Electron or filesystem imports so both the
 * main process and the standalone suites can load it. The platform is declared
 * by the caller because the tests pin win32 semantics on any host.
 */

const caseInsensitivePlatform = (platform: NodeJS.Platform) => platform === 'win32' || platform === 'darwin'

/**
 * Absolute per the platform the caller declared. The rest of the pipeline
 * (containment, dedup) intentionally resolves with the host path module, so a
 * win32 profile stays lexically comparable on any host that runs the suites.
 */
export const isAbsolutePath = (value: string, platform: NodeJS.Platform) =>
  platform === 'win32' ? win32Path.isAbsolute(value) : isAbsolute(value)

const comparablePath = (value: string, platform: NodeJS.Platform) => {
  const normalized = resolve(value)
  return caseInsensitivePlatform(platform) ? normalized.toLowerCase() : normalized
}

/**
 * Lexical containment check. The root itself is rejected because every caller
 * checks a file: the media library never deletes a directory, and the media
 * protocol never streams one. A sibling whose name merely starts with `..`
 * (for example `..foo`) stays inside the root.
 */
export function isPathInsideRoot(root: string, candidate: string, platform: NodeJS.Platform): boolean {
  if (!root || !candidate) return false
  const normalizedRoot = comparablePath(root, platform)
  const normalizedCandidate = comparablePath(candidate, platform)
  const child = relative(normalizedRoot, normalizedCandidate)
  if (!child || isAbsolute(child)) return false
  if (child === '..') return false
  if (child.startsWith('../') || child.startsWith('..\\')) return false
  return true
}
