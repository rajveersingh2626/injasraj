import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DevicePermissionsModal } from '../../src/components/classroom/DevicePermissionsModal';
import { PeopleTab, Participant } from '../../src/components/whiteboard/tabs/PeopleTab';

describe('Task 5: Camera & Mic Permission Pre-Flight', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('prompts student to allow camera & mic and shows diagnostic guidance when blocked', async () => {
    const onResult = vi.fn();
    const getUserMediaMock = vi.fn().mockRejectedValue(
      Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' })
    );
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: getUserMediaMock },
      configurable: true,
    });

    render(
      <DevicePermissionsModal
        isOpen={true}
        onPermissionsResult={onResult}
        onDismiss={vi.fn()}
      />
    );

    const allowBtn = screen.getByTestId('allow-devices-btn');
    fireEvent.click(allowBtn);

    await waitFor(() => {
      expect(screen.getByTestId('permissions-blocked-guidance')).toBeTruthy();
    });

    expect(screen.getByText(/blocked in browser settings/i)).toBeTruthy();
    expect(onResult).toHaveBeenCalledWith({ micDenied: true, cameraDenied: true });
  });

  it('calls onPermissionsResult with false/false when browser grants camera & mic', async () => {
    const onResult = vi.fn();
    const stopMock = vi.fn();
    const getUserMediaMock = vi.fn().mockResolvedValue({
      getTracks: () => [{ stop: stopMock }],
    });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: getUserMediaMock },
      configurable: true,
    });

    render(
      <DevicePermissionsModal
        isOpen={true}
        onPermissionsResult={onResult}
        onDismiss={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTestId('allow-devices-btn'));

    await waitFor(() => {
      expect(onResult).toHaveBeenCalledWith({ micDenied: false, cameraDenied: false });
    });
    expect(stopMock).toHaveBeenCalled();
  });

  it('renders Permissions Blocked indicator in teacher PeopleTab when student has denied permissions', () => {
    const participants: Participant[] = [
      { id: 'teacher-1', name: 'Teacher', role: 'teacher', isSelf: true },
      {
        id: 'student-1',
        name: 'Harpreet',
        role: 'student',
        isMicOn: false,
        isCameraOn: false,
        micDenied: true,
        cameraDenied: true,
      },
    ];

    render(<PeopleTab participants={participants} currentUserRole="teacher" />);

    const badge = screen.getByTestId('permissions-blocked-student-1');
    expect(badge).toBeTruthy();
    expect(badge.textContent).toMatch(/Permissions Blocked/i);
  });
});
