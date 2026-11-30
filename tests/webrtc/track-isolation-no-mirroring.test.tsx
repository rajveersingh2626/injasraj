import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LiveKitMediaSession } from '../../src/lib/webrtc/livekit-session';
import { ClassroomWorkspace } from '../../src/components/classroom/ClassroomWorkspace';

describe('Task 15: Strict WebRTC Track Isolation by Participant Identity', () => {
  it('never returns another participant stream when getRemoteStream(participantId) is called for a peer without a track', () => {
    const session = new LiveKitMediaSession('wss://example.livekit.cloud');
    const teacherTrack = { kind: 'video', enabled: true } as unknown as MediaStreamTrack;
    const teacherStream = {
      id: 'teacher-stream',
      getTracks: () => [teacherTrack],
      getVideoTracks: () => [teacherTrack],
      getAudioTracks: () => [],
    } as unknown as MediaStream;

    session.emitRemoteTrack(teacherTrack, teacherStream, 'teacher-1');

    expect(session.getRemoteStream('teacher-1')).toBe(teacherStream);
    expect(session.getRemoteStream('student-2')).toBeNull();
  });

  it('prevents teacher stream from mirroring onto student peer tiles in ClassroomWorkspace', () => {
    const teacherTrack = { kind: 'video', enabled: true, readyState: 'live', addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as MediaStreamTrack;
    const teacherStream = {
      id: 'teacher-stream',
      getTracks: () => [teacherTrack],
      getVideoTracks: () => [teacherTrack],
      getAudioTracks: () => [],
    } as unknown as MediaStream;

    const mockSession = new LiveKitMediaSession('wss://example.livekit.cloud');
    mockSession.emitRemoteTrack(teacherTrack, teacherStream, 'teacher-1');

    render(
      <ClassroomWorkspace
        roomId="room-isolation"
        role="student"
        userId="student-1"
        userName="Harpreet"
        initialSessionStatus="active"
        mediaSession={mockSession}
        participants={[
          { id: 'student-1', name: 'Harpreet', role: 'student', isSelf: true, isCameraOn: false },
          { id: 'teacher-1', name: 'Teacher', role: 'teacher', isCameraOn: true, stream: teacherStream },
          { id: 'student-2', name: 'Simran', role: 'student', isCameraOn: false, stream: null },
        ]}
      />
    );

    const simranTile = screen.getByTestId('remote-student-tile-student-2');
    const simranVideo = simranTile.querySelector('video') as HTMLVideoElement;
    expect(simranVideo.srcObject).toBeNull();
  });
});
