import React from 'react';
import Link from 'next/link';
import { Home, Compass } from 'lucide-react';

export default function NotFound() {
  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl bg-zinc-900 border border-zinc-800 p-7 text-center space-y-5 shadow-2xl">
        <div className="w-12 h-12 rounded-2xl bg-zinc-800 border border-zinc-700 text-zinc-300 flex items-center justify-center mx-auto">
          <Compass className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-mono uppercase tracking-widest text-zinc-500">404</p>
          <h1 className="text-xl font-bold text-zinc-50">Page Not Found</h1>
          <p className="text-xs sm:text-sm text-zinc-400">
            The classroom or page you are looking for does not exist or has expired.
          </p>
        </div>
        <div className="pt-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Return to Injasraj</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
