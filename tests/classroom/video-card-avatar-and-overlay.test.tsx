import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { VideoCard } from '../../src/components/classroom/VideoCard';

describe('Tasks 6 & 7: VideoCard Camera-Off Avatar & Student Overlay Bar', () => {
  it('renders clean avatar tile with initials, name, and Camera Off pill when stream is null even if isCameraOff is false', () => {
    render(
      <VideoCard
        participantName="Harpreet Kaur"
        roleBadge="Student"
        stream={null}
        isCameraOff={false}
      />
    );

    const avatarFallback = screen.getByTestId('avatar-fallback');
    expect(avatarFallback).toBeTruthy();
    expect(screen.getByTestId('avatar-initials').textContent).toBe('HK');
    expect(screen.getByTestId('avatar-participant-name').textContent).toBe('Harpreet Kaur');
    const pill = screen.getByTestId('camera-off-pill');
    expect(pill.textContent).toMatch(/Camera Off/i);
  });

  it('renders clean avatar tile with Camera Off pill when isCameraOff is true', () => {
    render(
      <VideoCard
        participantName="Simran"
        roleBadge="Student"
        isCameraOff={true}
      />
    );

    expect(screen.getByTestId('avatar-fallback')).toBeTruthy();
    expect(screen.getByTestId('avatar-initials').textContent).toBe('SI');
    expect(screen.getByTestId('camera-off-pill').textContent).toMatch(/Camera Off/i);
  });

  it('renders full Student badge without truncation and balanced flex spacing with Star button', () => {
    render(
      <VideoCard
        participantName="Arjun Mehta"
        roleBadge="Student"
        isCameraOff={true}
        canAwardStar={true}
        onAwardStar={vi.fn()}
      />
    );

    const roleBadge = screen.getByTestId('participant-role-badge');
    expect(roleBadge.textContent).toBe('Student');
    expect(roleBadge.className).toContain('shrink-0');
    expect(roleBadge.className).toContain('whitespace-nowrap');

    const nameEl = screen.getByTestId('participant-name');
    expect(nameEl.textContent).toContain('Arjun Mehta');

    const overlayBar = screen.getByTestId('video-bottom-overlay');
    expect(overlayBar.className).toContain('justify-between');
    expect(screen.getByTestId('award-star-btn-Arjun Mehta')).toBeTruthy();
  });
});
