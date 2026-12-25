import { execFileSync } from 'node:child_process'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8')
const repo = 'a1exsun/anify'
const github = (...args) => JSON.parse(execFileSync('gh', args, { encoding: 'utf8', timeout: 30000 }))
export function collect() {
  const commits = github('api', 'repos/' + repo + '/commits?sha=dev&per_page=100')
    .map(({sha, commit}) => ({sha, at: commit.committer.date, title: commit.message.split('\n')[0]}))
  const runs = github('run', 'list', '-R', repo, '--workflow', 'verify.yml', '--branch', 'dev', '--event', 'push', '-L', '150', '--json', 'databaseId,headSha,status,conclusion,createdAt')
  if (!commits.length) throw new Error('No dev commits')
  return { commits, runs, at: new Date().toISOString() }
}

export function render(data, plan = JSON.parse(read('milestones.json'))) {
  for (const tasks of Object.values(plan.groups)) {
    for (const [title, stage, proof] of tasks) {
      if (!title || !['公开','本机','进行中','受阻','待做','已上线'].includes(stage) ||
          (stage !== '待做' && !proof) || (stage === '公开' && !/^[a-f0-9]{7,40}$/.test(proof))) throw new Error('Invalid milestone: ' + title)
    }
  }
  const json = JSON.stringify({ ...data, plan }).replaceAll('<', '\\u003c')
  return read('hourly.html').replace('/*SNAPSHOT*/null', () => json)
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const target = process.argv[2]
  if (!target?.endsWith('.html')) throw new Error('Usage: node tools/progress/hourly.mjs <output.html>')
  const result = collect()
  const html = render(result)
  const temp = target + '.' + process.pid + '.tmp'
  writeFileSync(temp, html, { flag: 'wx' })
  renameSync(temp, target)
  console.log(result.at, result.commits[0].sha, result.runs[0]?.conclusion || result.runs[0]?.status)
}
