// The only way to change the online preview: upload a checked version, send all visitors to a version, or go back to one.
// There is no general deploy: it would also write settings and addresses, and can fail after the change is already live.
import { execFile } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { digestOf, inspectEnvironment, inspectRelease, target, worker } from './release.ts'
import { cleanEnvironment, wrangler } from './source.ts'

/** The API address can only be replaced from a test, and only by one on this machine. */
export type Access = { account: string; token: string; api?: string }
export type Result = { ok: boolean; message: string }

const isVersion = (text: unknown): text is string => typeof text === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(text)

export function inspectAccess({ account, token, api }: Access): string[] {
  return [
    ...(/^[0-9a-f]{32}$/.test(account) ? [] : ['access: CLOUDFLARE_ACCOUNT_ID must name the account']),
    ...(/^\S{20,}$/.test(token) ? [] : ['access: CLOUDFLARE_API_TOKEN must hold the token of this one Worker']),
    ...(api === undefined || /^http:\/\/127\.0\.0\.1:\d+\/client\/v4$/.test(api) ? [] : ['access: the API address must be on this machine']),
  ]
}

/** Runs wrangler in the given folder, away from the repository, with this access and nothing else from the shell. */
function wranglerIn(folder: string, { account, token, api }: Access) {
  const env = {
    ...cleanEnvironment(join(folder, 'home')), CI: 'true', CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token,
    WRANGLER_OUTPUT_FILE_PATH: join(folder, 'output'),
    ...(api ? { CLOUDFLARE_API_BASE_URL: api } : {}),
  }
  return (...args: string[]) => new Promise<{ ok: boolean; output: string }>((resolve) => {
    execFile(process.execPath, [wrangler, ...args], { cwd: join(folder, 'stage/deploy/preview'), env, timeout: 120_000 }, (error, stdout, stderr) => {
      resolve({ ok: !error, output: (error ? stdout + stderr : stdout).replaceAll(token, '<token>').replaceAll(account, '<account>') })
    })
  })
}

type Labels = { all: string[]; service: string; environment: string }

/**
 * The labels that say which project the Worker belongs to, or null unless they are exactly what an upload leaves alone:
 * wrangler takes both out, puts those of its configuration at the end, and writes the list if it is not the same as before.
 */
async function readLabels({ account, token, api = 'https://api.cloudflare.com/client/v4' }: Access): Promise<Labels | null> {
  try {
    const response = await fetch(`${api}/accounts/${account}/workers/services/${worker}`, { headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(30_000) })
    const { success, result } = await response.json() as { success: unknown; result: { id: unknown; default_environment: { script: { tags: unknown } } } }
    const all = result.default_environment.script.tags
    if (!response.ok || success !== true || result.id !== worker || !Array.isArray(all) || !all.every((label) => typeof label === 'string')) return null
    if (all.filter((label) => /^cf:(service|environment)=/.test(label)).length !== 2) return null
    const service = /^cf:service=([\w-]+)$/.exec(all.at(-2) ?? '')?.[1]
    const environment = /^cf:environment=([\w-]+)$/.exec(all.at(-1) ?? '')?.[1]
    return service && environment ? { all, service, environment } : null
  } catch {
    return null
  }
}

/** The version that the API gave to this upload, as wrangler wrote it down, or null when no answer came. */
function returnedVersion(file: string): string | null {
  try {
    const entries = readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { type: string; version_id?: string })
    return entries.find(({ type }) => type === 'version-upload')?.version_id ?? null
  } catch {
    return null
  }
}

/**
 * upload needs the release named by "release:check", deploy and rollback need a version. Whatever wrangler answers, the
 * state is read again afterwards, because a failed command may have changed it and a successful one is only a claim.
 */
export async function publish(action: string, subject: string, access: Access, inspect = inspectRelease): Promise<Result> {
  const refused = (message: string): Result => ({ ok: false, message: `${message}\nNothing was sent to change the preview.` })
  if (!['upload', 'deploy', 'rollback'].includes(action)) return refused(`${action}: only upload, deploy and rollback exist`)
  if (action === 'upload' ? !/^[0-9a-f]{64}$/.test(subject) : !isVersion(subject)) return refused(`${action}: "${subject}" is not a ${action === 'upload' ? 'release' : 'version'}`)
  const problems = inspectAccess(access)
  if (problems.length > 0) return refused(problems.join('\n'))

  const folder = mkdtempSync(join(tmpdir(), 'anify-publish-'))
  try {
    const stage = join(folder, 'stage')
    const dist = join(stage, 'samples/verification-page/dist')
    mkdirSync(join(stage, 'deploy/preview'), { recursive: true })
    writeFileSync(join(stage, 'deploy/preview/wrangler.json'), JSON.stringify(target))
    if (action === 'upload') {
      const release = inspect(folder)
      if (release.problems.length > 0) return refused(release.problems.join('\n'))
      if (digestOf(release.files) !== subject) return refused(`upload: this commit is release ${digestOf(release.files)}, not the checked one`)
      cpSync(release.dist, dist, { recursive: true })
    } else mkdirSync(dist, { recursive: true })
    const run = wranglerIn(folder, access)

    /** What all visitors get, as "version@percentage", or null when it cannot be read. */
    const active = async () => {
      const { ok, output } = await run('deployments', 'status', '--json')
      try {
        const { versions } = JSON.parse(output) as { versions: { version_id: string; percentage: number }[] }
        return ok && versions.length > 0 ? versions.map(({ version_id, percentage }) => `${version_id}@${percentage}`).sort().join(' ') : null
      } catch {
        return null
      }
    }
    const uploaded = async () => {
      const { ok, output } = await run('versions', 'list', '--json')
      try {
        return ok ? (JSON.parse(output) as { id: string }[]).map(({ id }) => id) : null
      } catch {
        return null
      }
    }

    const [before, known] = [await active(), await uploaded()]
    if (!before || !known) return refused('The preview cannot be read with this account and token.')
    if (action !== 'upload' && !known.includes(subject)) return refused(`${action}: version ${subject} is not in the list of this Worker`)
    if (action !== 'upload' && before === `${subject}@100`) {
      return refused(`${action}: version ${subject} reads as live already, but reads can lag behind. Look it up in the dashboard. If another version is live there, run this again once this read shows it too.`)
    }

    const labels = action === 'upload' ? await readLabels(access) : null
    if (action === 'upload') {
      if (!labels) return refused('upload: the labels of the Worker cannot be read or are not the two that are expected. An upload could change them. Look them up in the dashboard.')
      // Only a configuration that a build tool made may name the owner, and wrangler finds it by this file.
      const [made, pointer] = [join(stage, 'deploy/upload'), join(stage, 'deploy/preview/.wrangler/deploy')]
      for (const path of [made, pointer]) mkdirSync(path, { recursive: true })
      writeFileSync(join(made, 'wrangler.json'), JSON.stringify({ ...target, topLevelName: labels.service, definedEnvironments: [labels.environment], targetEnvironment: labels.environment }))
      writeFileSync(join(pointer, 'config.json'), JSON.stringify({ configPath: '../../../upload/wrangler.json' }))
    }

    const { ok, output } = action === 'upload'
      ? await run('versions', 'upload', '--tag', subject.slice(0, 16), '--message', `Release ${subject.slice(0, 16)}`)
      : action === 'deploy' ? await run('versions', 'deploy', `${subject}@100`, '--yes')
        : await run('rollback', subject, '--message', 'Rollback', '--yes')
    const [after, listed] = [await active(), await uploaded()]
    const said = ok ? 'The command succeeded' : `${output.trim()}\nThe command failed`
    if (!after || !listed) return { ok: false, message: `${said}, and the state cannot be read. Look it up in the dashboard before doing anything else. It was ${before}.` }

    // A new version in the list may come from an earlier upload that shows up late. Only the returned one is this upload.
    const returned = action === 'upload' ? returnedVersion(join(folder, 'output')) : null
    const wanted = action === 'upload' ? before : `${subject}@100`
    const done = after === wanted && (action !== 'upload' || (returned !== null && listed.includes(returned)))
    const state = `Live: ${after}. Before: ${before}.${returned ? ` Uploaded version: ${returned}.` : ''}`
    if (labels && !isDeepStrictEqual(await readLabels(access), labels)) {
      return { ok: false, message: `${said}, but the labels of the Worker cannot be read or are not the ones from before. Do not send it again and do not switch to a new version. Look the labels up in the dashboard first. ${state}` }
    }
    if (done) return { ok, message: `${said}${ok ? '' : ', but the change was made. Do not repeat it'}. ${state}` }
    // Reads can lag behind, so an unchanged state proves nothing, whatever the command said.
    if (after === before) {
      return { ok: false, message: `${said}, but this change is not visible yet, so the state is not confirmed. Do not send it again. Only read: wait and look it up in the dashboard. ${state}` }
    }
    return { ok: false, message: `${said}, and the state is not the expected one. Compare it with the dashboard first. ${state}` }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const { CLOUDFLARE_ACCOUNT_ID: account = '', CLOUDFLARE_API_TOKEN: token = '' } = process.env
  // From here on only wrangler gets them, not git or the build.
  delete process.env.CLOUDFLARE_ACCOUNT_ID
  delete process.env.CLOUDFLARE_API_TOKEN
  const problems = inspectEnvironment(Object.keys(process.env))
  const [action = '', subject = ''] = process.argv.slice(2)
  const { ok, message } = problems.length > 0 ? { ok: false, message: problems.join('\n') } : await publish(action, subject, { account, token })
  console[ok ? 'log' : 'error'](message)
  process.exitCode = ok ? 0 : 1
}
