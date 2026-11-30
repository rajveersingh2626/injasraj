'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { z } from 'zod';
import {
  Presentation,
  LayoutGrid,
  Sidebar,
  Timer as TimerIcon,
  Play,
  Square,
  Clock,
  Video as VideoIcon,
  Home,
  Share2,
  Check,
  Edit2,
  Users,
  Star,
  Lock,
  MessageSquare,
} from 'lucide-react';
import {
  IMediaSession,
  ConnectionQuality,
  createDefaultQuality,
  TimerState,
  ClassSessionStatus,
} from '../../types/media';
import {
  WhiteboardPermissions,
  WhiteboardPage,
  WhiteboardToolType,
  defaultWhiteboardPermissions,
  createDefaultWhiteboardPage,
} from '../../types/whiteboard';
import { VideoCard } from './VideoCard';
import { ControlBar } from './ControlBar';
import { ClassroomTimerWidget } from './ClassroomTimerWidget';
import { EndClassSummaryModal, formatDuration } from './EndClassSummaryModal';
import { ClassroomVideoSync, VideoSyncState } from './ClassroomVideoSync';
import {
  RewardCelebrationOverlay,
  RewardEvent,
  RewardType,
} from './RewardCelebrationOverlay';
import { WhiteboardStage } from '../whiteboard/WhiteboardStage';
import { BrowserTabBar } from '../whiteboard/BrowserTabBar';
import { StudioSidePanel, StudioTabType } from '../whiteboard/StudioSidePanel';
import { WhiteboardPageManager } from '../../lib/whiteboard/page-manager';
import { WhiteboardRealtimeAdapter } from '../../lib/whiteboard/whiteboard-signaling';
import {
  DebouncedPersistenceManager,
  serializeWhiteboardSession,
  deserializeWhiteboardSession,
  WhiteboardSessionRecord,
} from '../../lib/whiteboard/whiteboard-persistence';
import { FabricWhiteboardEngine } from '../../lib/whiteboard/fabric-engine';
import { LaserTrailEngine } from '../../lib/whiteboard/laser-trail';
import { UserUndoRedoStack } from '../../lib/whiteboard/undo-redo-stack';
import {
  renderPdfPageToDataUrl,
  convertPdfToPageImages,
  downloadMultiPagePdf,
} from '../../lib/whiteboard/pdf-renderer';
import { PdfSubPageNavigator } from '../whiteboard/PdfSubPageNavigator';
import { WorksheetMaterial } from '../whiteboard/tabs/MaterialsTab';
import { Participant } from '../whiteboard/tabs/PeopleTab';
import { ChatMessage } from '../whiteboard/tabs/ChatTab';
import { GridPatternType } from '../whiteboard/tabs/ToolsTab';
import {
  archiveClassToHistory,
  getPastClasses,
  getPastClassWhiteboard,
  PastClassRecord,
} from '../../lib/classroom/past-classes';

export type WorkspaceMode = 'classroom' | 'whiteboard';

function playChatNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.24);
    setTimeout(() => {
      ctx.close?.().catch(() => {});
    }, 300);
  } catch {}
}

export interface ClassroomWorkspaceProps {
  roomId?: string;
  role?: 'teacher' | 'student';
  userName?: string;
  userId?: string;
  mediaSession?: IMediaSession;
  whiteboardAdapter?: WhiteboardRealtimeAdapter;
  persistenceManager?: DebouncedPersistenceManager;
  initialMode?: WorkspaceMode;
  onModeChange?: (mode: WorkspaceMode) => void;
  localStream?: MediaStream | null;
  remoteStream?: MediaStream | null;
  remoteScreenStream?: MediaStream | null;
  initialQuality?: ConnectionQuality;
  audioDevices?: MediaDeviceInfo[];
  videoDevices?: MediaDeviceInfo[];
  onLeave?: () => void;
  initialPermissions?: WhiteboardPermissions;
  onPermissionsChange?: (permissions: WhiteboardPermissions) => void;
  initialPages?: WhiteboardPage[];
  onPagesChange?: (pages: WhiteboardPage[]) => void;
  onPageChange?: (pageIndex: number, pageId: string) => void;
  onEngineReady?: (engine: FabricWhiteboardEngine) => void;
  onLoadWorksheet?: (fileOrUrl: File | string) => void;
  worksheets?: WorksheetMaterial[];
  onSave?: (session: WhiteboardSessionRecord) => void;
  participants?: Participant[];
  initialSidePanelCollapsed?: boolean;
  restoreRoomId?: string;
  initialSessionStatus?: ClassSessionStatus;
  className?: string;
}

export const ClassroomWorkspace: React.FC<ClassroomWorkspaceProps> = ({
  roomId = 'room-1',
  role = 'teacher',
  userName,
  userId = `user_${role}_${Math.random().toString(36).substring(2, 7)}`,
  mediaSession,
  whiteboardAdapter,
  persistenceManager,
  initialMode = 'classroom',
  onModeChange,
  localStream: propLocalStream,
  remoteStream: propRemoteStream,
  remoteScreenStream: propRemoteScreenStream,
  initialQuality,
  audioDevices: propAudioDevices,
  videoDevices: propVideoDevices,
  onLeave,
  initialPermissions,
  onPermissionsChange: propOnPermissionsChange,
  initialPages,
  onPagesChange: propOnPagesChange,
  onPageChange: propOnPageChange,
  onEngineReady: propOnEngineReady,
  onLoadWorksheet: propOnLoadWorksheet,
  worksheets,
  onSave,
  participants: propParticipants,
  initialSidePanelCollapsed = true,
  restoreRoomId,
  initialSessionStatus,
  className = '',
}) => {
  // Mode State: 'classroom' (balanced grid) vs 'whiteboard' (maximized canvas)
  const [mode, setMode] = useState<WorkspaceMode>(initialMode);

  // Participant Names, Badges, & Star State
  const [customTeacherName, setCustomTeacherName] = useState<string>(
    userName || (role === 'teacher' ? 'Teacher' : 'Student')
  );
  const [isEditingTeacherName, setIsEditingTeacherName] = useState<boolean>(false);
  const [isLinkCopied, setIsLinkCopied] = useState<boolean>(false);
  const [studentStars, setStudentStars] = useState<Record<string, number>>({});

  useEffect(() => {
    if (userName) {
      setCustomTeacherName(userName);
    }
  }, [userName]);

  const localName = customTeacherName || userName || (role === 'teacher' ? 'Teacher' : 'Student');
  const remoteName = role === 'teacher' ? 'Student' : 'Teacher';
  const localRoleBadge = role === 'teacher' ? 'Teacher' : 'Student';
  const remoteRoleBadge = role === 'teacher' ? 'Student' : 'Teacher';

  // Remote participants list for multi-student support - empty until students actually join
  const remotePeers = useMemo(() => {
    if (propParticipants && propParticipants.length > 0) {
      const filtered = propParticipants.filter((p) => p.id !== userId);
      return filtered;
    }
    return [];
  }, [propParticipants, userId]);

  const teacherPeer = useMemo(() => {
    return remotePeers.find((p) => p.role === 'teacher') || remotePeers[0];
  }, [remotePeers]);

  const studentPeers = useMemo(() => {
    return remotePeers.filter((p) => p.role !== 'teacher');
  }, [remotePeers]);

  // Media Streams & Devices State
  const [localStream, setLocalStream] = useState<MediaStream | null>(
    propLocalStream || null
  );
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(
    propRemoteStream || null
  );
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const [remoteScreenStream, setRemoteScreenStream] = useState<MediaStream | null>(
    propRemoteScreenStream || null
  );
  const [screenSharerName, setScreenSharerName] = useState<string | undefined>();

  useEffect(() => {
    if (propRemoteScreenStream !== undefined) {
      setRemoteScreenStream(propRemoteScreenStream);
    }
  }, [propRemoteScreenStream]);
  const [quality, setQuality] = useState<ConnectionQuality>(
    initialQuality || createDefaultQuality()
  );

  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isRemoteAudioMuted] = useState(false);
  const [isRemoteCameraOff] = useState(false);

  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>(
    propAudioDevices || []
  );
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>(
    propVideoDevices || []
  );
  const [selectedAudioDeviceId, setSelectedAudioDeviceId] = useState<string>('');
  const [selectedVideoDeviceId, setSelectedVideoDeviceId] = useState<string>('');

  // Side Panel & Meeting Controls State
  const [isSidePanelCollapsed, setIsSidePanelCollapsed] = useState<boolean>(
    initialSidePanelCollapsed
  );
  const [studioActiveTab, setStudioActiveTab] = useState<StudioTabType>('people');
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [isScreenShareAllowedForStudents, setIsScreenShareAllowedForStudents] = useState<boolean>(false);
  const [isChatEnabledForStudents, setIsChatEnabledForStudents] = useState<boolean>(true);
  const previousTabBeforeScreenShareRef = useRef<string | null>(null);

  // Uploaded Document Library State
  const [uploadedDocuments, setUploadedDocuments] = useState<WorksheetMaterial[]>(
    worksheets || []
  );
  const currentDocumentBufferRef = useRef<Uint8Array | null>(null);
  const documentBuffersMap = useRef<Map<string, Uint8Array>>(new Map());

  useEffect(() => {
    if (worksheets && worksheets.length > 0) {
      setUploadedDocuments(worksheets);
    }
  }, [worksheets]);

  // Canvas Engine, Laser, & Realtime Delta Guards
  const isApplyingRemoteDeltaRef = useRef<boolean>(false);
  const engineRef = useRef<FabricWhiteboardEngine | null>(null);
  const laserEngineRef = useRef<LaserTrailEngine>(new LaserTrailEngine(1200));

  // User-scoped Undo/Redo Engine
  const undoRedoStackRef = useRef<UserUndoRedoStack>(new UserUndoRedoStack());
  const isExecutingUndoRedoRef = useRef<boolean>(false);
  const [canUndo, setCanUndo] = useState<boolean>(false);
  const [canRedo, setCanRedo] = useState<boolean>(false);

  // Background Canvas Grid Pattern State
  const [stageAspect, setStageAspect] = useState<'portrait' | '16:9'>('portrait');
  const [currentGrid, setCurrentGrid] = useState<GridPatternType>('blank');
  // Default active tool: Cursor / Select (prevents accidental stray marks on load)
  const [activeTool, setActiveTool] = useState<WhiteboardToolType>('select');
  // Document conversion progress state
  const [isConvertingDocument, setIsConvertingDocument] = useState<boolean>(false);

  // Classroom Timer HUD State
  const [isTimerOpen, setIsTimerOpen] = useState<boolean>(false);
  const [remoteTimerState, setRemoteTimerState] = useState<TimerState | undefined>(undefined);
  const [pastClasses, setPastClasses] = useState<PastClassRecord[]>(() => getPastClasses());

  // Session Lifecycle State
  const [sessionStatus, setSessionStatus] = useState<ClassSessionStatus>(
    initialSessionStatus || 'waiting'
  );
  const [lessonDurationSeconds, setLessonDurationSeconds] = useState<number>(0);
  const [starsAwarded, setStarsAwarded] = useState<number>(0);
  const [isEndClassModalOpen, setIsEndClassModalOpen] = useState<boolean>(false);

  useEffect(() => {
    if (initialSessionStatus) {
      setSessionStatus(initialSessionStatus);
    }
  }, [initialSessionStatus]);

  // Audio gating: silence remote audio for students until class is started
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const isStudentWaiting = role === 'student' && sessionStatus === 'waiting';
    const audioElements = document.querySelectorAll<HTMLAudioElement>('audio[data-livekit-audio]');
    audioElements.forEach((el) => {
      el.muted = isStudentWaiting;
    });
  }, [role, sessionStatus]);

  // Synchronized Lesson Video State
  const [isVideoSyncOpen, setIsVideoSyncOpen] = useState<boolean>(false);
  const [remoteVideoState, setRemoteVideoState] = useState<VideoSyncState | undefined>(undefined);

  useEffect(() => {
    if (sessionStatus !== 'in_progress') return;
    const interval = setInterval(() => {
      setLessonDurationSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [sessionStatus]);

  const handleStartClass = () => {
    setSessionStatus('in_progress');
    whiteboardAdapter?.broadcastCustomEvent?.('session-status-update', { status: 'in_progress' });
    schedulePersist(undefined, 'in_progress');
  };

  const handleEndClass = () => {
    setSessionStatus('completed');
    setIsEndClassModalOpen(true);
    whiteboardAdapter?.broadcastCustomEvent?.('session-status-update', { status: 'completed' });

    // Save full snapshot to Past Classes record
    try {
      const activeId = pageManagerRef.current.getActivePageId();
      if (engineRef.current) {
        pageManagerRef.current.updatePageCanvas(activeId, engineRef.current.exportJson());
      }
      const allPages = pageManagerRef.current.getAllPages();
      const snapshot = serializeWhiteboardSession(roomId, allPages, activeId, permissions);
      archiveClassToHistory(roomId, `Classroom Session (${roomId})`, lessonDurationSeconds, snapshot);
    } catch (err) {
      console.warn('Failed to archive class to past classes:', err);
    }
  };

  // Media Controls (Direct on Video & Remote Teacher Control)
  const handleToggleMic = useCallback(() => {
    if (localStream) {
      localStream.getAudioTracks().forEach((track) => {
        track.enabled = !track.enabled;
      });
    }
    if (mediaSession && typeof mediaSession.toggleMic === 'function') {
      const result = mediaSession.toggleMic();
      if (typeof result === 'boolean') {
        setIsMicMuted(!result);
      } else {
        setIsMicMuted((prev) => !prev);
      }
    } else {
      setIsMicMuted((prev) => !prev);
    }
  }, [localStream, mediaSession]);

  const handleToggleCamera = useCallback(() => {
    if (mediaSession && typeof mediaSession.toggleCamera === 'function') {
      const result = mediaSession.toggleCamera();
      if (typeof result === 'boolean') {
        setIsCameraOff(!result);
      } else {
        setIsCameraOff((prev) => !prev);
      }
      if (typeof (mediaSession as any).getLocalStream === 'function') {
        const refreshed = (mediaSession as any).getLocalStream();
        if (refreshed) {
          setLocalStream(refreshed);
        }
      }
    } else {
      if (localStream) {
        localStream.getVideoTracks().forEach((track) => {
          track.enabled = !track.enabled;
        });
      }
      setIsCameraOff((prev) => !prev);
    }
  }, [localStream, mediaSession]);

  // Remote media controls for teachers
  const handleRemoteToggleMic = useCallback((targetUserId: string) => {
    whiteboardAdapter?.broadcastCustomEvent?.('remote-media-control', {
      targetUserId,
      type: 'toggle-mic',
    });
  }, [whiteboardAdapter]);

  const handleRemoteToggleCamera = useCallback((targetUserId: string) => {
    whiteboardAdapter?.broadcastCustomEvent?.('remote-media-control', {
      targetUserId,
      type: 'toggle-camera',
    });
  }, [whiteboardAdapter]);

  // Copy Student Invite Link
  const handleCopyRoomLink = useCallback(() => {
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}/classroom/${encodeURIComponent(roomId)}?role=student`
        : `/classroom/${roomId}?role=student`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    setIsLinkCopied(true);
    setTimeout(() => setIsLinkCopied(false), 2500);
  }, [roomId]);

  // Student Reward Celebration Overlay State & Handlers
  const [activeReward, setActiveReward] = useState<RewardEvent | null>(null);

  const handleAwardStar = useCallback((targetStudentId: string, targetStudentName: string) => {
    const nextCount = (studentStars[targetStudentId] || 0) + 1;
    setStudentStars((prev) => ({
      ...prev,
      [targetStudentId]: nextCount,
    }));
    setStarsAwarded((prev) => prev + 1);

    const reward: RewardEvent = {
      id: `reward-${Date.now()}`,
      type: 'star',
      targetStudentId,
      starsCount: nextCount,
      teacherName: localName || 'Teacher',
      message: `Star Awarded to ${targetStudentName}! Outstanding!`,
      timestamp: Date.now(),
    };

    // Only the recipient student sees the celebration overlay
    if (userId === targetStudentId) {
      setActiveReward(reward);
    }

    whiteboardAdapter?.broadcastCustomEvent?.('student-reward', reward);
  }, [studentStars, localName, userId, whiteboardAdapter]);

  const handleTriggerReward = useCallback((type: RewardType = 'star') => {
    const targetPeer = remotePeers.find((p) => p.role !== 'teacher') || remotePeers[0];
    if (targetPeer) {
      handleAwardStar(targetPeer.id, targetPeer.name);
    } else {
      const reward: RewardEvent = {
        id: `reward-${Date.now()}`,
        type,
        teacherName: localName || 'Teacher',
        message: type === 'star' ? 'Star Awarded! Outstanding!' : 'Great Work!',
        timestamp: Date.now(),
      };
      if (role === 'student') {
        setActiveReward(reward);
      }
      setStarsAwarded((prev) => prev + 1);
      whiteboardAdapter?.broadcastCustomEvent?.('student-reward', reward);
    }
  }, [remotePeers, handleAwardStar, localName, role, whiteboardAdapter]);

  // Follow-Teacher Viewport Synchronization State
  const [isFollowTeacherEnabled, setIsFollowTeacherEnabled] = useState<boolean>(false);
  const [remoteViewport, setRemoteViewport] = useState<{ zoom: number; panX: number; panY: number } | undefined>(undefined);
  const currentViewportRef = useRef<{ zoom: number; panX: number; panY: number }>({ zoom: 1.25, panX: 0, panY: 0 });

  // Whiteboard Pages & Navigation
  const defaultInitialPages = useMemo(
    () =>
      initialPages && initialPages.length > 0
        ? initialPages
        : [
            createDefaultWhiteboardPage('page-1', 1, 'Whiteboard'),
          ],
    [initialPages]
  );

  const pageManagerRef = useRef<WhiteboardPageManager>(
    new WhiteboardPageManager(defaultInitialPages)
  );
  const [pages, setPages] = useState<WhiteboardPage[]>(() =>
    pageManagerRef.current.getAllPages()
  );
  const [currentPageIndex, setCurrentPageIndex] = useState<number>(1);

  // Authoritative Permissions
  const [permissions, setPermissions] = useState<WhiteboardPermissions>(() =>
    initialPermissions || { ...defaultWhiteboardPermissions(), isLockedGlobally: false }
  );

  // Sync page lock states with authoritative permissions
  const syncPagesWithPermissions = useCallback((perms: WhiteboardPermissions) => {
    const allPages = pageManagerRef.current.getAllPages();
    allPages.forEach((p) => {
      const locked = Boolean(perms.isLockedGlobally || perms.tabLocks?.[p.id]);
      pageManagerRef.current.setPageLocked(p.id, locked);
    });
    setPages(pageManagerRef.current.getAllPages());
  }, []);

  // Sync prop changes for initialPermissions and initialPages
  useEffect(() => {
    if (initialPermissions) {
      setPermissions(initialPermissions);
      syncPagesWithPermissions(initialPermissions);
    }
  }, [initialPermissions, syncPagesWithPermissions]);

  useEffect(() => {
    if (initialPages && initialPages.length > 0) {
      pageManagerRef.current = new WhiteboardPageManager(initialPages);
      setPages(pageManagerRef.current.getAllPages());
      setCurrentPageIndex(pageManagerRef.current.getActivePageIndex() + 1);

      if (engineRef.current) {
        const activePage = pageManagerRef.current.getActivePage();
        if (activePage) {
          if (activePage.canvasJson) {
            engineRef.current.loadJson(activePage.canvasJson).catch(() => {});
          }
          const resolvedBg =
            activePage.backgroundImageUrl ||
            (activePage.pdfDocument?.pages ? activePage.pdfDocument.pages[(activePage.pdfDocument.currentPage || 1) - 1] : undefined) ||
            activePage.thumbnailUrl;
          if (resolvedBg) {
            engineRef.current.setBackgroundImage(resolvedBg).catch(() => {});
          }
        }
      }
    }
  }, [initialPages]);

  // Persistence Helper
  const schedulePersist = useCallback(
    (updatedPermissions?: WhiteboardPermissions, updatedStatus?: ClassSessionStatus) => {
      if (!persistenceManager) return;
      const currentPerms = updatedPermissions || permissions;
      const activeId = pageManagerRef.current.getActivePageId();
      const currentStatus = updatedStatus || sessionStatus;

      // Synchronize latest canvas state from engine before saving
      if (engineRef.current) {
        const currentJson = engineRef.current.exportJson();
        pageManagerRef.current.updatePageCanvas(activeId, currentJson);
        const activePage = pageManagerRef.current.getActivePage();
        if (activePage?.pdfDocument) {
          const subPage = activePage.pdfDocument.currentPage || 1;
          if (!activePage.pdfDocument.pageStrokes) {
            activePage.pdfDocument.pageStrokes = {};
          }
          activePage.pdfDocument.pageStrokes[subPage] = currentJson;
        }
      }

      const currentPages = pageManagerRef.current.getAllPages();
      const sessionRecord = serializeWhiteboardSession(
        roomId,
        currentPages,
        activeId,
        currentPerms,
        currentViewportRef.current,
        currentStatus
      );
      persistenceManager.scheduleSave(sessionRecord);
      onSave?.(sessionRecord);
    },
    [persistenceManager, permissions, roomId, onSave, sessionStatus]
  );

  // Guard against reload data loss: synchronously schedule and flush on window unload/pagehide
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (persistenceManager) {
        schedulePersist();
        persistenceManager.flush().catch(() => {});
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
    };
  }, [persistenceManager, schedulePersist]);

  // Subscribe to real-time adapter deltas
  useEffect(() => {
    if (!whiteboardAdapter) return;

    const unsubscribe = whiteboardAdapter.onDelta((delta) => {
      if (delta.type === 'object-added') {
        const activeId = pageManagerRef.current.getActivePageId();
        if (delta.pageId === activeId && engineRef.current && delta.objectJson) {
          isApplyingRemoteDeltaRef.current = true;
          try {
            if (!engineRef.current.getObjectById(delta.objectJson.id)) {
              engineRef.current.addObject(delta.objectJson);
            }
          } finally {
            isApplyingRemoteDeltaRef.current = false;
          }
        }
      } else if (delta.type === 'object-modified') {
        const activeId = pageManagerRef.current.getActivePageId();
        if (delta.pageId === activeId && engineRef.current && delta.objectId) {
          isApplyingRemoteDeltaRef.current = true;
          try {
            if (
              delta.objectId === '__page_background__' &&
              delta.properties?.backgroundImageUrl
            ) {
              engineRef.current.setBackgroundImage(delta.properties.backgroundImageUrl);
              pageManagerRef.current.updatePageBackground(
                activeId,
                delta.properties.backgroundPdfUrl,
                delta.properties.subPage || 1,
                delta.properties.backgroundImageUrl
              );
              if (delta.properties.pdfDocument) {
                pageManagerRef.current.setPagePdfDocument(activeId, delta.properties.pdfDocument);
              } else if (delta.properties.subPage) {
                const curDoc = pageManagerRef.current.getActivePage()?.pdfDocument;
                if (curDoc) {
                  curDoc.currentPage = delta.properties.subPage;
                  pageManagerRef.current.setPagePdfDocument(activeId, curDoc);
                }
              }
              setPages(pageManagerRef.current.getAllPages());
            } else {
              engineRef.current.modifyObject(delta.objectId, delta.properties);
            }
          } finally {
            isApplyingRemoteDeltaRef.current = false;
          }
        }
      } else if (delta.type === 'object-removed') {
        const activeId = pageManagerRef.current.getActivePageId();
        if (delta.pageId === activeId && engineRef.current && delta.objectId) {
          isApplyingRemoteDeltaRef.current = true;
          try {
            engineRef.current.removeObject(delta.objectId);
          } finally {
            isApplyingRemoteDeltaRef.current = false;
          }
        }
      } else if (delta.type === 'laser-move') {
        if (delta.laserPoint) {
          laserEngineRef.current.addPoint(delta.laserPoint.x, delta.laserPoint.y);
        }
      } else if (delta.type === 'page-switch') {
        if (delta.pageId) {
          if (!pageManagerRef.current.getPageById(delta.pageId)) {
            pageManagerRef.current.addPage(delta.properties?.title, undefined, undefined, delta.pageId);
          }
          if (engineRef.current) {
            const curId = pageManagerRef.current.getActivePageId();
            if (curId && curId !== delta.pageId) {
              pageManagerRef.current.updatePageCanvas(curId, engineRef.current.exportJson());
            }
          }
          pageManagerRef.current.setActivePage(delta.pageId);
          const idx = pageManagerRef.current.getActivePageIndex();
          setCurrentPageIndex(idx + 1);
          setPages([...pageManagerRef.current.getAllPages()]);
          const target = pageManagerRef.current.getActivePage();
          if (engineRef.current && target) {
            if (target.canvasJson && target.canvasJson.objects && target.canvasJson.objects.length > 0) {
              engineRef.current.loadJson(target.canvasJson);
            } else {
              engineRef.current.clearCurrentPage(true);
            }
            const resolvedBg =
              target.backgroundImageUrl ||
              (target.pdfDocument?.pages ? target.pdfDocument.pages[(target.pdfDocument.currentPage || 1) - 1] : undefined) ||
              target.thumbnailUrl;
            if (resolvedBg) {
              engineRef.current.setBackgroundImage(resolvedBg).catch(() => {});
            } else {
              engineRef.current.clearBackgroundImage();
            }
          }
        }
      } else if (delta.type === 'permissions-update') {
        if (delta.permissions) {
          setPermissions(delta.permissions);
          syncPagesWithPermissions(delta.permissions);
          propOnPermissionsChange?.(delta.permissions);
        }
      } else if (delta.type === 'page-added') {
        if (delta.pageId && !pageManagerRef.current.getPageById(delta.pageId)) {
          pageManagerRef.current.addPage(delta.properties?.title, undefined, undefined, delta.pageId);
          if (role === 'student') {
            pageManagerRef.current.setActivePage(delta.pageId);
            setCurrentPageIndex(pageManagerRef.current.getActivePageIndex() + 1);
          }
          setPages(pageManagerRef.current.getAllPages());
          propOnPagesChange?.(pageManagerRef.current.getAllPages());
        }
      } else if (delta.type === 'page-deleted') {
        if (delta.pageId) {
          pageManagerRef.current.deletePage(delta.pageId);
          setPages(pageManagerRef.current.getAllPages());
          setCurrentPageIndex(pageManagerRef.current.getActivePageIndex() + 1);
          propOnPagesChange?.(pageManagerRef.current.getAllPages());
        }
      }
    });

    return () => {
      unsubscribe();
    };
  }, [whiteboardAdapter, propOnPermissionsChange, propOnPagesChange]);

  // Subscribe to real-time adapter custom events (rewards, timer, lifecycle, viewport)
  useEffect(() => {
    if (!whiteboardAdapter || typeof (whiteboardAdapter as any).onCustomEvent !== 'function') return;
    const unsubscribe = (whiteboardAdapter as any).onCustomEvent((eventName: string, payload: any) => {
      if (eventName === 'student-reward') {
        if (payload?.targetStudentId) {
          setStudentStars((prev) => ({
            ...prev,
            [payload.targetStudentId]: payload.starsCount ?? ((prev[payload.targetStudentId] || 0) + 1),
          }));
          if (payload.targetStudentId === userId) {
            setActiveReward(payload);
          }
        } else {
          if (role === 'student') {
            setActiveReward(payload);
          }
        }
        setStarsAwarded((prev) => prev + 1);
      } else if (eventName === 'remote-media-control') {
        const isTarget =
          payload?.targetUserId === userId ||
          payload?.targetUserId === localName ||
          (role === 'student' && (!payload?.targetUserId || payload?.targetUserId === 'student' || payload?.targetUserId === 'all-students'));
        if (isTarget) {
          if (payload.type === 'toggle-mic' || (payload.type === 'mute-mic' && !isMicMuted)) {
            handleToggleMic();
          } else if (payload.type === 'toggle-camera') {
            handleToggleCamera();
          }
        }
      } else if (eventName === 'screen-share-state') {
        if (payload?.isSharing) {
          if (payload.sharerId !== userId) {
            setScreenSharerName(payload.sharerName || 'Participant');
            if (payload.screenStream) {
              setRemoteScreenStream(payload.screenStream);
            }
            // Idempotent guard: only trigger openScreenShareTab if not already open
            const hasScreenShareTab = pageManagerRef.current.getAllPages().some((p) => p.isScreenShareTab);
            if (!hasScreenShareTab) {
              openScreenShareTab(payload.sharerName || 'Participant');
            }
          }
        } else {
          if (payload?.sharerId !== userId) {
            setRemoteScreenStream(null);
            setScreenSharerName(undefined);
            closeScreenShareTab();
          }
        }
      } else if (eventName === 'chat-message') {
        const ChatMsgSchema = z.object({
          id: z.string().min(1),
          senderId: z.string().min(1),
          senderName: z.string().min(1),
          senderRole: z.enum(['teacher', 'student']),
          text: z.string().min(1),
          timestamp: z.union([z.string(), z.number()]),
        });
        const parsed = ChatMsgSchema.safeParse(payload);
        if (parsed.success && parsed.data.senderId !== userId) {
          setMessages((prev) => [...prev, parsed.data as ChatMessage]);
          if (isSidePanelCollapsed || studioActiveTab !== 'chat') {
            setUnreadChatCount((prev) => prev + 1);
            playChatNotificationChime();
          }
        }
      } else if (eventName === 'tab-lock-update') {
        if (payload?.pageId) {
          const nextLocked = Boolean(payload.isLocked);
          pageManagerRef.current.setPageLocked(payload.pageId, nextLocked);
          setPages(pageManagerRef.current.getAllPages());
          setPermissions((prev) => ({
            ...prev,
            tabLocks: {
              ...prev.tabLocks,
              [payload.pageId]: nextLocked,
            },
          }));
        }
      } else if (eventName === 'screen-share-permission-update') {
        setIsScreenShareAllowedForStudents(Boolean(payload?.allowed));
      } else if (eventName === 'chat-permission-update') {
        setIsChatEnabledForStudents(Boolean(payload?.enabled));
      } else if (eventName === 'timer-state') {
        const TimerStateSchema = z.object({
          mode: z.enum(['countdown', 'stopwatch']),
          remainingSeconds: z.number().nonnegative(),
          initialSeconds: z.number().nonnegative(),
          isRunning: z.boolean(),
          isAlarm: z.boolean(),
        });
        const parsed = TimerStateSchema.safeParse(payload);
        if (parsed.success) {
          setRemoteTimerState(parsed.data);
        }
      } else if (eventName === 'orientation-change') {
        const parsed = z
          .object({ orientation: z.enum(['portrait', '16:9']) })
          .safeParse(payload);
        if (parsed.success) {
          setStageAspect(parsed.data.orientation);
        }
      } else if (eventName === 'tabs-sync') {
        const TabsSyncSchema = z.object({
          pages: z
            .array(
              z.object({
                id: z.string().min(1),
                title: z.string().optional(),
                pageNumber: z.number().optional(),
                isLocked: z.boolean().optional(),
              })
            )
            .min(1),
          activePageId: z.string().min(1),
        });
        const parsed = TabsSyncSchema.safeParse(payload);
        if (parsed.success && role === 'student') {
          pageManagerRef.current.replacePagesFromSync(
            parsed.data.pages,
            parsed.data.activePageId
          );
          const syncedPages = pageManagerRef.current.getAllPages();
          setPages(syncedPages);
          setCurrentPageIndex(pageManagerRef.current.getActivePageIndex() + 1);
          const activeTarget = pageManagerRef.current.getActivePage();
          if (engineRef.current && activeTarget) {
            if (activeTarget.canvasJson?.objects?.length > 0) {
              engineRef.current.loadJson(activeTarget.canvasJson);
            } else {
              engineRef.current.clearCurrentPage(true);
            }
          }
          propOnPagesChange?.(syncedPages);
        }
      } else if (eventName === 'viewport-change') {
        setRemoteViewport(payload);
      } else if (eventName === 'session-status-update') {
        if (payload?.status) {
          setSessionStatus(payload.status);
          if (payload.status === 'completed') {
            setIsEndClassModalOpen(true);
          }
        }
      } else if (eventName === 'video-sync-state') {
        setRemoteVideoState(payload);
        if (payload?.url) {
          setIsVideoSyncOpen(true);
        }
      } else if (eventName === 'restore-whiteboard-session') {
        if (payload?.pages && Array.isArray(payload.pages)) {
          pageManagerRef.current = new WhiteboardPageManager(payload.pages);
          setPages([...payload.pages]);
          const target = pageManagerRef.current.getPageById(payload.activePageId) || payload.pages[0];
          if (target) {
            pageManagerRef.current.setActivePage(target.id);
            const idx = pageManagerRef.current.getActivePageIndex();
            setCurrentPageIndex(idx + 1);
            if (engineRef.current) {
              if (target.canvasJson) {
                engineRef.current.loadJson(target.canvasJson);
              } else {
                engineRef.current.clearCurrentPage(true);
              }
              const bgUrl = target.backgroundImageUrl || target.thumbnailUrl;
              if (bgUrl) {
                engineRef.current.setBackgroundImage(bgUrl).catch(() => {});
              } else {
                engineRef.current.clearBackgroundImage();
              }
            }
          }
        }
      }
    });
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [whiteboardAdapter]);

  // Whiteboard Restoration Handler from Past Classes
  const handleRestoreWhiteboard = useCallback(
    (pastClass: PastClassRecord) => {
      const snapshot = pastClass.whiteboardSnapshot;
      if (!snapshot || !snapshot.pages || snapshot.pages.length === 0) return;

      const deserialized = deserializeWhiteboardSession(snapshot);
      const restoredPages = deserialized.pages;

      pageManagerRef.current = new WhiteboardPageManager(restoredPages);
      setPages([...restoredPages]);
      const initialIdx = restoredPages.findIndex((p) => p.id === deserialized.activePageId);
      const targetIdx = initialIdx >= 0 ? initialIdx : 0;
      setCurrentPageIndex(targetIdx + 1);

      const activePage = restoredPages[targetIdx];
      if (engineRef.current && activePage) {
        if (activePage.canvasJson && activePage.canvasJson.objects && activePage.canvasJson.objects.length > 0) {
          engineRef.current.loadJson(activePage.canvasJson);
        } else {
          engineRef.current.clearCurrentPage(true);
        }
        const bgUrl =
          activePage.backgroundImageUrl ||
          activePage.thumbnailUrl ||
          (activePage.pdfDocument?.pages && activePage.pdfDocument.pages[0]);
        if (bgUrl) {
          engineRef.current.setBackgroundImage(bgUrl).catch(() => {});
        } else {
          engineRef.current.clearBackgroundImage();
        }
      }

      // Restore zoom and pan viewport state if available
      if (deserialized.viewport) {
        currentViewportRef.current = deserialized.viewport;
        setRemoteViewport(deserialized.viewport);
      }

      whiteboardAdapter?.broadcastCustomEvent?.('restore-whiteboard-session', {
        pages: restoredPages,
        activePageId: activePage?.id || restoredPages[0].id,
      });
      schedulePersist();
    },
    [schedulePersist, whiteboardAdapter]
  );

  // Load restoreRoomId if specified on initial mount
  useEffect(() => {
    if (!restoreRoomId) return;
    let isCancelled = false;
    getPastClassWhiteboard(restoreRoomId).then((snapshot) => {
      if (!isCancelled && snapshot && snapshot.pages && snapshot.pages.length > 0) {
        handleRestoreWhiteboard({
          id: `restored-${restoreRoomId}`,
          roomId: restoreRoomId,
          title: `Restored ${restoreRoomId}`,
          date: new Date().toISOString(),
          durationSeconds: 0,
          pageCount: snapshot.pages.length,
          whiteboardSnapshot: snapshot,
        });
      }
    });
    return () => {
      isCancelled = true;
    };
  }, [restoreRoomId, handleRestoreWhiteboard]);

  // User-scoped Undo and Redo Execution Handlers
  const handleUndo = useCallback(() => {
    if (!undoRedoStackRef.current.canUndo(userId)) {
      if (engineRef.current) {
        const objs = engineRef.current.getObjects();
        if (objs.length > 0) {
          const lastObj = objs[objs.length - 1];
          engineRef.current.removeObject(lastObj.id);
          const activeId = pageManagerRef.current.getActivePageId();
          pageManagerRef.current.updatePageCanvas(activeId, engineRef.current.exportJson());
          whiteboardAdapter?.broadcastDelete(activeId, lastObj.id).catch(() => {});
          schedulePersist();
          setCanUndo(objs.length - 1 > 0);
          return;
        }
      }
      return;
    }
    const cmd = undoRedoStackRef.current.undo(userId);
    if (!cmd || !engineRef.current) return;

    isExecutingUndoRedoRef.current = true;
    try {
      const activeId = pageManagerRef.current.getActivePageId();
      if (cmd.action === 'add') {
        engineRef.current.removeObject(cmd.objectId);
        whiteboardAdapter?.broadcastDelete(activeId, cmd.objectId).catch(() => {});
      } else if (cmd.action === 'delete') {
        if (cmd.beforeState) {
          engineRef.current.addObject(cmd.beforeState);
          whiteboardAdapter?.broadcastAdd(activeId, cmd.beforeState).catch(() => {});
        }
      } else if (cmd.action === 'modify') {
        if (cmd.beforeState) {
          engineRef.current.modifyObject(cmd.objectId, cmd.beforeState);
          whiteboardAdapter?.broadcastModify(activeId, cmd.objectId, cmd.beforeState).catch(() => {});
        }
      }
      pageManagerRef.current.updatePageCanvas(activeId, engineRef.current.exportJson());
      schedulePersist();
    } finally {
      isExecutingUndoRedoRef.current = false;
    }

    setCanUndo(undoRedoStackRef.current.canUndo(userId) || (engineRef.current ? engineRef.current.getObjects().length > 0 : false));
    setCanRedo(undoRedoStackRef.current.canRedo(userId));
  }, [userId, whiteboardAdapter, schedulePersist]);

  const handleRedo = useCallback(() => {
    if (!undoRedoStackRef.current.canRedo(userId)) return;
    const cmd = undoRedoStackRef.current.redo(userId);
    if (!cmd || !engineRef.current) return;

    isExecutingUndoRedoRef.current = true;
    try {
      const activeId = pageManagerRef.current.getActivePageId();
      if (cmd.action === 'add') {
        if (cmd.afterState) {
          engineRef.current.addObject(cmd.afterState);
          whiteboardAdapter?.broadcastAdd(activeId, cmd.afterState).catch(() => {});
        }
      } else if (cmd.action === 'delete') {
        engineRef.current.removeObject(cmd.objectId);
        whiteboardAdapter?.broadcastDelete(activeId, cmd.objectId).catch(() => {});
      } else if (cmd.action === 'modify') {
        if (cmd.afterState) {
          engineRef.current.modifyObject(cmd.objectId, cmd.afterState);
          whiteboardAdapter?.broadcastModify(activeId, cmd.objectId, cmd.afterState).catch(() => {});
        }
      }
      pageManagerRef.current.updatePageCanvas(activeId, engineRef.current.exportJson());
      schedulePersist();
    } finally {
      isExecutingUndoRedoRef.current = false;
    }

    setCanUndo(undoRedoStackRef.current.canUndo(userId) || (engineRef.current ? engineRef.current.getObjects().length > 0 : false));
    setCanRedo(undoRedoStackRef.current.canRedo(userId));
  }, [userId, whiteboardAdapter, schedulePersist]);

  // Teacher Viewport Broadcast Handler
  const handleViewportChange = useCallback(
    (viewport: { zoom: number; panX: number; panY: number }) => {
      currentViewportRef.current = viewport;
      if (
        role === 'teacher' &&
        whiteboardAdapter &&
        typeof (whiteboardAdapter as any).broadcastCustomEvent === 'function'
      ) {
        (whiteboardAdapter as any).broadcastCustomEvent('viewport-change', viewport);
      }
    },
    [role, whiteboardAdapter]
  );

  const currentActivePageId =
    pages[currentPageIndex - 1]?.id ||
    pageManagerRef.current.getActivePageId() ||
    pages[0]?.id ||
    'page-1';
  const activeWhiteboardPage = useMemo(() => {
    return (
      pages.find((p) => p.id === currentActivePageId) ||
      pageManagerRef.current.getPageById(currentActivePageId) ||
      pages[currentPageIndex - 1] ||
      null
    );
  }, [pages, currentActivePageId, currentPageIndex]);
  const isStudentGranted = Boolean(permissions.studentDrawingGranted?.[userId]);
  const isCurrentTabLocked = Boolean(
    activeWhiteboardPage?.isLocked || permissions.tabLocks?.[currentActivePageId]
  );
  const isStudentReadOnly =
    role === 'student' &&
    (sessionStatus === 'waiting' ||
      ((Boolean(permissions.isLockedGlobally) || isCurrentTabLocked) && !isStudentGranted));

  // Global Keyboard Shortcuts (Ctrl+Z, Ctrl+Y, Cmd+Z, Cmd+Shift+Z, Lock, Z-Order)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const isMac =
        typeof navigator !== 'undefined' &&
        /Mac|iPod|iPhone|iPad/.test(navigator.platform);
      const modKey = isMac ? e.metaKey : e.ctrlKey;
      const isLaserOnlyStudent =
        role === 'student' && Boolean(permissions.laserPointerOnly) && !isStudentReadOnly;

      if (!modKey) {
        if (e.key === 'h' || e.key === 'H') {
          setActiveTool('pan');
        } else if (e.key === 'v' || e.key === 'V') {
          if (!isLaserOnlyStudent) {
            setActiveTool('select');
          }
        } else if (isStudentReadOnly) {
          return;
        } else if (e.key === 'l' || e.key === 'L') {
          setActiveTool('laser');
        } else if (isLaserOnlyStudent) {
          return;
        } else if (e.key === 'p' || e.key === 'P') {
          setActiveTool('pen');
        } else if (e.key === 'b' || e.key === 'B') {
          setActiveTool('pencil');
        } else if (e.key === 'e' || e.key === 'E') {
          setActiveTool('eraser');
        } else if (e.key === 't' || e.key === 'T') {
          setActiveTool('text');
        } else if (e.key === 's' || e.key === 'S') {
          setActiveTool('sticky');
        }
        return;
      }

      if (isStudentReadOnly || isLaserOnlyStudent) {
        return;
      }

      if (e.key === 'z' || e.key === 'Z') {
        if (e.shiftKey) {
          e.preventDefault();
          handleRedo();
        } else {
          e.preventDefault();
          handleUndo();
        }
      } else if (e.key === 'y' || e.key === 'Y') {
        e.preventDefault();
        handleRedo();
      } else if (e.shiftKey && (e.key === 'l' || e.key === 'L')) {
        // Excalidraw Lock / Unlock Selected Objects
        const selected = engineRef.current?.getSelectedObjects() || [];
        if (selected.length > 0) {
          e.preventDefault();
          selected.forEach((obj: any) => {
            if (engineRef.current?.isObjectLocked(obj.id)) {
              engineRef.current?.unlockObject(obj.id);
            } else {
              engineRef.current?.lockObject(obj.id);
            }
          });
        }
      } else if (e.key === ']') {
        // Excalidraw Bring Forward / Bring to Front
        const selected = engineRef.current?.getSelectedObjects() || [];
        if (selected.length > 0) {
          e.preventDefault();
          selected.forEach((obj: any) => {
            if (e.shiftKey) {
              engineRef.current?.bringToFront(obj.id);
            } else {
              engineRef.current?.bringForward(obj.id);
            }
          });
        }
      } else if (e.key === '[') {
        // Excalidraw Send Backward / Send to Back
        const selected = engineRef.current?.getSelectedObjects() || [];
        if (selected.length > 0) {
          e.preventDefault();
          selected.forEach((obj: any) => {
            if (e.shiftKey) {
              engineRef.current?.sendToBack(obj.id);
            } else {
              engineRef.current?.sendBackward(obj.id);
            }
          });
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleUndo, handleRedo]);

  // Engine Ready Callback & Object Mutation Listeners
  const handleEngineReady = useCallback(
    (engine: FabricWhiteboardEngine) => {
      engineRef.current = engine;

      // Hydrate state from active page
      const activePage = pageManagerRef.current.getActivePage();
      if (activePage) {
        if (activePage.canvasJson) {
          engine.loadJson(activePage.canvasJson).catch(() => {});
        }
        const resolvedBg =
          activePage.backgroundImageUrl ||
          (activePage.pdfDocument?.pages ? activePage.pdfDocument.pages[(activePage.pdfDocument.currentPage || 1) - 1] : undefined) ||
          activePage.thumbnailUrl;
        if (resolvedBg) {
          engine.setBackgroundImage(resolvedBg).catch(() => {});
        }
      }

      engine.onObjectAdded((obj) => {
        if (isApplyingRemoteDeltaRef.current) return;
        if (!isExecutingUndoRedoRef.current) {
          undoRedoStackRef.current.recordAdd(obj.id, obj, userId);
          setCanUndo(undoRedoStackRef.current.canUndo(userId));
          setCanRedo(undoRedoStackRef.current.canRedo(userId));
        }
        const activeId = pageManagerRef.current.getActivePageId();
        pageManagerRef.current.updatePageCanvas(activeId, engine.exportJson());
        whiteboardAdapter?.broadcastAdd(activeId, obj).catch(() => {});
        schedulePersist();
      });

      engine.onObjectModified((obj) => {
        if (isApplyingRemoteDeltaRef.current) return;
        const activeId = pageManagerRef.current.getActivePageId();
        pageManagerRef.current.updatePageCanvas(activeId, engine.exportJson());
        whiteboardAdapter?.broadcastModify(activeId, obj.id, obj).catch(() => {});
        schedulePersist();
      });

      engine.onObjectRemoved((objId) => {
        if (isApplyingRemoteDeltaRef.current) return;
        if (!isExecutingUndoRedoRef.current) {
          const removedObj = engine.getLastRemovedObject();
          if (removedObj) {
            undoRedoStackRef.current.recordDelete(objId, removedObj, userId);
            setCanUndo(undoRedoStackRef.current.canUndo(userId));
            setCanRedo(undoRedoStackRef.current.canRedo(userId));
          }
        }
        const activeId = pageManagerRef.current.getActivePageId();
        pageManagerRef.current.updatePageCanvas(activeId, engine.exportJson());
        whiteboardAdapter?.broadcastDelete(activeId, objId).catch(() => {});
        schedulePersist();
      });

      propOnEngineReady?.(engine);
    },
    [userId, whiteboardAdapter, schedulePersist, propOnEngineReady]
  );

  // Background Grid Mode Handler
  const handleChangeGrid = useCallback((grid: GridPatternType) => {
    setCurrentGrid(grid);
    const engineGrid =
      grid === 'blank' ? 'none' : grid === 'lined' ? 'lines' : grid;
    engineRef.current?.setGridType(engineGrid);
  }, []);

  // 1-Click PNG Image Export
  const handleExportImage = useCallback(() => {
    if (typeof document === 'undefined') return;
    const canvas = document.querySelector(
      'canvas[data-testid="whiteboard-canvas"]'
    ) as HTMLCanvasElement | null;
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const activePage = pageManagerRef.current.getActivePage();
      const filename = `lesson-${roomId}-page-${
        activePage?.pageNumber || currentPageIndex
      }.png`;
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error('Failed to export canvas image:', err);
    }
  }, [roomId, currentPageIndex]);

  const handleExportPdf = useCallback(async () => {
    try {
      const { exportAnnotatedPdf, downloadPdfBlob, renderCanvasJsonToDataUrl } = await import(
        '../../lib/whiteboard/pdf-lib-export'
      );

      const exportPages = [];
      const currentActiveId = pageManagerRef.current.getActivePageId();

      if (engineRef.current) {
        pageManagerRef.current.updatePageCanvas(
          currentActiveId,
          engineRef.current.exportJson()
        );
      }

      const allPages = pageManagerRef.current.getAllPages();
      let pageNum = 1;

      for (const p of allPages) {
        if (p.pdfDocument && p.pdfDocument.pages && p.pdfDocument.pages.length > 0) {
          for (let subIdx = 0; subIdx < p.pdfDocument.pages.length; subIdx++) {
            const subPageNum = subIdx + 1;
            const bgUrl = p.pdfDocument.pages[subIdx];
            let annotationDataUrl: string | undefined;

            if (
              p.id === currentActiveId &&
              engineRef.current &&
              (p.pdfDocument.currentPage || 1) === subPageNum
            ) {
              const exported = engineRef.current.exportDataUrl();
              if (exported) annotationDataUrl = exported;
            } else {
              const subStrokes = p.pdfDocument.pageStrokes?.[subPageNum];
              if (subStrokes && Array.isArray(subStrokes.objects) && subStrokes.objects.length > 0) {
                const rendered = renderCanvasJsonToDataUrl(subStrokes, 1920, 1080);
                if (rendered) annotationDataUrl = rendered;
              }
            }

            exportPages.push({
              pageNumber: pageNum++,
              backgroundImageUrl: bgUrl,
              annotationDataUrl,
              width: 1200,
              height: 1600,
            });
          }
        } else {
          let annotationDataUrl: string | undefined;
          if (p.id === currentActiveId && engineRef.current) {
            const exported = engineRef.current.exportDataUrl();
            if (exported) annotationDataUrl = exported;
          } else if (p.canvasJson && Array.isArray(p.canvasJson.objects) && p.canvasJson.objects.length > 0) {
            const rendered = renderCanvasJsonToDataUrl(p.canvasJson, 1920, 1080);
            if (rendered) annotationDataUrl = rendered;
          }

          exportPages.push({
            pageNumber: pageNum++,
            backgroundImageUrl: p.backgroundImageUrl || p.thumbnailUrl,
            annotationDataUrl,
            width: 1200,
            height: 1600,
          });
        }
      }

      const pdfBytes = await exportAnnotatedPdf(exportPages, {
        title: `Lesson Summary - ${roomId}`,
        author: 'Injasraj',
        pageWidth: 1200,
        pageHeight: 1600,
      });

      downloadPdfBlob(pdfBytes, `lesson-${roomId}-full-summary.pdf`);
    } catch (err) {
      console.warn('pdf-lib export failed, falling back to legacy multi-page export:', err);
      downloadMultiPagePdf(pages, roomId).catch((fallbackErr) => {
        console.error('Failed to export lesson PDF:', fallbackErr);
      });
    }
  }, [pages, roomId]);

  // Guarded Page Clear Handler (Preserves Locked Worksheet Background)
  const handleClearPage = useCallback(() => {
    if (!engineRef.current) return;
    const currentObjs = engineRef.current.getObjects();
    if (currentObjs.length > 0) {
      currentObjs.forEach((obj: any) => {
        undoRedoStackRef.current.recordDelete(obj.id, obj, userId);
      });
      setCanUndo(true);
    }
    engineRef.current.clearCurrentPage(true);
    const activeId = pageManagerRef.current.getActivePageId();
    pageManagerRef.current.updatePageCanvas(activeId, engineRef.current.exportJson());
    whiteboardAdapter?.broadcastDelete(activeId, '__all__').catch(() => {});
    schedulePersist();
  }, [userId, whiteboardAdapter, schedulePersist]);

  // Laser move handler
  const handleLaserMove = useCallback(
    (pt: { x: number; y: number }) => {
      const activeId = pageManagerRef.current.getActivePageId();
      whiteboardAdapter
        ?.broadcastLaser(activeId, {
          x: pt.x,
          y: pt.y,
          timestamp: Date.now(),
        })
        .catch(() => {});
    },
    [whiteboardAdapter]
  );

  // Chat Messages
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'm-1',
      senderId: 'system',
      senderName: 'Classroom',
      text: `Welcome to classroom ${roomId}!`,
      timestamp: Date.now(),
    },
  ]);

  // Sync prop changes
  useEffect(() => {
    if (propLocalStream !== undefined) setLocalStream(propLocalStream);
  }, [propLocalStream]);

  useEffect(() => {
    if (propRemoteStream !== undefined) setRemoteStream(propRemoteStream);
  }, [propRemoteStream]);

  useEffect(() => {
    if (initialQuality) setQuality(initialQuality);
  }, [initialQuality]);

  useEffect(() => {
    if (propAudioDevices) setAudioDevices(propAudioDevices);
    if (propVideoDevices) setVideoDevices(propVideoDevices);
  }, [propAudioDevices, propVideoDevices]);

  // Wire media session callbacks
  useEffect(() => {
    if (!mediaSession) return;

    mediaSession.onRemoteTrack?.((track, stream) => {
      setRemoteStream(stream);
    });

    mediaSession.onQualityMetrics?.((metrics) => {
      setQuality(metrics);
    });
  }, [mediaSession]);

  // Mode Toggle Handler
  const handleToggleMode = () => {
    const nextMode: WorkspaceMode =
      mode === 'classroom' ? 'whiteboard' : 'classroom';
    setMode(nextMode);
    onModeChange?.(nextMode);
  };

  // Side Panel Toggle
  const handleToggleSidePanel = () => {
    setIsSidePanelCollapsed((prev) => !prev);
  };

  // Dedicated Screen Share Whiteboard Tab Management
  const openScreenShareTab = useCallback((sharer: string = 'Screen Share') => {
    // Check if a screen share tab already exists
    const allPages = pageManagerRef.current.getAllPages();
    let screenSharePage = allPages.find((p) => p.isScreenShareTab);
    if (!screenSharePage) {
      // Remember previous tab before opening screen share
      previousTabBeforeScreenShareRef.current = pageManagerRef.current.getActivePageId();
      // Add dedicated screen share tab
      const tabTitle = sharer === 'You' || sharer === 'Your' ? 'Your Screen Share' : `${sharer}'s Screen`;
      screenSharePage = pageManagerRef.current.addPage(tabTitle);
      pageManagerRef.current.setPageScreenShare(screenSharePage.id, true);
      screenSharePage.isScreenShareTab = true;
      setPages([...pageManagerRef.current.getAllPages()]);
    }
    // Switch to the screen share tab
    pageManagerRef.current.setActivePage(screenSharePage.id);
    const idx = pageManagerRef.current.getActivePageIndex();
    setCurrentPageIndex(idx + 1);
    setPages([...pageManagerRef.current.getAllPages()]);
    if (engineRef.current) {
      engineRef.current.setScreenShareMode(true);
      engineRef.current.clearCurrentPage(true);
      engineRef.current.clearBackgroundImage();
    }
  }, []);

  const closeScreenShareTab = useCallback(() => {
    const allPages = pageManagerRef.current.getAllPages();
    const screenSharePage = allPages.find((p) => p.isScreenShareTab);
    if (screenSharePage) {
      pageManagerRef.current.deletePage(screenSharePage.id);
      if (engineRef.current) {
        engineRef.current.setScreenShareMode(false);
      }
      // Revert to previous tab if it exists, otherwise active page
      const prevId = previousTabBeforeScreenShareRef.current;
      const targetPage = (prevId && pageManagerRef.current.getPageById(prevId)) || pageManagerRef.current.getActivePage();
      if (targetPage) {
        pageManagerRef.current.setActivePage(targetPage.id);
        const idx = pageManagerRef.current.getActivePageIndex();
        setCurrentPageIndex(idx + 1);
        if (engineRef.current && targetPage.canvasJson) {
          engineRef.current.loadJson(targetPage.canvasJson).catch(() => {});
        }
      }
      setPages([...pageManagerRef.current.getAllPages()]);
      previousTabBeforeScreenShareRef.current = null;
    }
  }, []);

  // Stop Screen Share (Clean teardown of local tracks, media session unpublishing, and canvas restoration)
  const handleStopScreenShare = useCallback(async () => {
    const stream = localScreenStreamRef.current || localScreenStream;
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.onended = null;
          track.stop();
        } catch {}
      });
      localScreenStreamRef.current = null;
      setLocalScreenStream(null);
    }
    setIsScreenSharing(false);
    setScreenSharerName(undefined);

    closeScreenShareTab();

    if (mediaSession && typeof mediaSession.stopScreenShare === 'function') {
      try {
        await mediaSession.stopScreenShare();
      } catch (err) {
        console.warn('Error stopping screen share on media session:', err);
      }
    }

    whiteboardAdapter?.broadcastCustomEvent?.('screen-share-state', {
      isSharing: false,
      sharerId: userId,
    });
  }, [localScreenStream, mediaSession, whiteboardAdapter, userId, closeScreenShareTab]);

  // Screen Share Control (Standard Native Browser getDisplayMedia capture)
  const handleToggleScreenShare = useCallback(async () => {
    // Enforce teacher screen share permission lock on student clients
    if (role === 'student' && !isScreenShareAllowedForStudents && !isScreenSharing && !localScreenStream) {
      return;
    }

    // If currently sharing, stop it cleanly
    if (isScreenSharing || localScreenStream) {
      await handleStopScreenShare();
      return;
    }

    // Trigger standard browser native capture picker (Entire Screen, Window, Tab, with audio)
    if (
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getDisplayMedia === 'function'
    ) {
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true,
        });

        if (!stream) return;

        const screenTrack = stream.getVideoTracks()[0];
        if (!screenTrack) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        // Auto-revert cleanly when user clicks the browser's floating "Stop sharing" bar
        screenTrack.onended = () => {
          handleStopScreenShare();
        };

        localScreenStreamRef.current = stream;
        setLocalScreenStream(stream);
        setIsScreenSharing(true);
        setScreenSharerName('You');

        // Automatically open dedicated screen share tab on local side
        openScreenShareTab('Your');

        // Publish track to LiveKit SFU or WebRTC P2P
        if (mediaSession && typeof mediaSession.publishScreenShare === 'function') {
          await mediaSession.publishScreenShare(screenTrack);
        }

        // Broadcast to all participants that screen share is active on the whiteboard
        whiteboardAdapter?.broadcastCustomEvent?.('screen-share-state', {
          isSharing: true,
          sharerId: userId,
          sharerName: localName,
        });
      } catch (err: any) {
        // Handle user cancelling or rejecting capture dialog gracefully
        if (err.name === 'NotAllowedError' || err.name === 'AbortError') {
          console.log('Screen capture dismissed or cancelled by user.');
        } else {
          console.warn('getDisplayMedia capture failed:', err);
        }
      }
    } else {
      console.warn('Screen sharing (getDisplayMedia) is not supported in this browser environment.');
    }
  }, [role, isScreenShareAllowedForStudents, isScreenSharing, localScreenStream, handleStopScreenShare, openScreenShareTab, mediaSession, whiteboardAdapter, userId, localName]);

  // Broadcast authoritative teacher tab list (SSOT) to students
  const broadcastTabsSync = useCallback(() => {
    if (role !== 'teacher' || !whiteboardAdapter?.broadcastCustomEvent) return;
    const allPages = pageManagerRef.current
      .getAllPages()
      .filter((p) => !p.isScreenShareTab)
      .map((p) => ({
        id: p.id,
        title: p.title,
        pageNumber: p.pageNumber,
        isLocked: Boolean(p.isLocked),
      }));
    const activePageId = pageManagerRef.current.getActivePageId();
    whiteboardAdapter
      .broadcastCustomEvent('tabs-sync', {
        pages: allPages,
        activePageId,
      })
      .catch(() => {});
  }, [role, whiteboardAdapter]);

  // Auto-sync teacher tabs when a new student joins
  const prevStudentCountRef = useRef<number>(studentPeers.length);
  useEffect(() => {
    if (role === 'teacher' && studentPeers.length > prevStudentCountRef.current) {
      broadcastTabsSync();
    }
    prevStudentCountRef.current = studentPeers.length;
  }, [role, studentPeers.length, broadcastTabsSync]);

  // Page Navigation Handlers
  const handlePageChange = (pageNum: number) => {
    // Teacher is the single source of truth for active page; students auto-follow teacher
    if (role === 'student') return;
    const target = pageManagerRef.current.getPageByIndex(pageNum - 1);
    if (target) {
      if (engineRef.current) {
        const curId = pageManagerRef.current.getActivePageId();
        pageManagerRef.current.updatePageCanvas(curId, engineRef.current.exportJson());
      }
      pageManagerRef.current.setActivePage(target.id);
      setCurrentPageIndex(pageNum);
      setPages([...pageManagerRef.current.getAllPages()]);
      if (engineRef.current) {
        if (target.canvasJson && target.canvasJson.objects && target.canvasJson.objects.length > 0) {
          engineRef.current.loadJson(target.canvasJson);
        } else {
          engineRef.current.clearCurrentPage(true);
        }
        const resolvedBg =
          target.backgroundImageUrl ||
          (target.pdfDocument?.pages ? target.pdfDocument.pages[(target.pdfDocument.currentPage || 1) - 1] : undefined) ||
          target.thumbnailUrl;
        if (resolvedBg) {
          engineRef.current.setBackgroundImage(resolvedBg).catch(() => {});
        } else {
          engineRef.current.clearBackgroundImage();
        }
      }
      setCanUndo(undoRedoStackRef.current.canUndo(userId) || (engineRef.current ? engineRef.current.getObjects().length > 0 : false));
      setCanRedo(undoRedoStackRef.current.canRedo(userId));
      whiteboardAdapter?.broadcastPageSwitch(target.id).catch(() => {});
      broadcastTabsSync();
      schedulePersist();
      propOnPageChange?.(pageNum, target.id);
    }
  };

  const handleAddPage = () => {
    // 1. Save current active page canvas before creating new page
    if (engineRef.current) {
      const curId = pageManagerRef.current.getActivePageId();
      pageManagerRef.current.updatePageCanvas(curId, engineRef.current.exportJson());
    }
    // 2. Add page in manager and switch active state
    const newPage = pageManagerRef.current.addPage();
    if (permissions.isLockedGlobally) {
      pageManagerRef.current.setPageLocked(newPage.id, true);
      const nextPerms: WhiteboardPermissions = {
        ...permissions,
        tabLocks: {
          ...(permissions.tabLocks || {}),
          [newPage.id]: true,
        },
      };
      setPermissions(nextPerms);
      whiteboardAdapter?.broadcastPermissions(nextPerms).catch(() => {});
    }
    setPages(pageManagerRef.current.getAllPages());
    const nextIdx = pageManagerRef.current.getPageCount();
    setCurrentPageIndex(nextIdx);
    // 3. Clear engine cleanly for the fresh page
    if (engineRef.current) {
      engineRef.current.clearCurrentPage(true);
      engineRef.current.clearBackgroundImage();
    }
    setCanUndo(false);
    setCanRedo(false);
    whiteboardAdapter
      ?.broadcastPageAdd(newPage.id, newPage.pageNumber, newPage.title)
      .catch(() => {});
    schedulePersist();
    propOnPagesChange?.(pageManagerRef.current.getAllPages());
    propOnPageChange?.(nextIdx, newPage.id);
  };

  const handleDeletePage = (pageId: string) => {
    const targetPage = pageManagerRef.current.getPageById(pageId);
    if (targetPage?.isScreenShareTab) {
      if (isScreenSharing || localScreenStreamRef.current) {
        void handleStopScreenShare();
      } else {
        setRemoteScreenStream(null);
        setScreenSharerName(undefined);
        closeScreenShareTab();
        whiteboardAdapter?.broadcastCustomEvent?.('screen-share-state', {
          isSharing: false,
          sharerId: userId,
        });
      }
      return;
    }

    pageManagerRef.current.deletePage(pageId);
    setPages(pageManagerRef.current.getAllPages());
    const newActive = pageManagerRef.current.getActivePage();
    const newIdx = pageManagerRef.current.getActivePageIndex();
    setCurrentPageIndex(newIdx + 1);
    if (engineRef.current && newActive) {
      if (newActive.canvasJson && newActive.canvasJson.objects && newActive.canvasJson.objects.length > 0) {
        engineRef.current.loadJson(newActive.canvasJson);
      } else {
        engineRef.current.clearCurrentPage(true);
      }
      if (newActive.thumbnailUrl) {
        engineRef.current.setBackgroundImage(newActive.thumbnailUrl).catch(() => {});
      } else {
        engineRef.current.clearBackgroundImage();
      }
    }
    setCanUndo(undoRedoStackRef.current.canUndo(userId) || (engineRef.current ? engineRef.current.getObjects().length > 0 : false));
    setCanRedo(undoRedoStackRef.current.canRedo(userId));
    whiteboardAdapter?.broadcastPageDelete(pageId).catch(() => {});
    schedulePersist();
    propOnPagesChange?.(pageManagerRef.current.getAllPages());
    if (newActive) {
      propOnPageChange?.(newIdx + 1, newActive.id);
    }
  };

  const handleClonePage = (pageId: string) => {
    pageManagerRef.current.duplicatePage(pageId);
    setPages(pageManagerRef.current.getAllPages());
    schedulePersist();
    propOnPagesChange?.(pageManagerRef.current.getAllPages());
  };

  const handleRenamePage = (pageId: string, newTitle: string) => {
    pageManagerRef.current.renamePage(pageId, newTitle);
    setPages([...pageManagerRef.current.getAllPages()]);
    schedulePersist();
    propOnPagesChange?.(pageManagerRef.current.getAllPages());
  };

  const handleSelectPage = (pageId: string) => {
    // Teacher is single source of truth; students stay locked to teacher's active tab
    if (role === 'student') return;
    if (engineRef.current) {
      const curId = pageManagerRef.current.getActivePageId();
      pageManagerRef.current.updatePageCanvas(curId, engineRef.current.exportJson());
    }
    pageManagerRef.current.setActivePage(pageId);
    const idx = pageManagerRef.current.getActivePageIndex();
    if (idx >= 0) {
      setCurrentPageIndex(idx + 1);
      const target = pageManagerRef.current.getActivePage();
      if (engineRef.current && target) {
        if (target.canvasJson && target.canvasJson.objects && target.canvasJson.objects.length > 0) {
          engineRef.current.loadJson(target.canvasJson);
        } else {
          engineRef.current.clearCurrentPage(true);
        }
        const resolvedBg =
          target.backgroundImageUrl ||
          (target.pdfDocument?.pages ? target.pdfDocument.pages[(target.pdfDocument.currentPage || 1) - 1] : undefined) ||
          target.thumbnailUrl;
        if (resolvedBg) {
          engineRef.current.setBackgroundImage(resolvedBg).catch(() => {});
        } else {
          engineRef.current.clearBackgroundImage();
        }
      }
      setCanUndo(undoRedoStackRef.current.canUndo(userId) || (engineRef.current ? engineRef.current.getObjects().length > 0 : false));
      setCanRedo(undoRedoStackRef.current.canRedo(userId));
      whiteboardAdapter?.broadcastPageSwitch(pageId).catch(() => {});
      schedulePersist();
      propOnPageChange?.(idx + 1, pageId);
    }
  };

  // Per-Tab Lock/Unlock Handler (Teacher Authoritative)
  const handleToggleTabLock = useCallback((pageId: string) => {
    if (role !== 'teacher') return;
    const targetPage = pageManagerRef.current.getPageById(pageId);
    if (!targetPage) return;

    const currentlyLocked = Boolean(
      permissions.isLockedGlobally ||
        targetPage.isLocked ||
        permissions.tabLocks?.[pageId]
    );
    const nextLockState = !currentlyLocked;

    let nextPerms: WhiteboardPermissions;
    if (permissions.isLockedGlobally && !nextLockState) {
      // Unlocking a single tab while Global Lock is active:
      // disable global lock while keeping all other tabs locked
      const allPages = pageManagerRef.current.getAllPages();
      const nextTabLocks: Record<string, boolean> = { ...(permissions.tabLocks || {}) };
      allPages.forEach((p) => {
        const shouldLock = p.id !== pageId;
        pageManagerRef.current.setPageLocked(p.id, shouldLock);
        nextTabLocks[p.id] = shouldLock;
      });
      nextPerms = {
        ...permissions,
        isLockedGlobally: false,
        tabLocks: nextTabLocks,
      };
    } else {
      pageManagerRef.current.setPageLocked(pageId, nextLockState);
      const nextTabLocks = {
        ...(permissions.tabLocks || {}),
        [pageId]: nextLockState,
      };
      nextPerms = {
        ...permissions,
        tabLocks: nextTabLocks,
      };
    }

    setPages(pageManagerRef.current.getAllPages());
    setPermissions(nextPerms);

    whiteboardAdapter?.broadcastCustomEvent?.('tab-lock-update', {
      pageId,
      isLocked: nextLockState,
    });
    whiteboardAdapter?.broadcastPermissions(nextPerms).catch(() => {});
    schedulePersist(nextPerms);
    propOnPermissionsChange?.(nextPerms);
  }, [role, permissions, schedulePersist, whiteboardAdapter, propOnPermissionsChange]);

  // Meeting Controls: Mute All Students
  const handleMuteAll = useCallback(() => {
    whiteboardAdapter?.broadcastCustomEvent?.('remote-media-control', {
      targetUserId: 'all-students',
      type: 'mute-mic',
    });
  }, [whiteboardAdapter]);

  // Meeting Controls: Toggle Student Screen Share Permission
  const handleToggleScreenShareAllowed = useCallback((allowed: boolean) => {
    setIsScreenShareAllowedForStudents(allowed);
    whiteboardAdapter?.broadcastCustomEvent?.('screen-share-permission-update', {
      allowed,
    });
  }, [whiteboardAdapter]);

  // Meeting Controls: Toggle Student Chat Permission
  const handleToggleChatEnabled = useCallback((enabled: boolean) => {
    setIsChatEnabledForStudents(enabled);
    whiteboardAdapter?.broadcastCustomEvent?.('chat-permission-update', {
      enabled,
    });
  }, [whiteboardAdapter]);

  // Permission Handlers (Authoritative Teacher)
  const handleToggleGlobalLock = (locked: boolean) => {
    pageManagerRef.current.setAllPagesLocked(locked);
    const updatedPages = pageManagerRef.current.getAllPages();
    setPages(updatedPages);

    const nextTabLocks: Record<string, boolean> = { ...(permissions.tabLocks || {}) };
    updatedPages.forEach((p) => {
      nextTabLocks[p.id] = locked;
    });

    const nextPerms: WhiteboardPermissions = {
      ...permissions,
      isLockedGlobally: locked,
      tabLocks: nextTabLocks,
    };
    setPermissions(nextPerms);
    whiteboardAdapter?.broadcastPermissions(nextPerms).catch(() => {});
    schedulePersist(nextPerms);
    propOnPermissionsChange?.(nextPerms);
  };

  const handleToggleStudentDrawing = (studentId: string, allowed: boolean) => {
    const nextPerms = {
      ...permissions,
      studentDrawingGranted: {
        ...permissions.studentDrawingGranted,
        [studentId]: allowed,
      },
    };
    setPermissions(nextPerms);
    whiteboardAdapter?.broadcastPermissions(nextPerms).catch(() => {});
    schedulePersist(nextPerms);
    propOnPermissionsChange?.(nextPerms);
  };

  const handleToggleLaserOnly = (laserOnly: boolean) => {
    const nextPerms = { ...permissions, laserPointerOnly: laserOnly };
    setPermissions(nextPerms);
    whiteboardAdapter?.broadcastPermissions(nextPerms).catch(() => {});
    schedulePersist(nextPerms);
    propOnPermissionsChange?.(nextPerms);
  };

  // Handle in-tab PDF sub-page flipping
  const handlePdfSubPageChange = (targetPage: number) => {
    const activePage = pageManagerRef.current.getActivePage();
    if (!activePage || !activePage.pdfDocument) return;

    const doc = activePage.pdfDocument;
    if (targetPage < 1 || targetPage > doc.totalPages) return;

    // Save current strokes into pageStrokes
    if (engineRef.current) {
      if (!doc.pageStrokes) doc.pageStrokes = {};
      doc.pageStrokes[doc.currentPage] = engineRef.current.exportJson();
    }

    doc.currentPage = targetPage;
    const newBg = doc.pages[targetPage - 1];
    activePage.backgroundImageUrl = newBg;
    pageManagerRef.current.updatePageBackground(activePage.id, undefined, targetPage, newBg);

    if (engineRef.current) {
      if (newBg) {
        engineRef.current.setBackgroundImage(newBg).catch(() => {});
      } else {
        engineRef.current.clearBackgroundImage();
      }

      const nextStrokes = doc.pageStrokes?.[targetPage];
      if (nextStrokes && nextStrokes.objects && nextStrokes.objects.length > 0) {
        engineRef.current.loadJson(nextStrokes);
      } else {
        engineRef.current.clearCurrentPage(true);
      }
    }

    // If newBg is missing, and we have raw PDF bytes, render on-demand
    const isMissing = !newBg;
    const pdfBuf =
      currentDocumentBufferRef.current ||
      (doc.title ? documentBuffersMap.current.get(doc.title) : undefined) ||
      documentBuffersMap.current.get(activePage.id);

    if (isMissing && pdfBuf) {
      import('../../lib/whiteboard/pdf-renderer').then(({ renderPdfPageToDataUrl }) => {
        renderPdfPageToDataUrl(pdfBuf, targetPage).then((result) => {
          if (result && result.dataUrl) {
            if (doc.pages) {
              doc.pages[targetPage - 1] = result.dataUrl;
            }
            if (doc.currentPage === targetPage && engineRef.current) {
              engineRef.current.setBackgroundImage(result.dataUrl).catch(() => {});
            }
          }
        }).catch((err) => {
          console.warn(`Failed on-demand render of PDF page ${targetPage}:`, err);
        });
      }).catch(() => {});
    }

    setPages([...pageManagerRef.current.getAllPages()]);
    whiteboardAdapter
      ?.broadcastModify(activePage.id, '__page_background__', {
        backgroundImageUrl: newBg,
        subPage: targetPage,
      })
      .catch(() => {});
    schedulePersist();
  };

  // Document Material Loader (PDF, DOCX, DOC, Images)
  const handleLoadWorksheet = async (fileOrUrl: File | string) => {
    setIsConvertingDocument(true);
    try {
      let backgroundUrl: string;
      let totalPdfPages = 1;
      let docTitle =
        typeof fileOrUrl === 'string'
          ? 'Worksheet'
          : fileOrUrl.name
          ? fileOrUrl.name.replace(/\.[^/.]+$/, '')
          : 'Lesson Document';
      const pdfPageDataUrls: string[] = [];

      if (typeof fileOrUrl === 'string') {
        const matched = uploadedDocuments.find((d) => d.url === fileOrUrl || d.id === fileOrUrl);
        if (matched) {
          docTitle = matched.title;
          backgroundUrl = matched.url;
          totalPdfPages = matched.pageCount || 1;
          if (matched.pages && matched.pages.length > 0) {
            pdfPageDataUrls.push(...matched.pages);
          } else {
            pdfPageDataUrls.push(matched.url);
          }
        } else {
          backgroundUrl = fileOrUrl;
          pdfPageDataUrls.push(fileOrUrl);
        }

        const preserved =
          documentBuffersMap.current.get(fileOrUrl) ||
          documentBuffersMap.current.get(docTitle);
        if (preserved) {
          currentDocumentBufferRef.current = preserved;
        }
      } else {
        try {
          const arrayBuf = await fileOrUrl.arrayBuffer();
          const copy = new Uint8Array(arrayBuf.byteLength);
          copy.set(new Uint8Array(arrayBuf));
          currentDocumentBufferRef.current = copy;
          documentBuffersMap.current.set(docTitle, copy);
          documentBuffersMap.current.set(fileOrUrl.name, copy);
        } catch {}

        const { convertDocumentToPageImages } = await import('../../lib/whiteboard/document-renderer');
        const doc = await convertDocumentToPageImages(fileOrUrl);
        totalPdfPages = doc.totalPages;
        backgroundUrl = doc.pages[0];
        pdfPageDataUrls.push(...doc.pages);
      }

      const activePage = pageManagerRef.current.getActivePage();
      const activeId = pageManagerRef.current.getActivePageId();

      if (totalPdfPages > 1) {
        pageManagerRef.current.setPagePdfDocument(activeId, {
          title: docTitle,
          pages: pdfPageDataUrls,
          currentPage: 1,
          totalPages: totalPdfPages,
          pageStrokes: {},
        });
      } else {
        pageManagerRef.current.setPagePdfDocument(activeId, undefined);
      }

      pageManagerRef.current.updatePageBackground(
        activeId,
        typeof fileOrUrl === 'string' ? fileOrUrl : undefined,
        1,
        backgroundUrl
      );
      pageManagerRef.current.renamePage(activeId, docTitle);

      // Track in uploaded documents library
      const newDocItem: WorksheetMaterial = {
        id: `uploaded-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        title: docTitle,
        url: backgroundUrl,
        pageCount: totalPdfPages,
        category: 'Uploaded',
        description: `${totalPdfPages} page${totalPdfPages > 1 ? 's' : ''}`,
        pages: pdfPageDataUrls,
      };
      if (currentDocumentBufferRef.current) {
        documentBuffersMap.current.set(newDocItem.id, currentDocumentBufferRef.current);
        documentBuffersMap.current.set(newDocItem.url, currentDocumentBufferRef.current);
        documentBuffersMap.current.set(activeId, currentDocumentBufferRef.current);
      }

      setUploadedDocuments((prev) => {
        const existing = prev.findIndex((d) => d.title === docTitle && d.pageCount === totalPdfPages);
        if (existing >= 0) {
          const next = [...prev];
          next[existing] = newDocItem;
          return next;
        }
        return [newDocItem, ...prev];
      });

      // Image Approach: Stay on the current page tab, setting the PDF page as the active background image.
      // Sub-pages are navigated via the in-canvas PdfSubPageNavigator without creating multiple browser tabs.
      setPages([...pageManagerRef.current.getAllPages()]);

      const isStandaloneImage =
        fileOrUrl instanceof File &&
        fileOrUrl.type.startsWith('image/') &&
        !fileOrUrl.name.toLowerCase().endsWith('.pdf');

      if (engineRef.current) {
        if (isStandaloneImage) {
          const addedImg = engineRef.current.addImageObject(backgroundUrl, {
            left: 200,
            top: 150,
            width: 500,
            height: 350,
          });
          if (addedImg) {
            engineRef.current.selectObject(addedImg);
            setActiveTool('select');
          }
        } else {
          await engineRef.current.setBackgroundImage(backgroundUrl);
        }
      }

      whiteboardAdapter
        ?.broadcastModify(activeId, '__page_background__', {
          backgroundPdfUrl: typeof fileOrUrl === 'string' ? fileOrUrl : undefined,
          backgroundImageUrl: backgroundUrl,
          pdfDocument:
            totalPdfPages > 1
              ? {
                  title: docTitle,
                  pages: pdfPageDataUrls,
                  currentPage: 1,
                  totalPages: totalPdfPages,
                  pageStrokes: {},
                }
              : undefined,
        })
        .catch(() => {});

      schedulePersist();
      propOnLoadWorksheet?.(fileOrUrl);
    } catch (err) {
      console.warn('Error loading worksheet:', err);
    } finally {
      setIsConvertingDocument(false);
    }
  };

  const handleLeaveClass = () => {
    persistenceManager?.flush().catch(() => {});
    onLeave?.();
  };

  // Chat Handler
  const handleSendMessage = (text: string) => {
    if (!text.trim()) return;
    if (role === 'student' && !isChatEnabledForStudents) return;
    const newMsg: ChatMessage = {
      id: `m-${Date.now()}`,
      senderId: userId,
      senderName: localName,
      text: text.trim(),
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev, newMsg]);
    whiteboardAdapter?.broadcastCustomEvent?.('chat-message', newMsg);
  };

  // Participants list for PeopleTab
  const participants: Participant[] = useMemo(
    () => [
      {
        id: userId,
        name: localName,
        role: role,
        isOnline: true,
        hasDrawingPermission:
          role === 'teacher' ||
          Boolean(permissions.studentDrawingGranted?.[userId]),
        isAudioMuted: isMicMuted,
        isVideoOff: isCameraOff,
      },
      {
        id: role === 'teacher' ? 'student-peer' : 'teacher-peer',
        name: remoteName,
        role: role === 'teacher' ? 'student' : 'teacher',
        isOnline: true,
        hasDrawingPermission:
          role === 'student' ||
          Boolean(
            permissions.studentDrawingGranted?.[
              role === 'teacher' ? 'student-peer' : 'teacher-peer'
            ]
          ),
        isAudioMuted: isRemoteAudioMuted,
        isVideoOff: isRemoteCameraOff,
      },
    ],
    [
      userId,
      localName,
      remoteName,
      role,
      permissions,
      isMicMuted,
      isCameraOff,
      isRemoteAudioMuted,
      isRemoteCameraOff,
    ]
  );

  // Strict conditional rendering: PDF navigator ONLY renders if the current active whiteboard has a multi-page document loaded
  const hasActiveMultiPageDocument = Boolean(
    activeWhiteboardPage?.pdfDocument &&
    activeWhiteboardPage.pdfDocument.totalPages > 1 &&
    Array.isArray(activeWhiteboardPage.pdfDocument.pages) &&
    activeWhiteboardPage.pdfDocument.pages.length > 1
  );

  return (
    <div
      data-testid="classroom-workspace"
      data-bg="bg-[#121110]"
      className={`relative w-full h-full flex flex-col bg-[#f8f9fb] text-zinc-900 overflow-hidden select-none ${className}`}
    >
      {/* Top Navigation & Mode Switcher Bar */}
      <header
        data-testid="workspace-header"
        className="relative z-30 h-14 px-4 flex items-center justify-between border-b border-zinc-200/90 bg-white/90 backdrop-blur-md text-zinc-900 select-none shrink-0 shadow-sm"
      >
        {/* Left: Home Button, Branding, Room Badge, & Teacher Name */}
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            data-testid="home-btn"
            onClick={() => (onLeave ? onLeave() : (window.location.href = '/'))}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-700 hover:text-zinc-950 bg-zinc-100 hover:bg-zinc-200/80 border border-zinc-200 transition-all active:scale-95 cursor-pointer shadow-sm"
            title="Return to Homepage"
          >
            <Home className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Home</span>
          </button>

          <div className="flex items-center gap-2 font-semibold text-sm tracking-tight text-zinc-900">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="font-medium hidden sm:inline">Injasraj</span>
            <span className="text-zinc-400 text-xs hidden sm:inline">/</span>
            <span
              data-testid="room-id-badge"
              className="text-xs px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-700 font-mono border border-zinc-200/80"
            >
              {roomId}
            </span>
          </div>

          {/* Editable Teacher Display Name (Teacher Only) */}
          {role === 'teacher' && (
            <div className="flex items-center">
              {isEditingTeacherName ? (
                <input
                  type="text"
                  data-testid="edit-teacher-name-input"
                  value={customTeacherName}
                  autoFocus
                  onChange={(e) => setCustomTeacherName(e.target.value)}
                  onBlur={() => {
                    setIsEditingTeacherName(false);
                    whiteboardAdapter?.broadcastCustomEvent?.('participant-presence', {
                      id: userId,
                      name: customTeacherName,
                      role,
                      action: 'update',
                    });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setIsEditingTeacherName(false);
                      whiteboardAdapter?.broadcastCustomEvent?.('participant-presence', {
                        id: userId,
                        name: customTeacherName,
                        role,
                        action: 'update',
                      });
                    }
                  }}
                  className="px-2 py-0.5 text-xs font-semibold rounded border border-amber-400 bg-white text-zinc-900 focus:outline-none focus:ring-1 focus:ring-amber-500 w-28"
                />
              ) : (
                <button
                  type="button"
                  data-testid="teacher-name-btn"
                  onClick={() => setIsEditingTeacherName(true)}
                  className="flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-all hover:bg-amber-50 text-zinc-800 hover:text-amber-900 cursor-pointer border border-transparent hover:border-amber-200"
                  title="Click to edit your display name"
                >
                  <span className="font-semibold">Teacher: {localName}</span>
                  <Edit2 className="w-3 h-3 text-zinc-400" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Center: Dual Mode Switcher Button & Participant Counter */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div
            data-testid="mode-switcher-container"
            className="flex items-center p-1 rounded-xl bg-zinc-100 border border-zinc-200 shadow-inner"
          >
            <button
              type="button"
              data-testid="mode-toggle-btn"
              aria-label={`Toggle to ${
                mode === 'classroom' ? 'Whiteboard' : 'Classroom'
              } Mode`}
              onClick={handleToggleMode}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-800 transition-all duration-200 cursor-pointer hover:bg-white active:scale-95 shadow-sm"
            >
              {mode === 'classroom' ? (
                <>
                  <LayoutGrid className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="hidden sm:inline">Classroom Mode</span>
                </>
              ) : (
                <>
                  <Presentation className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="hidden sm:inline">Whiteboard Mode</span>
                </>
              )}
            </button>
          </div>

          {/* Participant Counter Badge (Never 0) */}
          <div
            data-testid="participant-count-badge"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-zinc-100 border border-zinc-200 text-xs font-medium text-zinc-700 shadow-inner"
            title={`${remotePeers.length + 1} participant(s) in room`}
          >
            <Users className="w-3.5 h-3.5 text-zinc-500" />
            <span className="font-semibold text-zinc-900">{remotePeers.length + 1}</span>
            <span className="hidden md:inline text-zinc-500 text-[11px]">
              {remotePeers.length + 1 === 1 ? 'Participant' : 'Participants'}
            </span>
          </div>
        </div>

        {/* Right: Copy Invite Link, Session Lifecycle, Timer & Studio Side Panel Trigger */}
        <div className="flex items-center gap-2">
          {/* Copy Student Invite Link Button */}
          <button
            type="button"
            data-testid="copy-room-link-btn"
            aria-label="Copy student invite link"
            onClick={handleCopyRoomLink}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 bg-zinc-100 hover:bg-zinc-200/80 text-zinc-800 transition-all active:scale-95 cursor-pointer shadow-sm"
          >
            {isLinkCopied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-700 font-semibold">Link Copied!</span>
              </>
            ) : (
              <>
                <Share2 className="w-3.5 h-3.5 text-zinc-600" />
                <span className="hidden sm:inline">Copy Invite Link</span>
              </>
            )}
          </button>

          {role === 'teacher' ? (
            sessionStatus === 'waiting' ? (
              <button
                type="button"
                data-testid="start-class-btn"
                onClick={handleStartClass}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-zinc-950 transition-all active:scale-95 shadow-sm"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Start Class</span>
              </button>
            ) : sessionStatus === 'in_progress' ? (
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-medium px-2 py-1 rounded bg-zinc-100 text-amber-700 border border-zinc-200">
                  {formatDuration(lessonDurationSeconds)}
                </span>
                <button
                  type="button"
                  data-testid="end-class-btn"
                  onClick={handleEndClass}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 transition-all active:scale-95"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>End Class</span>
                </button>
              </div>
            ) : null
          ) : sessionStatus === 'in_progress' ? (
            <span className="text-xs font-mono font-medium px-2 py-1 rounded bg-zinc-100 text-amber-700 border border-zinc-200">
              {formatDuration(lessonDurationSeconds)}
            </span>
          ) : null}

          {role === 'teacher' && (
            <button
              type="button"
              data-testid="toggle-orientation-btn"
              onClick={() => {
                setStageAspect((prev) => {
                  const next = prev === 'portrait' ? '16:9' : 'portrait';
                  whiteboardAdapter?.broadcastCustomEvent?.('orientation-change', {
                    orientation: next,
                  });
                  return next;
                });
              }}
              title={
                stageAspect === '16:9'
                  ? 'Switch to Portrait (A4 / 9:16)'
                  : 'Switch to Landscape (16:9)'
              }
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-100 hover:bg-zinc-200 text-zinc-700 border border-zinc-200 transition-colors cursor-pointer"
            >
              <span>{stageAspect === '16:9' ? 'Landscape 16:9' : 'Portrait A4'}</span>
            </button>
          )}

          {role === 'teacher' && (
            <button
              type="button"
              data-testid="toggle-timer-btn"
              aria-label="Toggle Classroom Timer"
              onClick={() => setIsTimerOpen((prev) => !prev)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all duration-150 cursor-pointer active:scale-95 ${
                isTimerOpen
                  ? 'bg-amber-500/20 text-amber-700 border-amber-400/40'
                  : 'bg-zinc-100 text-zinc-700 border-zinc-200 hover:bg-zinc-200/60'
              }`}
            >
              <TimerIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Timer</span>
            </button>
          )}

          <button
            type="button"
            data-testid="toggle-video-sync-btn"
            aria-label="Toggle Synchronized Video Player"
            onClick={() => setIsVideoSyncOpen((prev) => !prev)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all duration-150 cursor-pointer active:scale-95 ${
              isVideoSyncOpen
                ? 'bg-amber-500/20 text-amber-700 border-amber-400/40'
                : 'bg-zinc-100 text-zinc-700 border-zinc-200 hover:bg-zinc-200/60'
            }`}
          >
            <VideoIcon className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Video</span>
          </button>

          {/* Relocated Working Chat Toggle Button with Unread Badge */}
          <button
            type="button"
            data-testid="toggle-chat-btn"
            aria-label="Toggle Chat"
            onClick={() => {
              if (isSidePanelCollapsed) {
                setIsSidePanelCollapsed(false);
                setStudioActiveTab('chat');
                setUnreadChatCount(0);
              } else if (studioActiveTab === 'chat') {
                setIsSidePanelCollapsed(true);
              } else {
                setStudioActiveTab('chat');
                setUnreadChatCount(0);
              }
            }}
            className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all duration-150 cursor-pointer active:scale-95 ${
              !isSidePanelCollapsed && studioActiveTab === 'chat'
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                : 'bg-zinc-100 text-zinc-700 border-zinc-200 hover:bg-zinc-200/60'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Chat</span>
            {unreadChatCount > 0 && (
              <span
                data-testid="unread-chat-badge"
                className="ml-0.5 px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-bold animate-pulse leading-tight"
              >
                {unreadChatCount}
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="toggle-studio-panel-btn"
            aria-label="Toggle Studio Side Panel"
            onClick={handleToggleSidePanel}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all duration-200 cursor-pointer ${
              !isSidePanelCollapsed
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                : 'bg-zinc-100 text-zinc-700 border-zinc-200 hover:bg-zinc-200/60'
            }`}
          >
            <Sidebar className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Studio Panel</span>
          </button>
        </div>
      </header>

      {/* Main Dual-Mode Layout Container */}
      <div
        data-testid={
          mode === 'classroom' ? 'classroom-layout' : 'whiteboard-layout'
        }
        className="relative flex-1 flex flex-col md:flex-row w-full h-full min-h-0 overflow-hidden"
      >
        {/* Video Tiles Dock:
            In Classroom Mode: Balanced vertical column on left.
            In Whiteboard Mode: Compact floating PiP tile stack in corner.
            Maintains continuous mounting of VideoCard elements without re-negotiation.
        */}
        <div
          data-testid="video-tiles-dock"
          className={`transition-all duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] ${
            mode === 'classroom'
              ? 'w-full md:w-[340px] lg:w-[400px] xl:w-[440px] h-auto md:h-full flex flex-col gap-3 p-3 bg-white/80 border-r border-zinc-200/80 shrink-0 z-20 overflow-y-auto'
              : 'fixed bottom-20 right-4 z-30 flex flex-row gap-2 max-w-sm pointer-events-auto bg-transparent border-0 p-0'
          }`}
        >
          {/* Video Layout:
              Top Primary Landscape Tile: Teacher / Main Presenter
              Bottom Participant Grid: 2-column grid of landscape tiles for students
          */}
          {role === 'teacher' ? (
            <>
              {/* Top Primary Tile: Teacher */}
              <div
                data-testid="local-video-wrapper"
                className={`transition-all duration-300 ease-out overflow-hidden rounded-xl bg-zinc-950 ${
                  mode === 'classroom'
                    ? 'w-full aspect-video shadow-lg border border-white/[0.08]'
                    : 'w-36 md:w-44 aspect-video shadow-2xl border border-white/20 backdrop-blur-md'
                }`}
              >
                <VideoCard
                  participantName={localName}
                  roleBadge="Teacher"
                  stream={localStream}
                  isLocal={true}
                  isCameraOff={isCameraOff}
                  isAudioMuted={isMicMuted}
                  starsCount={studentStars[userId] || 0}
                  onToggleMic={handleToggleMic}
                  onToggleCamera={handleToggleCamera}
                />
              </div>

              {/* Bottom Participant Grid: 2-column grid for students */}
              <div className={`w-full ${mode === 'classroom' ? 'grid grid-cols-2 gap-2' : 'flex flex-row gap-2'}`}>
                {studentPeers.map((peer, idx) => (
                  <div
                    key={peer.id}
                    data-testid={idx === 0 ? "remote-video-wrapper" : `remote-student-tile-${peer.id}`}
                    className={`transition-all duration-300 ease-out overflow-hidden rounded-xl bg-zinc-950 ${
                      mode === 'classroom'
                        ? 'w-full aspect-video shadow-sm border border-white/[0.08]'
                        : 'w-36 md:w-44 aspect-video shadow-2xl border border-white/20 backdrop-blur-md'
                    }`}
                  >
                    <VideoCard
                      participantName={peer.name}
                      roleBadge="Student"
                      stream={
                        (peer as any).stream ||
                        (mediaSession as any)?.getRemoteStream?.(peer.id) ||
                        (idx === 0 && !(mediaSession as any)?.getRemoteStream ? remoteStream : null) ||
                        null
                      }
                      isLocal={false}
                      isCameraOff={peer.isCameraOn !== undefined ? !peer.isCameraOn : false}
                      isAudioMuted={peer.isMicOn !== undefined ? !peer.isMicOn : false}
                      starsCount={studentStars[peer.id] || 0}
                      canAwardStar={true}
                      onAwardStar={() => handleAwardStar(peer.id, peer.name)}
                      canControlRemoteMedia={true}
                      onRemoteToggleMic={() => handleRemoteToggleMic(peer.id)}
                      onRemoteToggleCamera={() => handleRemoteToggleCamera(peer.id)}
                    />
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              {/* Top Primary Tile: Teacher (or Gated placeholder if in waiting room) */}
              {sessionStatus === 'waiting' ? (
                <div
                  data-testid="remote-video-waiting-placeholder"
                  className={`transition-all duration-300 ease-out overflow-hidden rounded-xl bg-stone-900 border border-stone-800 flex flex-col items-center justify-center p-4 text-center ${
                    mode === 'classroom'
                      ? 'w-full aspect-video shadow-lg'
                      : 'w-36 md:w-44 aspect-video shadow-2xl'
                  }`}
                >
                  <div className="w-10 h-10 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 mb-2">
                    <Clock className="w-5 h-5 animate-pulse" />
                  </div>
                  <p className="text-xs font-semibold text-stone-200">Teacher Video Feed Gated</p>
                  <p className="text-[10px] text-stone-400 mt-0.5">Media connects when class starts</p>
                </div>
              ) : (
                <div
                  data-testid="remote-video-wrapper"
                  className={`transition-all duration-300 ease-out overflow-hidden rounded-xl bg-zinc-950 ${
                    mode === 'classroom'
                      ? 'w-full aspect-video shadow-lg border border-white/[0.08]'
                      : 'w-36 md:w-44 aspect-video shadow-2xl border border-white/20 backdrop-blur-md'
                  }`}
                >
                  <VideoCard
                    participantName={teacherPeer?.name || 'Teacher'}
                    roleBadge="Teacher"
                    stream={
                      (teacherPeer as any)?.stream ||
                      (teacherPeer?.id ? (mediaSession as any)?.getRemoteStream?.(teacherPeer.id) : null) ||
                      (!(mediaSession as any)?.getRemoteStream ? remoteStream : null) ||
                      null
                    }
                    isLocal={false}
                    isCameraOff={teacherPeer?.isCameraOn !== undefined ? !teacherPeer.isCameraOn : isRemoteCameraOff}
                    isAudioMuted={teacherPeer?.isMicOn !== undefined ? !teacherPeer.isMicOn : isRemoteAudioMuted}
                  />
                </div>
              )}

              {/* Bottom Participant Grid: 2-column grid containing local student self-preview + student peers */}
              <div className={`w-full ${mode === 'classroom' ? 'grid grid-cols-2 gap-2' : 'flex flex-row gap-2'}`}>
                <div
                  data-testid="local-video-wrapper"
                  className={`transition-all duration-300 ease-out overflow-hidden rounded-xl bg-zinc-950 ${
                    mode === 'classroom'
                      ? 'w-full aspect-video shadow-sm border border-white/[0.08]'
                      : 'w-36 md:w-44 aspect-video shadow-2xl border border-white/20 backdrop-blur-md'
                  }`}
                >
                  <VideoCard
                    participantName={localName}
                    roleBadge={localRoleBadge}
                    stream={localStream}
                    isLocal={true}
                    isCameraOff={isCameraOff}
                    isAudioMuted={isMicMuted}
                    starsCount={studentStars[userId] || 0}
                    onToggleMic={handleToggleMic}
                    onToggleCamera={handleToggleCamera}
                  />
                </div>
                {studentPeers.filter(p => p.id !== teacherPeer?.id).map((peer) => (
                  <div
                    key={peer.id}
                    data-testid={`remote-student-tile-${peer.id}`}
                    className={`transition-all duration-300 ease-out overflow-hidden rounded-xl bg-zinc-950 ${
                      mode === 'classroom'
                        ? 'w-full aspect-video shadow-sm border border-white/[0.08]'
                        : 'w-36 md:w-44 aspect-video shadow-2xl border border-white/20 backdrop-blur-md'
                    }`}
                  >
                    <VideoCard
                      participantName={peer.name}
                      roleBadge="Student"
                      stream={(peer as any).stream || (mediaSession as any)?.getRemoteStream?.(peer.id) || null}
                      isLocal={false}
                      isCameraOff={peer.isCameraOn !== undefined ? !peer.isCameraOn : true}
                      isAudioMuted={peer.isMicOn !== undefined ? !peer.isMicOn : false}
                      starsCount={studentStars[peer.id] || 0}
                    />
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Whiteboard Interactive Canvas Stage */}
        <main
          data-testid="workspace-canvas-container"
          className="relative flex-1 w-full h-full min-w-0 min-h-0 overflow-hidden flex flex-col"
        >
          {/* Non-blocking Document Processing Progress HUD */}
          {isConvertingDocument && (
            <div
              data-testid="document-loading-indicator"
              className="absolute top-16 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2.5 px-4 py-2 rounded-full bg-zinc-900/90 text-white text-xs font-medium shadow-xl backdrop-blur-md border border-zinc-700/60 animate-in fade-in select-none"
            >
              <div className="w-3.5 h-3.5 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
              <span>Loading Document...</span>
            </div>
          )}
          {role === 'student' && sessionStatus === 'waiting' && (
            <div
              data-testid="student-waiting-room"
              className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-zinc-950 text-zinc-100"
            >
              <div className="w-12 h-12 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 animate-pulse mb-3">
                <Clock className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-semibold text-stone-100">
                Waiting for tutor to start the class...
              </h3>
              <p className="text-sm text-stone-400 mt-1">
                Please sit tight. Your lesson will begin shortly.
              </p>
              <div className="mt-4 px-3.5 py-1.5 rounded-full bg-stone-900/80 border border-stone-800 text-stone-400 text-xs flex items-center gap-2 select-none shadow-sm">
                <Lock className="w-3.5 h-3.5 text-amber-400/90" />
                <span>Whiteboard and interactive tools are locked until class begins</span>
              </div>
            </div>
          )}
          <BrowserTabBar
            pages={pages}
            activePageId={currentActivePageId}
            onSelectTab={handleSelectPage}
            onAddTab={handleAddPage}
            onCloseTab={handleDeletePage}
            onRenameTab={handleRenamePage}
            onToggleLockTab={handleToggleTabLock}
            isTeacher={role === 'teacher'}
            isGloballyLocked={Boolean(permissions.isLockedGlobally)}
            tabLocks={permissions.tabLocks}
          />
          <WhiteboardStage
            role={role}
            stageAspect={stageAspect}
            readOnly={isStudentReadOnly}
            activePageId={currentActivePageId}
            userId={userId}
            userName={localName}
            activeTool={activeTool}
            onSelectTool={setActiveTool}
            currentPage={currentPageIndex}
            totalPages={pages.length}
            onPageChange={handlePageChange}
            onAddPage={handleAddPage}
            permissions={permissions}
            laserEngine={laserEngineRef.current}
            onLaserMove={handleLaserMove}
            onEngineReady={handleEngineReady}
            canUndo={canUndo || Boolean(engineRef.current && engineRef.current.getObjects().length > 0)}
            canRedo={canRedo}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onClearPage={handleClearPage}
            onTriggerReward={role === 'teacher' ? handleTriggerReward : undefined}
            isFollowTeacherEnabled={isFollowTeacherEnabled}
            onToggleFollowTeacher={setIsFollowTeacherEnabled}
            onViewportChange={handleViewportChange}
            remoteViewport={remoteViewport}
            documentTitle={activeWhiteboardPage?.pdfDocument?.title}
            documentCurrentPage={activeWhiteboardPage?.pdfDocument?.currentPage || 1}
            documentTotalPages={activeWhiteboardPage?.pdfDocument?.totalPages}
            onDocumentPageChange={handlePdfSubPageChange}
            screenStream={localScreenStream || remoteScreenStream}
            isScreenSharingActive={Boolean(localScreenStream || remoteScreenStream)}
            screenSharerName={screenSharerName}
            onStopScreenShare={localScreenStream ? handleStopScreenShare : undefined}
            className="w-full flex-1 min-h-0"
          />
        </main>

        {/* Collapsible Studio Side Panel (Tabs: People, Chat, Materials, Tools) */}
        <StudioSidePanel
          isCollapsed={isSidePanelCollapsed}
          onToggleCollapse={handleToggleSidePanel}
          activeTab={studioActiveTab}
          onTabChange={(tab) => {
            setStudioActiveTab(tab);
            if (tab === 'chat') {
              setUnreadChatCount(0);
            }
          }}
          participants={propParticipants || participants}
          currentUserRole={role}
          permissions={permissions}
          onToggleGlobalLock={handleToggleGlobalLock}
          onToggleStudentDrawing={handleToggleStudentDrawing}
          onToggleLaserOnly={handleToggleLaserOnly}
          onMuteAll={handleMuteAll}
          onRemoteToggleMic={(studentId) => {
            whiteboardAdapter?.broadcastCustomEvent?.('remote-media-control', {
              targetUserId: studentId,
              type: 'toggle-mic',
            });
          }}
          onRemoteToggleCamera={(studentId) => {
            whiteboardAdapter?.broadcastCustomEvent?.('remote-media-control', {
              targetUserId: studentId,
              type: 'toggle-camera',
            });
          }}
          isScreenShareAllowedForStudents={isScreenShareAllowedForStudents}
          onToggleScreenShareAllowed={handleToggleScreenShareAllowed}
          isChatEnabledForStudents={isChatEnabledForStudents}
          onToggleChatEnabled={handleToggleChatEnabled}
          onEndClass={handleEndClass}
          messages={messages}
          onSendMessage={handleSendMessage}
          currentUserId={userId}
          currentUserName={localName}
          pages={pages}
          currentPageId={pageManagerRef.current.getActivePageId()}
          onSelectPage={handleSelectPage}
          onClonePage={handleClonePage}
          onDeletePage={handleDeletePage}
          onAddPage={handleAddPage}
          onLoadWorksheet={handleLoadWorksheet}
          worksheets={uploadedDocuments}
          pastClasses={pastClasses}
          onRestoreWhiteboard={handleRestoreWhiteboard}
          currentGrid={currentGrid}
          onChangeGrid={handleChangeGrid}
          onExportImage={handleExportImage}
          onExportPdf={handleExportPdf}
        />
      </div>

      {/* Floating Bottom Right Control Bar */}
      <footer
        data-testid="workspace-control-bar"
        className="pointer-events-none"
      >
        <ControlBar
          orientation="horizontal"
          isMicMuted={isMicMuted}
          isCameraOff={isCameraOff}
          isScreenSharing={isScreenSharing}
          isScreenShareDisabled={role === 'student' && !isScreenShareAllowedForStudents}
          onToggleMic={handleToggleMic}
          onToggleCamera={handleToggleCamera}
          onToggleScreenShare={handleToggleScreenShare}
          onLeaveClass={handleLeaveClass}
          audioDevices={audioDevices}
          videoDevices={videoDevices}
          selectedAudioDeviceId={selectedAudioDeviceId}
          selectedVideoDeviceId={selectedVideoDeviceId}
          onSelectAudioDevice={setSelectedAudioDeviceId}
          onSelectVideoDevice={setSelectedVideoDeviceId}
        />
      </footer>

      {/* Pinned Student Countdown Bar (when teacher starts timer) */}
      {role === 'student' &&
        remoteTimerState &&
        (remoteTimerState.isRunning || remoteTimerState.isAlarm) && (
          <div
            data-testid="student-pinned-timer"
            role="timer"
            aria-live="polite"
            className={`fixed top-14 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 px-4 py-1.5 rounded-full border shadow-lg text-xs font-mono font-semibold backdrop-blur-md ${
              remoteTimerState.isAlarm
                ? 'bg-rose-600 text-white border-rose-400 animate-pulse'
                : 'bg-zinc-950/95 text-amber-300 border-zinc-800'
            }`}
          >
            <TimerIcon className="w-3.5 h-3.5" />
            <span>
              {`${String(Math.floor(remoteTimerState.remainingSeconds / 60)).padStart(2, '0')}:${String(
                remoteTimerState.remainingSeconds % 60
              ).padStart(2, '0')}`}
            </span>
            {remoteTimerState.isAlarm && <span>Time&apos;s Up!</span>}
          </div>
        )}

      {/* Floating Classroom Timer HUD (Teacher only) */}
      {role === 'teacher' && (
        <ClassroomTimerWidget
          isOpen={isTimerOpen}
          onClose={() => setIsTimerOpen(false)}
          isTeacher={true}
          onBroadcastTimerState={(state) => {
            whiteboardAdapter?.broadcastCustomEvent?.('timer-state', state);
          }}
          remoteTimerState={remoteTimerState}
        />
      )}

      {/* Synchronized Lesson Media Player */}
      <ClassroomVideoSync
        isOpen={isVideoSyncOpen}
        onClose={() => setIsVideoSyncOpen(false)}
        isTeacher={role === 'teacher'}
        onBroadcastVideoState={(state) => {
          whiteboardAdapter?.broadcastCustomEvent?.('video-sync-state', state);
        }}
        remoteVideoState={remoteVideoState}
      />

      {/* Student Celebratory Reward & Confetti Overlay */}
      <RewardCelebrationOverlay
        activeReward={activeReward}
        onDismiss={() => setActiveReward(null)}
      />

      {/* Post-Class Summary Modal */}
      <EndClassSummaryModal
        isOpen={isEndClassModalOpen}
        durationSeconds={lessonDurationSeconds}
        pagesCount={pages.length}
        starsAwarded={starsAwarded}
        onDownloadPdf={handleExportPdf}
        onClose={() => setIsEndClassModalOpen(false)}
      />
    </div>
  );
};
