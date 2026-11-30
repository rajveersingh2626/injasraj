import React, { useState, useRef, useEffect } from 'react';
import { Plus, X, FileText, Lock, Unlock, Monitor, ChevronDown, Check } from 'lucide-react';
import { WhiteboardPage } from '../../types/whiteboard';

export function getMaxVisibleTabs(viewportWidth: number): number {
  if (viewportWidth < 520) return 1;
  if (viewportWidth < 768) return 2;
  if (viewportWidth < 1024) return 3;
  return 5;
}

export interface BrowserTabBarProps {
  pages: WhiteboardPage[];
  activePageId: string;
  onSelectTab: (pageId: string) => void;
  onAddTab: () => void;
  onCloseTab?: (pageId: string) => void;
  onRenameTab?: (pageId: string, newTitle: string) => void;
  onToggleLockTab?: (pageId: string, locked: boolean) => void;
  isTeacher?: boolean;
  isGloballyLocked?: boolean;
  tabLocks?: Record<string, boolean>;
}

export const BrowserTabBar: React.FC<BrowserTabBarProps> = ({
  pages,
  activePageId,
  onSelectTab,
  onAddTab,
  onCloseTab,
  onRenameTab,
  onToggleLockTab,
  isTeacher = true,
  isGloballyLocked = false,
  tabLocks,
}) => {
  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [isOverflowOpen, setIsOverflowOpen] = useState(false);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1024
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const overflowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => {
      setViewportWidth(window.innerWidth);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (!isOverflowOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (overflowRef.current && !overflowRef.current.contains(e.target as Node)) {
        setIsOverflowOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOverflowOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOverflowOpen]);

  const maxVisibleTabs = getMaxVisibleTabs(viewportWidth);
  const hasOverflow = pages.length > maxVisibleTabs;

  const { visiblePages, overflowPages } = React.useMemo(() => {
    if (!hasOverflow) {
      return { visiblePages: pages, overflowPages: [] as WhiteboardPage[] };
    }
    const initialVisible = pages.slice(0, maxVisibleTabs);
    const activeInInitial = initialVisible.some((p) => p.id === activePageId);
    if (activeInInitial) {
      return {
        visiblePages: initialVisible,
        overflowPages: pages.slice(maxVisibleTabs),
      };
    }
    const activePage = pages.find((p) => p.id === activePageId);
    if (!activePage) {
      return {
        visiblePages: initialVisible,
        overflowPages: pages.slice(maxVisibleTabs),
      };
    }
    const nextVisible = [...pages.slice(0, Math.max(0, maxVisibleTabs - 1)), activePage];
    const visibleIds = new Set(nextVisible.map((p) => p.id));
    return {
      visiblePages: nextVisible,
      overflowPages: pages.filter((p) => !visibleIds.has(p.id)),
    };
  }, [pages, activePageId, maxVisibleTabs, hasOverflow]);

  const dropdownPages = isTeacher ? overflowPages : pages;

  useEffect(() => {
    if (editingTabId && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingTabId]);

  const handleStartRename = (e: React.MouseEvent, page: WhiteboardPage) => {
    e.stopPropagation();
    if (!isTeacher || !onRenameTab) return;
    setEditingTabId(page.id);
    setEditTitle(page.title);
  };

  const handleCommitRename = (pageId: string) => {
    if (editingTabId === pageId) {
      const trimmed = editTitle.trim();
      if (trimmed && onRenameTab) {
        onRenameTab(pageId, trimmed);
      }
      setEditingTabId(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent, pageId: string) => {
    if (e.key === 'Enter') {
      handleCommitRename(pageId);
    } else if (e.key === 'Escape') {
      setEditingTabId(null);
    }
  };

  return (
    <div
      className="flex items-center w-full px-2 pt-1 gap-1 bg-zinc-100/90 border-b border-zinc-200/80 select-none overflow-visible"
      data-testid="browser-tab-bar"
    >
      <div className="flex items-center gap-1 min-w-0 flex-1">
        {visiblePages.map((page, idx) => {
          const isActive = page.id === activePageId;
          const isEditing = editingTabId === page.id;
          const isScreenShare = Boolean(page.isScreenShareTab);
          const isTabLocked = Boolean(
            isGloballyLocked || page.isLocked || tabLocks?.[page.id]
          );

          return (
            <div
              key={page.id}
              role="tab"
              aria-selected={isActive}
              data-testid={`tab-${page.id}`}
              onClick={() => {
                if (isTeacher) {
                  onSelectTab(page.id);
                }
              }}
              className={`group relative flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-t-lg transition-colors duration-150 max-w-[220px] min-w-[120px] ${
                isTeacher ? 'cursor-pointer' : 'cursor-default'
              } ${
                isActive
                  ? 'bg-white text-zinc-900 border-t-2 border-t-amber-500 shadow-sm active-tab font-semibold'
                  : 'bg-zinc-100/60 text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-800'
              }`}
            >
              {isScreenShare ? (
                <Monitor className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-sky-600 animate-pulse' : 'text-zinc-400'}`} />
              ) : (
                <FileText className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-amber-600' : 'text-zinc-400'}`} />
              )}

              {isEditing ? (
                <input
                  ref={inputRef}
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  onBlur={() => handleCommitRename(page.id)}
                  onKeyDown={(e) => handleKeyDown(e, page.id)}
                  className="bg-white text-zinc-900 px-1 py-0.5 rounded text-xs border border-amber-500/50 outline-none w-full shadow-inner"
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <span
                  onDoubleClick={(e) => handleStartRename(e, page)}
                  className="truncate flex-1"
                  title={isTeacher ? "Double click to rename" : page.title}
                >
                  {page.title || `Page ${idx + 1}`}
                </span>
              )}

              {/* Per-Tab Lock / Unlock Control */}
              {isTeacher ? (
                <button
                  type="button"
                  data-testid={`lock-tab-${page.id}`}
                  aria-label={isTabLocked ? `Unlock tab ${page.title || idx + 1}` : `Lock tab ${page.title || idx + 1}`}
                  aria-pressed={isTabLocked}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleLockTab?.(page.id, !isTabLocked);
                  }}
                  className={`p-0.5 rounded transition-colors duration-150 cursor-pointer active:scale-[0.97] shrink-0 ${
                    isTabLocked
                      ? 'text-rose-600 bg-rose-50 hover:bg-rose-100'
                      : 'text-zinc-400 hover:text-zinc-700 hover:bg-zinc-200/70'
                  }`}
                  title={
                    isGloballyLocked
                      ? "Global lock active — all tabs locked for students (click to unlock this tab)"
                      : isTabLocked
                        ? "Tab locked for students (click to unlock)"
                        : "Tab unlocked (click to lock for students)"
                  }
                >
                  {isTabLocked ? (
                    <Lock className="w-3.5 h-3.5 text-rose-600" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100" />
                  )}
                </button>
              ) : (
                isTabLocked && (
                  <span
                    data-testid={`locked-indicator-${page.id}`}
                    title={isGloballyLocked ? "Whiteboard locked globally by the tutor" : "This tab is locked by the tutor"}
                    className="flex items-center text-rose-500 shrink-0"
                  >
                    <Lock className="w-3 h-3 text-rose-500" />
                  </span>
                )
              )}

              {isTeacher && pages.length > 1 && onCloseTab && (
                <button
                  type="button"
                  data-testid={`close-tab-${page.id}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(page.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 hover:bg-zinc-200/70 text-zinc-400 hover:text-zinc-700 rounded p-0.5 transition-opacity duration-150 active:scale-95 shrink-0"
                  title="Close Tab"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}

        {hasOverflow && (
          <div className="relative shrink-0" ref={overflowRef}>
            <button
              type="button"
              onClick={() => setIsOverflowOpen((prev) => !prev)}
              aria-label="More pages"
              aria-haspopup="menu"
              aria-expanded={isOverflowOpen}
              data-testid="tab-overflow-trigger"
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 hover:bg-zinc-200/70 rounded-t-lg transition-colors duration-150 cursor-pointer active:scale-[0.97]"
              style={{ touchAction: 'manipulation' }}
              title="View all pages"
            >
              <span>+{overflowPages.length} more</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-75" />
            </button>

            {isOverflowOpen && (
              <div
                role="menu"
                aria-label="Pages Menu"
                data-testid="tab-overflow-menu"
                className="absolute right-0 top-full mt-1 w-60 max-h-72 overflow-y-auto rounded-xl border border-zinc-200 bg-white/95 backdrop-blur-md shadow-xl z-50 p-1"
              >
                {dropdownPages.map((page, idx) => {
                  const isActive = page.id === activePageId;
                  const isScreenShare = Boolean(page.isScreenShareTab);
                  const isTabLocked = Boolean(
                    isGloballyLocked || page.isLocked || tabLocks?.[page.id]
                  );

                  return (
                    <button
                      key={page.id}
                      type="button"
                      role="menuitem"
                      data-testid={`overflow-tab-${page.id}`}
                      data-active={isActive}
                      onClick={() => {
                        if (isTeacher) {
                          onSelectTab(page.id);
                          setIsOverflowOpen(false);
                        }
                      }}
                      className={`w-full flex items-center gap-2 px-2.5 py-2 text-xs rounded-lg text-left transition-colors ${
                        isTeacher ? 'cursor-pointer' : 'cursor-default'
                      } ${
                        isActive
                          ? 'bg-amber-50 text-amber-900 font-semibold'
                          : 'text-zinc-700 hover:bg-zinc-100'
                      }`}
                    >
                      {isScreenShare ? (
                        <Monitor className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-sky-600' : 'text-zinc-400'}`} />
                      ) : (
                        <FileText className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-amber-600' : 'text-zinc-400'}`} />
                      )}
                      <span className="truncate flex-1">
                        {page.title || `Page ${idx + 1}`}
                      </span>
                      {isActive && <Check className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                      {isTabLocked && (
                        <span
                          data-testid={`overflow-locked-indicator-${page.id}`}
                          className="flex items-center text-rose-500 shrink-0"
                          title="Locked by tutor"
                        >
                          <Lock className="w-3 h-3 text-rose-500" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {isTeacher && (
          <button
            type="button"
            onClick={onAddTab}
            aria-label="New whiteboard tab"
            className="flex items-center justify-center p-1.5 text-zinc-500 hover:text-amber-600 hover:bg-zinc-200/60 rounded-md transition-all duration-150 active:scale-95 shrink-0"
            title="Add New Whiteboard Tab"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
