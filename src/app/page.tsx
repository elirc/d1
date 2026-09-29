import Link from "next/link";

export default function Home() {
  return (
    <main className="min-h-screen grid place-items-center p-10">
      <section className="max-w-3xl rounded-3xl border border-white/10 bg-white/5 p-10 shadow-soft backdrop-blur-sm">
        <h1 className="text-4xl font-bold tracking-tight">Real-time Kanban Platform</h1>
        <p className="mt-4 text-slate-300">
          Multi-user task boards with live presence, conflict-aware drag, optimistic edits, and audit trails.
        </p>
        <div className="mt-6 flex gap-3">
          <Link
            href="/board/demo"
            className="rounded-xl bg-accent-500 px-5 py-2 font-semibold text-white transition hover:bg-accent-400"
          >
            Open Demo Board
          </Link>
          <Link
            href="https://github.com"
            className="rounded-xl border border-white/20 px-5 py-2 text-white transition hover:border-white/50"
          >
            Docs
          </Link>
        </div>
      </section>
    </main>
  );
}
