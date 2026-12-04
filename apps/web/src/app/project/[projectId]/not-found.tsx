import Link from 'next/link'

export default function ProjectNotFound() {
  return (
    <main className="mx-auto flex min-h-full max-w-lg flex-col justify-center px-6">
      <h1 className="text-2xl font-semibold text-white">That project does not exist</h1>
      <p className="mt-3 text-sm text-[#cccccc]">The link may be old, or the project was deleted.</p>
      <Link href="/" className="mt-5 text-sm text-[#3794ff]">Back to projects</Link>
    </main>
  )
}
