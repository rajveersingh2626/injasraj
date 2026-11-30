'use client';

import React, { useState } from 'react';
import {
  History,
  Presentation,
  Trash2,
  Clock,
  Calendar,
  Layers,
  AlertTriangle,
} from 'lucide-react';
import { PastClassRecord } from '@/lib/classroom/past-classes';
import { formatDuration } from '@/components/classroom/EndClassSummaryModal';

export interface PastClassesManagerProps {
  pastClasses: PastClassRecord[];
  onDeletePastClass: (id: string) => void;
  onLaunchWithWhiteboard: (pastClass: PastClassRecord) => void;
  className?: string;
}

export const PastClassesManager: React.FC<PastClassesManagerProps> = ({
  pastClasses,
  onDeletePastClass,
  onLaunchWithWhiteboard,
  className = '',
}) => {
  const [pendingDeleteItem, setPendingDeleteItem] = useState<PastClassRecord | null>(null);

  return (
    <div
      data-testid="past-classes-manager"
      className={`space-y-4 ${className}`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <History className="w-4 h-4 text-amber-400" />
          <h2 className="text-base font-semibold text-stone-100">
            Past Classes & Whiteboard Archive
          </h2>
          <span className="px-2 py-0.5 text-xs font-mono font-medium rounded-full bg-stone-800 text-stone-300 border border-stone-700/60">
            {pastClasses.length} archived
          </span>
        </div>
      </div>

      {pastClasses.length === 0 ? (
        <div className="p-8 rounded-2xl bg-stone-900/60 border border-stone-800 text-center text-stone-400 space-y-2">
          <Presentation className="w-8 h-8 mx-auto text-stone-500 opacity-60" />
          <p className="text-sm font-medium">No past classes recorded yet</p>
          <p className="text-xs text-stone-500">
            Completed or expired lessons will appear here with full whiteboard drawings and history.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {pastClasses.map((item) => {
            const formattedDate = new Date(item.date).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <div
                key={item.id}
                data-testid={`past-class-card-${item.roomId}`}
                className="p-4 rounded-xl bg-stone-900/90 border border-stone-800/90 hover:border-stone-700 transition-all flex flex-col justify-between space-y-3 shadow-md"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <span className="text-xs font-mono text-stone-400 font-medium">
                      {item.roomId}
                    </span>
                    <h3 className="text-sm font-semibold text-stone-100 line-clamp-1">
                      {item.title}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => setPendingDeleteItem(item)}
                    data-testid={`delete-past-${item.id}`}
                    aria-label={`Delete record for ${item.title}`}
                    title="Delete Record"
                    className="p-1.5 rounded-lg text-stone-500 hover:text-rose-400 hover:bg-rose-950/30 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-3 text-xs text-stone-400">
                  <div className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-stone-500" />
                    <span>{formattedDate}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-stone-500" />
                    <span>{formatDuration(item.durationSeconds || 0)}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-amber-500/80" />
                    <span>{item.pageCount} {item.pageCount === 1 ? 'page' : 'pages'}</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-stone-800/80">
                  <button
                    type="button"
                    onClick={() => onLaunchWithWhiteboard(item)}
                    data-testid={`launch-with-wb-${item.roomId}`}
                    className="w-full flex items-center justify-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/30 transition-all cursor-pointer active:scale-95 shadow-sm"
                  >
                    <Presentation className="w-3.5 h-3.5" />
                    <span>Launch with Whiteboard</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {pendingDeleteItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-past-class-title"
          data-testid="delete-past-class-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/80 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-2xl bg-zinc-900 border border-zinc-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3
                  id="delete-past-class-title"
                  className="text-base font-semibold text-zinc-100"
                >
                  Are you sure you want to delete this class?
                </h3>
                <p className="text-xs text-zinc-400">
                  This will permanently remove <span className="text-zinc-200 font-medium">{pendingDeleteItem.title}</span> and its saved whiteboard history.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                data-testid="cancel-delete-past-class-btn"
                onClick={() => setPendingDeleteItem(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-300 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-delete-past-class-btn"
                onClick={() => {
                  onDeletePastClass(pendingDeleteItem.id);
                  setPendingDeleteItem(null);
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 transition-colors cursor-pointer"
              >
                Delete Class
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
