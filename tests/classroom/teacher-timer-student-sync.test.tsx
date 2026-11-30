import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { ClassroomWorkspace } from '../../src/components/classroom/ClassroomWorkspace';

describe('Task 13: Teacher-Controlled Classroom Timer & Student Pinned Sync', () => {
  it('hides timer toggle button from students and shows pinned countdown bar when teacher starts timer', async () => {
    let customCb: ((eventName: string, payload: any) => void) | null = null;
    const mockAdapter: any = {
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn(),
      onCustomEvent: vi.fn((cb: any) => {
        if (typeof cb === 'function') customCb = cb;
        return () => {};
      }),
      broadcastCustomEvent: vi.fn().mockResolvedValue(undefined),
      onDelta: vi.fn(() => () => {}),
      broadcastDelta: vi.fn().mockResolvedValue(undefined),
      onPresenceChange: vi.fn(() => () => {}),
    };

    render(
      <ClassroomWorkspace
        roomId="room-timer-1"
        role="student"
        userId="student-1"
        userName="Harpreet"
        initialSessionStatus="active"
        whiteboardAdapter={mockAdapter}
      />
    );

    // Student must NOT see timer toggle button
    expect(screen.queryByTestId('toggle-timer-btn')).toBeNull();
    expect(screen.queryByTestId('student-pinned-timer')).toBeNull();

    // Teacher starts a 2m05s (125s) countdown timer
    await act(async () => {
      customCb?.('timer-state', {
        mode: 'countdown',
        remainingSeconds: 125,
        initialSeconds: 180,
        isRunning: true,
        isAlarm: false,
      });
    });

    const pinned = screen.getByTestId('student-pinned-timer');
    expect(pinned).toBeTruthy();
    expect(pinned.textContent).toContain('02:05');
  });

  it('shows timer toggle button for teacher', () => {
    render(
      <ClassroomWorkspace
        roomId="room-timer-2"
        role="teacher"
        userId="teacher-1"
        userName="Teacher"
        initialSessionStatus="active"
      />
    );

    expect(screen.getByTestId('toggle-timer-btn')).toBeTruthy();
  });
});
