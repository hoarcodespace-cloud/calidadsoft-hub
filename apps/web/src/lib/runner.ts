import { spawn } from 'node:child_process'
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import { tmpdir } from 'node:os'
import { normalizePath, PathError } from '@calidad/shared'
import { prisma } from './db'
import { HttpError } from './http'

export type RunnerLine = {
  stream: 'system' | 'stdout' | 'stderr'
  text: string
}

export type RunnerResult = {
  executionId: string
  status: 'succeeded' | 'failed' | 'timed_out'
  output: RunnerLine[]
}

const WALL_MS = 15_000
const MAX_OUTPUT = 64_000

type CommandSpec = {
  image: string
  args: string[]
}

function commandFor(language: string, entryPath: string): CommandSpec {
  switch (language) {
    case 'javascript':
      return { image: 'node:20-alpine', args: ['node', entryPath] }
    case 'typescript':
      return { image: 'node:22-alpine', args: ['node', '--experimental-strip-types', entryPath] }
    case 'python':
      return { image: 'python:3.12-alpine', args: ['python', entryPath] }
    default:
      throw new HttpError(400, `The runner does not support ${language} projects yet.`)
  }
}

function assertSafeEntry(entryPath: string) {
  try {
    const normalized = normalizePath(entryPath)
    if (!normalized) throw new HttpError(400, 'The project entry path is not valid for execution.')
    return normalized
  } catch (error) {
    if (error instanceof HttpError) throw error
    if (error instanceof PathError) throw new HttpError(400, error.message)
    throw error
  }
}

async function materializeProject(projectId: string, workDir: string) {
  const files = await prisma.projectFile.findMany({
    where: { projectId, type: 'FILE' },
  })
  for (const file of files) {
    let path: string
    try {
      path = normalizePath(file.path)
    } catch {
      continue
    }
    const absolute = resolve(workDir, path)
    if (!absolute.startsWith(workDir + sep) && absolute !== workDir) {
      throw new HttpError(400, 'A project file path is outside the work directory.')
    }
    await mkdir(dirname(absolute), { recursive: true })
    await writeFile(absolute, file.content, 'utf8')
  }
  // Container runs as uid 1000; temp dirs are often 0700.
  await chmod(workDir, 0o755)
  for (const file of files) {
    let path: string
    try {
      path = normalizePath(file.path)
    } catch {
      continue
    }
    const absolute = resolve(workDir, path)
    await chmod(absolute, 0o644).catch(() => undefined)
    let dir = dirname(absolute)
    while (dir.startsWith(workDir + sep)) {
      await chmod(dir, 0o755).catch(() => undefined)
      const parent = dirname(dir)
      if (parent === dir) break
      dir = parent
    }
  }
}

function runDocker(image: string, workDir: string, command: string[]): Promise<{ code: number | null; timedOut: boolean; stdout: string; stderr: string }> {
  return new Promise((resolvePromise) => {
    const args = [
      'run',
      '--rm',
      '--network=none',
      '--memory=256m',
      '--cpus=0.5',
      '--pids-limit=64',
      '--read-only',
      '--tmpfs',
      '/tmp:rw,noexec,nosuid,size=32m',
      '--user',
      '1000:1000',
      '--cap-drop=ALL',
      '--security-opt',
      'no-new-privileges',
      '-v',
      `${workDir}:/work:ro`,
      '-w',
      '/work',
      image,
      ...command,
    ]
    const env = { ...process.env }
    delete env.DATABASE_URL
    delete env.COLLAB_SECRET
    delete env.GPT_ACTIONS_SECRET
    const child = spawn('docker', args, {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, WALL_MS)

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT) stdout += chunk.toString('utf8')
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT) stderr += chunk.toString('utf8')
    })
    child.on('error', (error: Error) => {
      clearTimeout(timer)
      resolvePromise({ code: 1, timedOut: false, stdout, stderr: stderr || error.message })
    })
    child.on('close', (code: number | null) => {
      clearTimeout(timer)
      resolvePromise({ code, timedOut, stdout, stderr })
    })
  })
}

function splitLines(stream: 'stdout' | 'stderr', text: string): RunnerLine[] {
  if (!text) return []
  const trimmed = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const parts = trimmed.endsWith('\n') ? trimmed.slice(0, -1).split('\n') : trimmed.split('\n')
  return parts.map((line) => ({ stream, text: line }))
}

export async function runProjectExecution(input: {
  projectId: string
  userId: string
  language: string
  entryPath: string
}): Promise<RunnerResult> {
  if (process.env.RUNNER_ENABLED === 'false') {
    throw new HttpError(503, 'Code runs in a separate isolated runner, and that service is not configured. Nothing was executed in this application.')
  }

  const entryPath = assertSafeEntry(input.entryPath)
  const { image, args } = commandFor(input.language, entryPath)

  const execution = await prisma.execution.create({
    data: {
      projectId: input.projectId,
      userId: input.userId,
      status: 'running',
    },
  })

  const workDir = await mkdtemp(join(tmpdir(), 'calidad-run-'))
  const output: RunnerLine[] = [{ stream: 'system', text: `Running ${entryPath} (${input.language}) in Docker…` }]

  try {
    await materializeProject(input.projectId, workDir)
    const result = await runDocker(image, workDir, args)
    output.push(...splitLines('stdout', result.stdout))
    output.push(...splitLines('stderr', result.stderr))

    let status: RunnerResult['status'] = 'succeeded'
    if (result.timedOut) {
      status = 'timed_out'
      output.push({ stream: 'stderr', text: `Timed out after ${WALL_MS / 1000}s.` })
    } else if (result.code !== 0) {
      status = 'failed'
      if (!result.stdout && !result.stderr) {
        output.push({
          stream: 'stderr',
          text:
            result.code === 127
              ? 'Docker is not available on this host. Install Docker and ensure the Node process can run `docker`.'
              : `Process exited with code ${result.code ?? 'unknown'}.`,
        })
      } else {
        output.push({ stream: 'system', text: `Exit code ${result.code}` })
      }
    } else {
      output.push({ stream: 'system', text: 'Finished.' })
    }

    await prisma.execution.update({
      where: { id: execution.id },
      data: { status, finishedAt: new Date() },
    })

    return { executionId: execution.id, status, output }
  } catch (error) {
    await prisma.execution.update({
      where: { id: execution.id },
      data: { status: 'failed', finishedAt: new Date() },
    })
    throw error
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined)
  }
}
