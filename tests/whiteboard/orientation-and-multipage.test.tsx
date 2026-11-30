import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ClassroomWorkspace } from '../../src/components/classroom/ClassroomWorkspace';

describe('Task 11: Landscape & Portrait Whiteboards + Multi-Page Support', () => {
  it('allows teacher to toggle between Portrait and Landscape (16:9) whiteboards and broadcasts orientation-change', () => {
    const broadcastCustomEvent = vi.fn().mockResolvedValue(undefined);
    const mockAdapter: any = {
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn(),
      onCustomEvent: vi.fn(() => () => {}),
      broadcastCustomEvent,
      onDelta: vi.fn(() => () => {}),
      broadcastDelta: vi.fn().mockResolvedValue(undefined),
      onPresenceChange: vi.fn(() => () => {}),
      broadcastPageAdd: vi.fn().mockResolvedValue(undefined),
      broadcastPageChange: vi.fn().mockResolvedValue(undefined),
    };

    render(
      <ClassroomWorkspace
        roomId="room-orientation-1"
        role="teacher"
        userId="teacher-1"
        userName="Teacher"
        initialSessionStatus="active"
        whiteboardAdapter={mockAdapter}
      />
    );

    const toggleBtn = screen.getByTestId('toggle-orientation-btn');
    expect(toggleBtn).toBeTruthy();

    // Default is portrait
    const stage = screen.getByTestId('canvas-stage-wrapper');
    expect(stage.style.aspectRatio).toBe('3 / 4');

    // Toggle to Landscape (16:9)
    fireEvent.click(toggleBtn);
    expect(stage.style.aspectRatio).toBe('16 / 9');
    expect(broadcastCustomEvent).toHaveBeenCalledWith('orientation-change', {
      orientation: '16:9',
    });

    // Add multiple pages in the same session
    const addTabBtn = screen.getByRole('button', { name: 'New whiteboard tab' });
    const beforeTabs = document.querySelectorAll('[data-testid^="tab-"]').length;
    fireEvent.click(addTabBtn);
    fireEvent.click(addTabBtn);
    const afterTabs = document.querySelectorAll('[data-testid^="tab-"]').length;
    expect(afterTabs).toBe(beforeTabs + 2);
  });

  it('hides orientation toggle from student and syncs student canvas when teacher changes orientation', async () => {
    let singleCb: ((eventName: string, payload: any) => void) | null = null;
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
        roomId="room-orientation-2"
        role="student"
        userId="student-1"
        userName="Harpreet"
        initialSessionStatus="active"
        whiteboardAdapter={mockAdapter}
      />
    );

    expect(screen.queryByTestId('toggle-orientation-btn')).toBeNull();
    const stage = screen.getByTestId('canvas-stage-wrapper');
    expect(stage.style.aspectRatio).toBe('3 / 4');

    await act(async () => {
      singleCb?.('orientation-change', { orientation: '16:9' });
    });

    expect(stage.style.aspectRatio).toBe('16 / 9');
  });
});
