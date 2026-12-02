import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises'
import { createWriteStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Exercise the callers of security-patched transitive dependencies, including
// CommonJS resolution and archive extraction after the major security updates.
test('patched archive tooling supports glob filters, packaging and extraction', { timeout: 10000 }, async () => {
  const require = createRequire(import.meta.url)
  const nativeRequire = createRequire(require.resolve('@mapbox/node-pre-gyp'))
  const tar = nativeRequire('tar')
  const { TarArchive } = await import('archiver')
  const directory = await mkdtemp(join(tmpdir(), 'motw-archive-'))
  try {
    const input = join(directory, 'input'), output = join(directory, 'output')
    await mkdir(join(input, 'nested'), { recursive: true }); await mkdir(output)
    await writeFile(join(input, 'included.txt'), 'meme')
    await writeFile(join(input, 'nested', 'included.txt'), 'nested meme')
    await writeFile(join(input, 'skip.txt'), 'excluded')
    await writeFile(join(input, '.hidden.txt'), 'hidden')
    const archiveFile = join(directory, 'glob.tar')
    const archive = new TarArchive()
    const writing = pipeline(archive, createWriteStream(archiveFile))
    archive.glob('**/*.txt', { cwd: input, ignore: ['skip.txt'] })
    await archive.finalize(); await writing
    await tar.extract({ file: archiveFile, cwd: output })
    assert.deepEqual((await readdir(output)).sort(), ['included.txt', 'nested'])
    assert.equal(await readFile(join(output, 'nested', 'included.txt'), 'utf8'), 'nested meme')
    const packaged = join(directory, 'native.tar.gz')
    await tar.create({ file: packaged, cwd: input, gzip: true, portable: false, filter: (name: string) => !name.startsWith('.') }, ['included.txt'])
    const entries: string[] = []
    await tar.list({ file: packaged, onentry: (entry: { path: string }) => entries.push(entry.path) })
    assert.deepEqual(entries, ['included.txt'])
  } finally { await rm(directory, { recursive: true, force: true }) }
})
