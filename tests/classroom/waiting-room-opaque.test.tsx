import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ClassroomWorkspace } from '../../src/components/classroom/ClassroomWorkspace';

describe('Task 9: Opaque Waiting Room Curtain', () => {
  it('renders student-waiting-room with 100% solid opaque bg-zinc-950 and no translucent backdrop', () => {
    render(
      <ClassroomWorkspace
        roomId="room-waiting-opaque"
        role="student"
        userId="student-1"
        userName="Harpreet"
        initialSessionStatus="waiting"
      />
    );

    const curtain = screen.getByTestId('student-waiting-room');
    expect(curtain.className).toContain('bg-zinc-950');
    expect(curtain.className).not.toMatch(/bg-.*\/\d+/);
    expect(curtain.className).not.toContain('backdrop-blur');
  });
});
