import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ControlBar } from '../../src/components/classroom/ControlBar';
import { ClassroomWorkspace } from '../../src/components/classroom/ClassroomWorkspace';

describe('Task 8: Student Screen Share Permission Lock', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('disables screen share button in ControlBar when isScreenShareDisabled is true', () => {
    const onToggle = vi.fn();
    render(
      <ControlBar
        isScreenShareDisabled={true}
        onToggleScreenShare={onToggle}
      />
    );

    const btn = screen.getByTestId('toggle-screenshare-btn') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    fireEvent.click(btn);
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('disables student screen share in ClassroomWorkspace by default and unlocks when teacher allows', async () => {
    let singleCb: ((eventName: string, payload: any) => void) | null = null;
    const getDisplayMediaMock = vi.fn();
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getDisplayMedia: getDisplayMediaMock },
      configurable: true,
    });

    const mockAdapter: any = {
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn(),
      onCustomEvent: vi.fn((cb: any) => {
        if (typeof cb === 'function') singleCb = cb;
        return () => {};
      }),
      broadcastCustomEvent: vi.fn().mockResolvedValue(undefined),
      onDelta: vi.fn(() => () => {}),
      broadcastDelta: vi.fn().mockResolvedValue(undefined),
      onPresenceChange: vi.fn(() => () => {}),
    };

    render(
      <ClassroomWorkspace
        roomId="room-ss-lock"
        role="student"
        userId="student-1"
        userName="Harpreet"
        initialSessionStatus="active"
        whiteboardAdapter={mockAdapter}
      />
    );

    const btn = screen.getByTestId('toggle-screenshare-btn') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    fireEvent.click(btn);
    expect(getDisplayMediaMock).not.toHaveBeenCalled();

    // Teacher enables student screen share
    await act(async () => {
      singleCb?.('screen-share-permission-update', { allowed: true });
    });

    expect(btn.disabled).toBe(false);
  });
});
