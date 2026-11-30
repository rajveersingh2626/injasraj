import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PastClassesManager } from '../../src/components/dashboard/PastClassesManager';
import {
  deletePastClass,
  PAST_CLASSES_STORAGE_KEY,
  PastClassRecord,
} from '../../src/lib/classroom/past-classes';

const mockRecord: PastClassRecord = {
  id: 'past-123',
  roomId: 'room-algebra-1',
  title: 'Algebra Review',
  date: '2026-11-29T10:00:00.000Z',
  durationSeconds: 1800,
  pageCount: 3,
};

describe('Task 3: Past Classes Deletion & Confirmation Modal', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('opens confirmation dialog before deleting and cancels cleanly', () => {
    const onDelete = vi.fn();
    render(
      <PastClassesManager
        pastClasses={[mockRecord]}
        onDeletePastClass={onDelete}
        onLaunchWithWhiteboard={vi.fn()}
      />
    );

    const deleteBtn = screen.getByTestId('delete-past-past-123');
    fireEvent.click(deleteBtn);

    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByTestId('delete-past-class-modal')).toBeTruthy();
    expect(screen.getByText(/Are you sure you want to delete this class\?/i)).toBeTruthy();

    fireEvent.click(screen.getByTestId('cancel-delete-past-class-btn'));
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.queryByTestId('delete-past-class-modal')).toBeNull();
  });

  it('calls onDeletePastClass only after confirming deletion in modal', () => {
    const onDelete = vi.fn();
    render(
      <PastClassesManager
        pastClasses={[mockRecord]}
        onDeletePastClass={onDelete}
        onLaunchWithWhiteboard={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTestId('delete-past-past-123'));
    fireEvent.click(screen.getByTestId('confirm-delete-past-class-btn'));

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onDelete).toHaveBeenCalledWith('past-123');
    expect(screen.queryByTestId('delete-past-class-modal')).toBeNull();
  });

  it('deletes past class record and its whiteboard history from localStorage', () => {
    localStorage.setItem(PAST_CLASSES_STORAGE_KEY, JSON.stringify([mockRecord]));
    localStorage.setItem('injasraj_wb_session_room-algebra-1', JSON.stringify({ pages: [] }));
    localStorage.setItem('whiteboard_session_room-algebra-1', JSON.stringify({ pages: [] }));

    const deleted = deletePastClass('past-123');
    expect(deleted).toBe(true);
    expect(JSON.parse(localStorage.getItem(PAST_CLASSES_STORAGE_KEY) || '[]')).toEqual([]);
    expect(localStorage.getItem('injasraj_wb_session_room-algebra-1')).toBeNull();
    expect(localStorage.getItem('whiteboard_session_room-algebra-1')).toBeNull();
  });
});
