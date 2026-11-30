import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ClassroomWorkspace } from '../../src/components/classroom/ClassroomWorkspace';

describe('Task 10: Screen Share Single Tab & Stop on Close', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('stops WebRTC screen share track immediately when screen share tab is closed and never re-opens in a loop', async () => {
    const stopTrackMock = vi.fn();
    const mockScreenTrack = {
      kind: 'video',
      stop: stopTrackMock,
      enabled: true,
      readyState: 'live',
      onended: null as any,
    };
    const mockStream = {
      getTracks: () => [mockScreenTrack],
      getVideoTracks: () => [mockScreenTrack],
      getAudioTracks: () => [],
    };

    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getDisplayMedia: vi.fn().mockResolvedValue(mockStream),
      },
      configurable: true,
    });

    const stopScreenShareMock = vi.fn().mockResolvedValue(undefined);
    const publishScreenShareMock = vi.fn().mockResolvedValue(undefined);
    const mockMediaSession: any = {
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn(),
      publishScreenShare: publishScreenShareMock,
      stopScreenShare: stopScreenShareMock,
      toggleMic: vi.fn().mockReturnValue(true),
      toggleCamera: vi.fn().mockReturnValue(true),
    };

    render(
      <ClassroomWorkspace
        roomId="room-ss-tab-stop"
        role="teacher"
        userId="teacher-1"
        userName="Teacher"
        initialSessionStatus="active"
        mediaSession={mockMediaSession}
      />
    );

    const getWhiteboardTabs = () =>
      Array.from(document.querySelectorAll('[data-testid^="tab-"]'));
    const initialTabCount = getWhiteboardTabs().length;

    // Start screen share
    fireEvent.click(screen.getByTestId('toggle-screenshare-btn'));

    await waitFor(() => {
      expect(publishScreenShareMock).toHaveBeenCalledTimes(1);
    });

    // Find the screen share tab and close it
    let ssTab: Element | undefined;
    await waitFor(() => {
      const tabs = getWhiteboardTabs();
      expect(tabs.length).toBe(initialTabCount + 1);
      ssTab = tabs.find((t) => t.textContent?.includes('Screen Share'));
      expect(ssTab).toBeTruthy();
    });

    const ssPageId = ssTab!.getAttribute('data-testid')!.replace('tab-', '');
    const closeBtn = screen.getByTestId(`close-tab-${ssPageId}`);
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(stopTrackMock).toHaveBeenCalled();
      expect(stopScreenShareMock).toHaveBeenCalled();
    });

    // Back to initialTabCount (no infinite loop)
    expect(getWhiteboardTabs().length).toBe(initialTabCount);
  });
});
