import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'

import { compose, describe, inPackage } from './notices.ts'

test('counts the records of linked code and packaged files only', () => {
  const zlib = 'Source/ThirdParty/zlib/zlib.tps'
  const ogg = 'Source/ThirdParty/Ogg/OggVorbis.tps'
  const roboto = 'Content/Slate/Fonts/Roboto.tps'
  const records = [zlib, ogg, roboto, 'Content/Editor/Slate/Fonts/NanumGothic.tps', 'Shaders/Shared/ThirdParty/NVIDIA/NVAPI.tps']
  const staged = 'Engine/Content/Slate/Fonts/Roboto-Bold.ttf\t2026'
  assert.deepEqual(inPackage(records, '1:inflate\n2:UsesVorbisChannelOrdering() const', staged), [zlib, roboto])
  assert.deepEqual(inPackage(records, '1:inflate\n2:ogg_sync_init', ''), [zlib, ogg])
})

test('takes the license of a record from the engine and names the parts without one', async (t) => {
  const engine = await mkdtemp(join(tmpdir(), 'anify-ue-test-'))
  t.after(() => rm(engine, { recursive: true }))
  const put = async (path: string, content: string | Buffer) => {
    await mkdir(dirname(join(engine, path)), { recursive: true })
    await writeFile(join(engine, path), content)
  }
  const record = (name: string, folder: string, source: string) => `<TpsData><Name>${name}</Name><Eula>${source}</Eula><LicenseFolder>${folder}</LicenseFolder></TpsData>`
  // The engine keeps some records and licenses in UTF-16 or Windows-1252, and spells their names in another case.
  await put('a/one.tps', Buffer.from(`\ufeff${record('One', '//UE5/Main/Engine/Source/ThirdParty/Licenses/ONE_license.txt', 'https://one.test/license')}`, 'utf16le'))
  await put('Source/ThirdParty/Licenses/One_License.txt', Buffer.from('Copyright \u00a9 One\r\nFree.\r\n', 'latin1'))
  await put('a/two_v2.tps', record('Two', '/Engine/Source/ThirdParty/Licenses', 'Custom agreement'))
  await put('Source/ThirdParty/Licenses/two_v2.license', 'Copyright \u00a9 One\nFree.')
  await put('a/three.tps', record('Three', 'None', 'N/A'))
  await put('a/stb_image_resize2.h.tps', record('stb', '', 'MIT License'))
  await put('Source/ThirdParty/stb_image_resize/stb_image_resize2.h', 'code without a license')

  const parts = ['a/one.tps', 'a/two_v2.tps', 'a/three.tps'].map((path) => describe(engine, path))
  assert.deepEqual(parts, [
    { name: 'One', source: 'https://one.test/license', text: 'Copyright \u00a9 One\nFree.' },
    { name: 'Two', source: undefined, text: 'Copyright \u00a9 One\nFree.' },
    { name: 'Three', source: undefined, text: undefined },
  ])
  assert.throws(() => describe(engine, 'a/stb_image_resize2.h.tps'), /holds no license/)

  const notices = compose(parts)
  assert.match(notices, /^Anify uses the Unreal\u00ae Engine\./)
  assert.match(notices, /gives no warranty of any kind/)
  assert.match(notices, /One \(https:\/\/one\.test\/license\)\nTwo\n=+\n\nCopyright \u00a9 One\nFree\.\n/)
  assert.match(notices, /hold no license text\n=+\n\nThree\n$/)
})
