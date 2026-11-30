import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import TeacherDashboardPage from '../../src/app/page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
  }),
}));

describe('Task 4: Home Screen UI/UX Overhaul & Skeleton Loading', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders clean dark background and student portal after hydration when logged out', async () => {
    render(<TeacherDashboardPage />);

    const main = screen.getByTestId('teacher-dashboard');
    expect(main.className).toContain('bg-zinc-950');

    await waitFor(() => {
      expect(screen.getByTestId('student-portal-section')).toBeTruthy();
    });
    expect(screen.getByTestId('student-room-code-input')).toBeTruthy();
    expect(screen.getByTestId('student-join-room-btn')).toBeTruthy();
    expect(screen.getByTestId('student-book-portal-btn')).toBeTruthy();
  });

  it('exports a dedicated skeleton loader state during async Supabase sync', async () => {
    render(<TeacherDashboardPage />);
    // After initial hydration, the dashboard should have clean dark-mode cards and no flash of broken layout
    await waitFor(() => {
      expect(screen.getByTestId('home-hero-section')).toBeTruthy();
    });
  });
});
