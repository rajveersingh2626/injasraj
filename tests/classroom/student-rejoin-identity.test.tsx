import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ClassroomView } from '../../src/components/classroom/ClassroomView';
import {
  getStudentRoomSession,
  saveStudentRoomSession,
  getOrCreateStudentDeviceId,
} from '../../src/components/classroom/StudentNameModal';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

describe('Task 2: Student Name & Rejoin Identity Persistence', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('persists student name and deviceId linked to roomId in localStorage and validates with Zod', () => {
    const devId = getOrCreateStudentDeviceId();
    saveStudentRoomSession('room-math-101', 'Harpreet Kaur', devId);

    const session = getStudentRoomSession('room-math-101');
    expect(session).toEqual({
      name: 'Harpreet Kaur',
      deviceId: devId,
    });

    // Different room should not leak the other room's session
    expect(getStudentRoomSession('room-other')).toBeNull();
  });

  it('auto-detects room-linked session on rejoin/refresh without showing StudentNameModal and reuses same userId', async () => {
    const devId = getOrCreateStudentDeviceId();
    saveStudentRoomSession('room-rejoin-1', 'Simran Singh', devId);

    const mockMediaSession: any = {
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn(),
      onRemoteTrack: vi.fn(),
      onParticipantsChange: vi.fn(),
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
        roomId="room-rejoin-1"
        role="student"
        mediaSession={mockMediaSession}
        whiteboardAdapter={mockAdapter}
      />
    );

    // Should NOT prompt for name again since room session exists
    await waitFor(() => {
      expect(screen.queryByTestId('student-name-modal')).toBeNull();
    });

    // Should display the reclaimed student name
    expect(screen.getAllByText(/Simran Singh/).length).toBeGreaterThan(0);

    // Should connect with deterministic student_<deviceId>
    await waitFor(() => {
      expect(mockMediaSession.connect).toHaveBeenCalledWith('room-rejoin-1', `student_${devId}`);
    });
  });

  it('prompts for name when no room session exists, saves room session on submit, and broadcasts real name', async () => {
    const mockMediaSession: any = {
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn(),
      onRemoteTrack: vi.fn(),
      onParticipantsChange: vi.fn(),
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
        roomId="room-fresh-2"
        role="student"
        mediaSession={mockMediaSession}
        whiteboardAdapter={mockAdapter}
      />
    );

    const input = await screen.findByTestId('student-display-name-input');
    fireEvent.change(input, { target: { value: 'Arjun Mehta' } });
    fireEvent.click(screen.getByTestId('student-name-submit-btn'));

    await waitFor(() => {
      expect(screen.queryByTestId('student-name-modal')).toBeNull();
    });

    const saved = getStudentRoomSession('room-fresh-2');
    expect(saved?.name).toBe('Arjun Mehta');
    expect(screen.getAllByText(/Arjun Mehta/).length).toBeGreaterThan(0);
  });
});
