import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import { LiveKitMediaSession } from '../../src/lib/webrtc/livekit-session';
import { VideoCard } from '../../src/components/classroom/VideoCard';
import { ClassroomView } from '../../src/components/classroom/ClassroomView';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

describe('Task 1: Student Departure Cleanup', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('destroys participant streams and audio elements on LiveKit ParticipantDisconnected', () => {
    const session = new LiveKitMediaSession('wss://example.livekit.cloud');
    const eventHandlers: Record<string, Function> = {};

    const remoteParticipantsMap = new Map<string, any>();
    remoteParticipantsMap.set('student-1', {
      identity: 'student-1',
      sid: 'sid-1',
      name: 'Alice',
      metadata: JSON.stringify({ role: 'student' }),
    });

    (session as any).room = {
      remoteParticipants: remoteParticipantsMap,
      on: (evt: string, cb: Function) => {
        eventHandlers[evt] = cb;
      },
    };

    // Simulate attached audio element & cached remote stream
    const audioEl = document.createElement('audio');
    audioEl.setAttribute('data-livekit-audio', 'student-1');
    document.body.appendChild(audioEl);

    const mockTrack = { kind: 'video', stop: vi.fn(), enabled: true } as unknown as MediaStreamTrack;
    const mockStream = {
      getTracks: () => [mockTrack],
      getVideoTracks: () => [mockTrack],
      getAudioTracks: () => [],
    } as unknown as MediaStream;

    session.emitRemoteTrack(mockTrack, mockStream, 'student-1');
    expect(session.getRemoteStream('student-1')).toBe(mockStream);

    const participantsUpdates: any[][] = [];
    session.onParticipantsChange((list) => participantsUpdates.push(list));

    // Simulate LiveKit RoomEvent.ParticipantDisconnected
    remoteParticipantsMap.delete('student-1');
    // Trigger the disconnect handler if registered, or call internal cleanup
    if (typeof (session as any).handleParticipantDisconnected === 'function') {
      (session as any).handleParticipantDisconnected({ identity: 'student-1', sid: 'sid-1' });
    }

    expect(session.getRemoteStream('student-1')).toBeNull();
    expect(document.querySelector('[data-livekit-audio="student-1"]')).toBeNull();
    expect(participantsUpdates[participantsUpdates.length - 1]).toEqual([]);
  });

  it('clears video srcObject on VideoCard unmount', () => {
    const mockTrack = { kind: 'video', enabled: true, addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as MediaStreamTrack;
    const mockStream = {
      getTracks: () => [mockTrack],
      getVideoTracks: () => [mockTrack],
      getAudioTracks: () => [],
    } as unknown as MediaStream;

    const { unmount } = render(
      <VideoCard
        participantName="Alice"
        stream={mockStream}
        isCameraOff={false}
      />
    );

    const videoEl = screen.getByTestId('video-element') as HTMLVideoElement;
    expect(videoEl.srcObject).toBe(mockStream);

    unmount();
    expect(videoEl.srcObject).toBeNull();
  });

  it('unmounts student VideoCard in ClassroomView when last student disconnects via onParticipantsChange([])', async () => {
    let participantsCb: ((list: any[]) => void) | null = null;
    const mockMediaSession: any = {
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn(),
      onRemoteTrack: vi.fn(),
      onParticipantsChange: vi.fn((cb: (list: any[]) => void) => {
        participantsCb = cb;
      }),
      onLocalStream: vi.fn(),
      getLocalStream: vi.fn().mockReturnValue(null),
      onQualityMetrics: vi.fn(),
      toggleMic: vi.fn().mockReturnValue(true),
      toggleCamera: vi.fn().mockReturnValue(true),
    };

    const mockAdapter: any = {
      connect: vi.fn().mockResolvedValue(undefined),
      subscribe: vi.fn(),
      disconnect: vi.fn(),
      onCustomEvent: vi.fn(() => () => {}),
      broadcastCustomEvent: vi.fn().mockResolvedValue(undefined),
      onDelta: vi.fn(() => () => {}),
      broadcastDelta: vi.fn().mockResolvedValue(undefined),
      onPresenceChange: vi.fn(() => () => {}),
    };

    render(
      <ClassroomView
        roomId="room-cleanup-test"
        role="teacher"
        userId="teacher-1"
        userName="Teacher"
        mediaSession={mockMediaSession}
        whiteboardAdapter={mockAdapter}
      />
    );

    await waitFor(() => {
      expect(mockMediaSession.onParticipantsChange).toHaveBeenCalled();
    });

    // Student joins
    await act(async () => {
      participantsCb?.([
        { id: 'student-1', name: 'Alice', role: 'student', isMicOn: true, isCameraOn: true },
      ]);
    });

    expect(screen.getAllByText(/Alice/).length).toBeGreaterThan(0);

    // Student leaves -> LiveKit emits empty array []
    await act(async () => {
      participantsCb?.([]);
    });

    expect(screen.queryByText(/Alice/)).toBeNull();
  });
});
