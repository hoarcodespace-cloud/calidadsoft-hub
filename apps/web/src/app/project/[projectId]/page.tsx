import { IdeShell } from '@/components/ide/IdeShell'
import { SetupError } from '@/components/SetupError'
import { HttpError } from '@/lib/http'
import { loadWorkspace } from '@/lib/workspace'
import { notFound } from 'next/navigation'

export const dynamic = 'force-dynamic'

export default async function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params
  try {
    const workspace = await loadWorkspace(projectId)
    return <IdeShell workspace={workspace} />
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) notFound()
    if (error instanceof HttpError && error.status === 403) {
      return (
        <main className="mx-auto flex min-h-full max-w-lg flex-col justify-center px-6">
          <h1 className="text-2xl font-semibold text-white">You cannot open this project</h1>
          <p className="mt-3 text-sm text-[#cccccc]">{error.message}</p>
        </main>
      )
    }
    const detail = error instanceof Error ? error.message : 'The project could not be loaded.'
    return <SetupError detail={detail} />
  }
}
