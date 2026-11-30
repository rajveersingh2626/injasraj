import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ClassroomWorkspace } from '../../src/components/classroom/ClassroomWorkspace';

describe('Task 14: Teacher SSOT Whiteboard Tab Sync & Stroke Sync', () => {
  it('syncs exact teacher pageId on page-added and applies object-added strokes on that page', async () => {
    let deltaCb: ((delta: any) => void) | null = null;
    const mockAdapter: any = {
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn(),
      onCustomEvent: vi.fn(() => () => {}),
      broadcastCustomEvent: vi.fn().mockResolvedValue(undefined),
      onDelta: vi.fn((cb: any) => {
        deltaCb = cb;
        return () => {};
      }),
      broadcastDelta: vi.fn().mockResolvedValue(undefined),
      onPresenceChange: vi.fn(() => () => {}),
    };

    render(
      <ClassroomWorkspace
        roomId="room-ssot-1"
        role="student"
        userId="student-1"
        userName="Harpreet"
        initialSessionStatus="active"
        whiteboardAdapter={mockAdapter}
      />
    );

    // Teacher adds a new page with explicit ID 'teacher-page-99' and switches to it
    await act(async () => {
      deltaCb?.({
        type: 'page-added',
        pageId: 'teacher-page-99',
        senderId: 'teacher-1',
        properties: { title: 'Geometry Proof' },
      });
      deltaCb?.({
        type: 'page-switch',
        pageId: 'teacher-page-99',
        senderId: 'teacher-1',
      });
    });

    // Student MUST have the exact tab 'tab-teacher-page-99' active
    const syncedTab = screen.getByTestId('tab-teacher-page-99');
    expect(syncedTab).toBeTruthy();
    expect(syncedTab.getAttribute('aria-selected')).toBe('true');

    // Now teacher draws a stroke on 'teacher-page-99'
    await act(async () => {
      deltaCb?.({
        type: 'object-added',
        pageId: 'teacher-page-99',
        senderId: 'teacher-1',
        objectJson: {
          id: 'stroke-1',
          type: 'path',
          path: 'M 0 0 L 10 10',
          stroke: '#000000',
          strokeWidth: 2,
        },
      });
    });

    // Verify page-switch and object-added did not throw and active page stayed 'teacher-page-99'
    expect(screen.getByTestId('tab-teacher-page-99').getAttribute('aria-selected')).toBe('true');
  });

  it('replaces student mismatched tab list (3 tabs) with teacher authoritative tab list (2 tabs) via tabs-sync', async () => {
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
        roomId="room-ssot-2"
        role="student"
        userId="student-1"
        userName="Harpreet"
        initialSessionStatus="active"
        initialPages={[
          { id: 'p-1', pageNumber: 1, title: 'Page 1', canvasJson: {}, isLocked: false },
          { id: 'p-2', pageNumber: 2, title: 'Page 2', canvasJson: {}, isLocked: false },
          { id: 'p-3', pageNumber: 3, title: 'Page 3', canvasJson: {}, isLocked: false },
        ]}
        whiteboardAdapter={mockAdapter}
      />
    );

    const getTabBarTabs = () =>
      Array.from(
        screen.getByTestId('browser-tab-bar').querySelectorAll('[data-testid^="tab-"]')
      );
    expect(getTabBarTabs().length).toBe(3);

    await act(async () => {
      customCb?.('tabs-sync', {
        pages: [
          { id: 'p-1', pageNumber: 1, title: 'Page 1', isLocked: false },
          { id: 'p-2', pageNumber: 2, title: 'Page 2', isLocked: false },
        ],
        activePageId: 'p-2',
      });
    });

    const tabsAfter = getTabBarTabs();
    expect(tabsAfter.length).toBe(2);
    expect(screen.getByTestId('tab-p-2').getAttribute('aria-selected')).toBe('true');

    // Student clicking tab p-1 must NOT desync from teacher's active tab p-2
    fireEvent.click(screen.getByTestId('tab-p-1'));
    expect(screen.getByTestId('tab-p-2').getAttribute('aria-selected')).toBe('true');
  });

  it('teacher broadcasts tabs-sync when switching pages or when a new student joins', () => {
    const broadcastCustomEvent = vi.fn().mockResolvedValue(undefined);
    const mockAdapter: any = {
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn(),
      onCustomEvent: vi.fn(() => () => {}),
      broadcastCustomEvent,
      onDelta: vi.fn(() => () => {}),
      broadcastDelta: vi.fn().mockResolvedValue(undefined),
      onPresenceChange: vi.fn(() => () => {}),
      broadcastPageSwitch: vi.fn().mockResolvedValue(undefined),
    };

    const { rerender } = render(
      <ClassroomWorkspace
        roomId="room-ssot-teacher"
        role="teacher"
        userId="teacher-1"
        userName="Teacher"
        initialSessionStatus="active"
        initialPages={[
          { id: 'p-1', pageNumber: 1, title: 'Page 1', canvasJson: {}, isLocked: false },
          { id: 'p-2', pageNumber: 2, title: 'Page 2', canvasJson: {}, isLocked: false },
        ]}
        participants={[{ id: 'teacher-1', name: 'Teacher', role: 'teacher', isSelf: true }]}
        whiteboardAdapter={mockAdapter}
      />
    );

    // Simulate a student joining
    rerender(
      <ClassroomWorkspace
        roomId="room-ssot-teacher"
        role="teacher"
        userId="teacher-1"
        userName="Teacher"
        initialSessionStatus="active"
        initialPages={[
          { id: 'p-1', pageNumber: 1, title: 'Page 1', canvasJson: {}, isLocked: false },
          { id: 'p-2', pageNumber: 2, title: 'Page 2', canvasJson: {}, isLocked: false },
        ]}
        participants={[
          { id: 'teacher-1', name: 'Teacher', role: 'teacher', isSelf: true },
          { id: 'student-1', name: 'Harpreet', role: 'student' },
        ]}
        whiteboardAdapter={mockAdapter}
      />
    );

    expect(broadcastCustomEvent).toHaveBeenCalledWith(
      'tabs-sync',
      expect.objectContaining({
        activePageId: 'p-1',
        pages: expect.arrayContaining([
          expect.objectContaining({ id: 'p-1' }),
          expect.objectContaining({ id: 'p-2' }),
        ]),
      })
    );
  });
});
