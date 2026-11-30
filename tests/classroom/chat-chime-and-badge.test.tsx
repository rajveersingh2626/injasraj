import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ClassroomWorkspace } from '../../src/components/classroom/ClassroomWorkspace';

describe('Task 12: Chat Notification Web Audio Chime & Unread Badge', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('plays Web Audio chime and shows red unread counter badge on top nav when chat message arrives while panel is closed', async () => {
    const startMock = vi.fn();
    const stopMock = vi.fn();
    const connectMock = vi.fn();
    const createOscillatorMock = vi.fn(() => ({
      type: 'sine',
      frequency: { setValueAtTime: vi.fn() },
      connect: connectMock,
      start: startMock,
      stop: stopMock,
    }));
    const createGainMock = vi.fn(() => ({
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: connectMock,
    }));

    (window as any).AudioContext = vi.fn(() => ({
      currentTime: 0,
      destination: {},
      createOscillator: createOscillatorMock,
      createGain: createGainMock,
      close: vi.fn().mockResolvedValue(undefined),
    }));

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
        roomId="room-chat-chime"
        role="teacher"
        userId="teacher-1"
        userName="Teacher"
        initialSessionStatus="active"
        whiteboardAdapter={mockAdapter}
      />
    );

    expect(screen.queryByTestId('unread-chat-badge')).toBeNull();

    await act(async () => {
      customCb?.('chat-message', {
        id: 'msg-1',
        senderId: 'student-1',
        senderName: 'Harpreet',
        senderRole: 'student',
        text: 'Hello teacher!',
        timestamp: Date.now(),
      });
    });

    const badge = screen.getByTestId('unread-chat-badge');
    expect(badge.textContent).toBe('1');
    expect(badge.className).toMatch(/bg-rose-500|bg-red-500/);
    expect(createOscillatorMock).toHaveBeenCalled();
    expect(startMock).toHaveBeenCalled();

    // Opening chat clears the badge
    fireEvent.click(screen.getByTestId('toggle-chat-btn'));
    expect(screen.queryByTestId('unread-chat-badge')).toBeNull();
  });
});
