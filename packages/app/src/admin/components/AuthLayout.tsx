import type { ReactNode } from 'react'

/** The centred column of the pages shown before signing in. */
export default function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="min-h-full flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm">
        <p className="mb-1">
          <span className="text-3xl font-bold block">BETEL</span>
          <span className="font-light text-(--muted) text-xl tracking-widest">ADMIN</span>
        </p>
        <div className="mt-6 h-px w-6 bg-(--accent)" />
        <h1 className="mt-8 text-xl font-bold">{title}</h1>
        {children}
      </div>
    </main>
  )
}

export const AUTH_TEXT = 'mt-4 text-sm font-content text-(--muted)'
export const AUTH_LINK = 'inline-block mt-6 text-sm font-content underline hover:text-(--accent) transition-colors'
export const AUTH_BUTTON = `w-full py-3 theme-secondary text-xs tracking-widest uppercase font-content
  hover:bg-(--surface-3) hover:text-(--accent) transition-colors disabled:opacity-40`
