import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { BrowserTabBar } from '../../src/components/whiteboard/BrowserTabBar';
import { WhiteboardPage } from '../../src/types/whiteboard';

expect.extend({
  toBeInTheDocument(received) {
    const pass =
      received !== null &&
      received !== undefined &&
      (received.ownerDocument?.body.contains(received) ?? false);
    return {
      pass,
      message: () => `expected element to ${pass ? 'not ' : ''}be in document`,
    };
  },
  toHaveClass(received, className) {
    const pass = Boolean(
      received?.classList?.contains(className) ||
        (received?.className && received.className.includes(className))
    );
    return {
      pass,
      message: () => `expected element to ${pass ? 'not ' : ''}have class ${className}`,
    };
  },
});

const mockPages: WhiteboardPage[] = [
  { id: 'page-1', pageNumber: 1, title: 'Calculus Warmup', canvasJson: {} },
  { id: 'page-2', pageNumber: 2, title: 'Derivatives Worksheet', canvasJson: {} },
  { id: 'page-3', pageNumber: 3, title: 'Homework Notes', canvasJson: {} },
];

describe('BrowserTabBar Component (Chrome/Arc-style Whiteboard Tabs)', () => {
  it('renders all page tabs with titles and page indicators', () => {
    render(
      <BrowserTabBar
        pages={mockPages}
        activePageId="page-1"
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
      />
    );

    expect(screen.getByText('Calculus Warmup')).toBeInTheDocument();
    expect(screen.getByText('Derivatives Worksheet')).toBeInTheDocument();
    expect(screen.getByText('Homework Notes')).toBeInTheDocument();
  });

  it('marks active tab with distinctive style and calls onSelectTab when another tab is clicked', () => {
    const onSelect = vi.fn();
    render(
      <BrowserTabBar
        pages={mockPages}
        activePageId="page-2"
        onSelectTab={onSelect}
        onAddTab={vi.fn()}
      />
    );

    const activeTab = screen.getByTestId('tab-page-2');
    expect(activeTab).toHaveClass('active-tab');

    const firstTab = screen.getByTestId('tab-page-1');
    fireEvent.click(firstTab);
    expect(onSelect).toHaveBeenCalledWith('page-1');
  });

  it('triggers onAddTab when the plus button is clicked', () => {
    const onAdd = vi.fn();
    render(
      <BrowserTabBar
        pages={mockPages}
        activePageId="page-1"
        onSelectTab={vi.fn()}
        onAddTab={onAdd}
      />
    );

    const addBtn = screen.getByRole('button', { name: /new whiteboard tab/i });
    fireEvent.click(addBtn);
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('allows renaming a tab via double click and pressing Enter', () => {
    const onRename = vi.fn();
    render(
      <BrowserTabBar
        pages={mockPages}
        activePageId="page-1"
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        onRenameTab={onRename}
      />
    );

    const titleElement = screen.getByText('Calculus Warmup');
    fireEvent.doubleClick(titleElement);

    const input = screen.getByDisplayValue('Calculus Warmup');
    fireEvent.change(input, { target: { value: 'Integral Calculus' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

    expect(onRename).toHaveBeenCalledWith('page-1', 'Integral Calculus');
  });

  it('triggers onCloseTab when close button is clicked on a tab', () => {
    const onClose = vi.fn();
    render(
      <BrowserTabBar
        pages={mockPages}
        activePageId="page-1"
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={onClose}
      />
    );

    const closeBtn = screen.getByTestId('close-tab-page-2');
    fireEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalledWith('page-2');
  });

  it('hides close button when only a single tab exists', () => {
    render(
      <BrowserTabBar
        pages={[mockPages[0]]}
        activePageId="page-1"
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn()}
      />
    );

    expect(screen.queryByTestId('close-tab-page-1')).not.toBeInTheDocument();
  });

  it('reflects per-tab lock state on the teacher lock icon and student indicator', () => {
    const onToggleLockTab = vi.fn();
    const { rerender } = render(
      <BrowserTabBar
        pages={[{ ...mockPages[0], isLocked: true }, mockPages[1]]}
        activePageId="page-1"
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        onToggleLockTab={onToggleLockTab}
        isTeacher={true}
      />
    );

    const lockBtn1 = screen.getByTestId('lock-tab-page-1');
    const lockBtn2 = screen.getByTestId('lock-tab-page-2');
    expect(lockBtn1.getAttribute('aria-pressed')).toBe('true');
    expect(lockBtn2.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(lockBtn2);
    expect(onToggleLockTab).toHaveBeenCalledWith('page-2', true);

    rerender(
      <BrowserTabBar
        pages={mockPages}
        activePageId="page-1"
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        isTeacher={false}
        tabLocks={{ 'page-2': true }}
      />
    );

    expect(screen.queryByTestId('locked-indicator-page-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('locked-indicator-page-2')).toBeInTheDocument();
  });

  it('automatically reflects global lock on all whiteboard tab icons for teachers and students', () => {
    const { rerender } = render(
      <BrowserTabBar
        pages={mockPages}
        activePageId="page-1"
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        onToggleLockTab={vi.fn()}
        isTeacher={true}
        isGloballyLocked={true}
      />
    );

    mockPages.forEach((p) => {
      const btn = screen.getByTestId(`lock-tab-${p.id}`);
      expect(btn.getAttribute('aria-pressed')).toBe('true');
    });

    rerender(
      <BrowserTabBar
        pages={mockPages}
        activePageId="page-1"
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        isTeacher={false}
        isGloballyLocked={true}
      />
    );

    mockPages.forEach((p) => {
      expect(screen.getByTestId(`locked-indicator-${p.id}`)).toBeInTheDocument();
    });
  });

  it('collapses overflowing tabs into responsive dropdown on narrow viewports and moves selected tab into view', () => {
    const originalInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 600 });

    const manyPages: WhiteboardPage[] = [
      ...mockPages,
      { id: 'page-4', pageNumber: 4, title: 'Quiz Review', canvasJson: {} },
    ];
    const onSelect = vi.fn();

    const { rerender } = render(
      <BrowserTabBar
        pages={manyPages}
        activePageId="page-1"
        onSelectTab={onSelect}
        onAddTab={vi.fn()}
        isTeacher={true}
      />
    );

    // At 600px width, capacity is 2 visible tabs; 2 overflow
    expect(screen.getByTestId('tab-page-1')).toBeInTheDocument();
    expect(screen.getByTestId('tab-page-2')).toBeInTheDocument();
    expect(screen.queryByTestId('tab-page-3')).not.toBeInTheDocument();
    expect(screen.queryByTestId('tab-page-4')).not.toBeInTheDocument();

    const trigger = screen.getByTestId('tab-overflow-trigger');
    expect(trigger).toBeInTheDocument();
    expect(trigger.textContent).toContain('+2 more');

    // Open dropdown and select page-4
    fireEvent.click(trigger);
    expect(screen.getByTestId('tab-overflow-menu')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('overflow-tab-page-4'));
    expect(onSelect).toHaveBeenCalledWith('page-4');

    // When activePageId becomes page-4, it moves into the visible tab slot
    rerender(
      <BrowserTabBar
        pages={manyPages}
        activePageId="page-4"
        onSelectTab={onSelect}
        onAddTab={vi.fn()}
        isTeacher={true}
      />
    );
    expect(screen.getByTestId('tab-page-4')).toBeInTheDocument();

    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalInnerWidth });
  });

  it('shows the active page clearly with lock indicator in dropdown for students', () => {
    const originalInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 420 });

    render(
      <BrowserTabBar
        pages={mockPages}
        activePageId="page-2"
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        isTeacher={false}
        tabLocks={{ 'page-2': true }}
      />
    );

    // At 420px width, 1 visible tab (the active tab page-2), 2 overflow
    expect(screen.getByTestId('tab-page-2')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('tab-overflow-trigger'));
    const activeItem = screen.getByTestId('overflow-tab-page-2');
    expect(activeItem.getAttribute('data-active')).toBe('true');
    expect(screen.getByTestId('overflow-locked-indicator-page-2')).toBeInTheDocument();

    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalInnerWidth });
  });

  it('preserves pageNumber for untitled pages when overflowing', () => {
    const originalInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 600 });

    const untitledPages: WhiteboardPage[] = [
      { id: 'p1', pageNumber: 1, title: '', canvasJson: {} },
      { id: 'p2', pageNumber: 2, title: '', canvasJson: {} },
      { id: 'p3', pageNumber: 3, title: '', canvasJson: {} },
      { id: 'p4', pageNumber: 4, title: '', canvasJson: {} },
    ];

    render(
      <BrowserTabBar
        pages={untitledPages}
        activePageId="p4"
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        isTeacher={true}
      />
    );

    // p4 moved into visible slot should show Page 4, not Page 2
    expect(screen.getByTestId('tab-p4').textContent).toContain('Page 4');

    // p2 and p3 in overflow dropdown should show Page 2 and Page 3
    fireEvent.click(screen.getByTestId('tab-overflow-trigger'));
    expect(screen.getByTestId('overflow-tab-p2').textContent).toContain('Page 2');
    expect(screen.getByTestId('overflow-tab-p3').textContent).toContain('Page 3');

    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalInnerWidth });
  });
});
