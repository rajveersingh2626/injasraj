import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { WhiteboardToolbar } from '../../src/components/whiteboard/WhiteboardToolbar';
import { WhiteboardToolType } from '../../src/types/whiteboard';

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
  toBeDisabled(received) {
    const pass = Boolean(received?.disabled || received?.hasAttribute('disabled'));
    return {
      pass,
      message: () => `expected element to ${pass ? 'not ' : ''}be disabled`,
    };
  },
});

describe('WhiteboardToolbar Component (Floating Glass Tool Dock)', () => {
  const defaultProps = {
    activeTool: 'pen' as WhiteboardToolType,
    onSelectTool: vi.fn(),
    strokeProperties: { color: '#ffffff', width: 4 },
    onChangeStrokeProperties: vi.fn(),
    canUndo: false,
    canRedo: false,
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    onClearPage: vi.fn(),
  };

  it('renders all standard tools and shows active state styling on current tool', () => {
    render(<WhiteboardToolbar {...defaultProps} activeTool="pen" />);

    const drawingBtn = screen.getByTestId('tool-drawing');
    expect(drawingBtn).toBeInTheDocument();
    expect(drawingBtn.getAttribute('data-active')).toBe('true');
    expect(drawingBtn.getAttribute('data-subtool')).toBe('pen');
    expect(drawingBtn).toHaveClass('bg-white/20');

    const selectBtn = screen.getByTestId('tool-select');
    expect(selectBtn).toBeInTheDocument();
    expect(selectBtn.getAttribute('data-active')).toBe('false');
  });

  it('invokes onSelectTool when standard tools are clicked', () => {
    const handleSelectTool = vi.fn();
    render(<WhiteboardToolbar {...defaultProps} onSelectTool={handleSelectTool} />);

    // Select Tool
    fireEvent.click(screen.getByTestId('tool-select'));
    expect(handleSelectTool).toHaveBeenCalledWith('select');

    // Pan Tool
    fireEvent.click(screen.getByTestId('tool-pan'));
    expect(handleSelectTool).toHaveBeenCalledWith('pan');

    // Drawing Tool (single tap activates selected sub-tool, default pen)
    fireEvent.click(screen.getByTestId('tool-drawing'));
    expect(handleSelectTool).toHaveBeenCalledWith('pen');

    // Open Drawing Menu via chevron and select Highlighter
    fireEvent.click(screen.getByTestId('tool-drawing-chevron'));
    expect(screen.getByTestId('drawing-menu')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('tool-highlighter'));
    expect(handleSelectTool).toHaveBeenCalledWith('highlighter');
    expect(screen.queryByTestId('drawing-menu')).toBeNull();

    // Text Tool
    fireEvent.click(screen.getByTestId('tool-text'));
    expect(handleSelectTool).toHaveBeenCalledWith('text');

    // Sticky Note Tool
    fireEvent.click(screen.getByTestId('tool-sticky'));
    expect(handleSelectTool).toHaveBeenCalledWith('sticky');

    // Laser Pointer Tool
    fireEvent.click(screen.getByTestId('tool-laser'));
    expect(handleSelectTool).toHaveBeenCalledWith('laser');
  });

  it('opens drawing menu on long-press and switches sub-tool icon/state', () => {
    vi.useFakeTimers();
    const handleSelectTool = vi.fn();
    render(<WhiteboardToolbar {...defaultProps} activeTool="select" onSelectTool={handleSelectTool} />);

    const drawingBtn = screen.getByTestId('tool-drawing');
    expect(screen.queryByTestId('drawing-menu')).toBeNull();

    // Long press (400ms)
    fireEvent.pointerDown(drawingBtn);
    act(() => {
      vi.advanceTimersByTime(450);
    });
    expect(screen.getByTestId('drawing-menu')).toBeInTheDocument();
    fireEvent.pointerUp(drawingBtn);
    fireEvent.click(drawingBtn);
    // Long press should not trigger immediate tool selection
    expect(handleSelectTool).not.toHaveBeenCalled();

    // Select Pencil from dropdown
    fireEvent.click(screen.getByTestId('tool-pencil'));
    expect(handleSelectTool).toHaveBeenCalledWith('pencil');
    expect(screen.queryByTestId('drawing-menu')).toBeNull();
    expect(drawingBtn.getAttribute('data-subtool')).toBe('pencil');

    vi.useRealTimers();
  });

  it('opens shapes menu and selects geometric shapes', () => {
    const handleSelectTool = vi.fn();
    render(<WhiteboardToolbar {...defaultProps} onSelectTool={handleSelectTool} />);

    const shapesBtn = screen.getByTestId('tool-shapes');
    expect(screen.queryByTestId('shapes-menu')).toBeNull();

    // Open Shapes Menu
    fireEvent.click(shapesBtn);
    expect(screen.getByTestId('shapes-menu')).toBeInTheDocument();

    // Select Rectangle
    const rectBtn = screen.getByTestId('tool-rect');
    fireEvent.click(rectBtn);
    expect(handleSelectTool).toHaveBeenCalledWith('rect');

    // Shapes menu should close after selection
    expect(screen.queryByTestId('shapes-menu')).toBeNull();
  });

  it('marks shapes button as active when activeTool is a shape', () => {
    render(<WhiteboardToolbar {...defaultProps} activeTool="circle" />);

    const shapesBtn = screen.getByTestId('tool-shapes');
    expect(shapesBtn.getAttribute('data-active')).toBe('true');
    expect(shapesBtn).toHaveClass('bg-white/20');
  });

  it('opens color/stroke popover and triggers stroke property changes', () => {
    const handleChangeStroke = vi.fn();
    render(
      <WhiteboardToolbar
        {...defaultProps}
        strokeProperties={{ color: '#3b82f6', width: 4 }}
        onChangeStrokeProperties={handleChangeStroke}
      />
    );

    const colorDot = screen.getByTestId('color-indicator-dot');
    expect(colorDot.style.backgroundColor).toBe('rgb(59, 130, 246)');

    const colorBtn = screen.getByTestId('color-indicator-btn');
    expect(screen.queryByTestId('color-stroke-popover')).toBeNull();

    // Open popover
    fireEvent.click(colorBtn);
    expect(screen.getByTestId('color-stroke-popover')).toBeInTheDocument();

    // Click Red swatch
    const redSwatch = screen.getByTestId('color-swatch-ef4444');
    fireEvent.click(redSwatch);
    expect(handleChangeStroke).toHaveBeenCalledWith({ color: '#ef4444' });

    // Click 8px stroke width
    const stroke8Btn = screen.getByTestId('stroke-width-8');
    fireEvent.click(stroke8Btn);
    expect(handleChangeStroke).toHaveBeenCalledWith({ width: 8 });
  });

  it('handles undo and redo callbacks and honors canUndo/canRedo disabled states', () => {
    const handleUndo = vi.fn();
    const handleRedo = vi.fn();

    const { rerender } = render(
      <WhiteboardToolbar
        {...defaultProps}
        canUndo={false}
        canRedo={false}
        onUndo={handleUndo}
        onRedo={handleRedo}
      />
    );

    const undoBtn = screen.getByTestId('action-undo');
    const redoBtn = screen.getByTestId('action-redo');

    expect(undoBtn).toBeDisabled();
    expect(redoBtn).toBeDisabled();

    fireEvent.click(undoBtn);
    fireEvent.click(redoBtn);
    expect(handleUndo).not.toHaveBeenCalled();
    expect(handleRedo).not.toHaveBeenCalled();

    // Rerender with canUndo = true, canRedo = true
    rerender(
      <WhiteboardToolbar
        {...defaultProps}
        canUndo={true}
        canRedo={true}
        onUndo={handleUndo}
        onRedo={handleRedo}
      />
    );

    expect(undoBtn).not.toBeDisabled();
    expect(redoBtn).not.toBeDisabled();

    fireEvent.click(undoBtn);
    expect(handleUndo).toHaveBeenCalledTimes(1);

    fireEvent.click(redoBtn);
    expect(handleRedo).toHaveBeenCalledTimes(1);
  });

  it('triggers onClearPage when clear page button is clicked', () => {
    const handleClear = vi.fn();
    render(<WhiteboardToolbar {...defaultProps} onClearPage={handleClear} />);

    const clearBtn = screen.getByTestId('action-clear');
    expect(clearBtn).toBeInTheDocument();

    fireEvent.click(clearBtn);
    expect(handleClear).toHaveBeenCalledTimes(1);
  });

  it('disables disallowed tools when allowedTools is specified', () => {
    render(
      <WhiteboardToolbar
        {...defaultProps}
        allowedTools={['select', 'pan', 'laser']}
      />
    );

    const selectBtn = screen.getByTestId('tool-select');
    const laserBtn = screen.getByTestId('tool-laser');
    const drawingBtn = screen.getByTestId('tool-drawing');
    const drawingChevron = screen.getByTestId('tool-drawing-chevron');

    expect(selectBtn).not.toBeDisabled();
    expect(laserBtn).not.toBeDisabled();
    expect(drawingBtn).toBeDisabled();
    expect(drawingChevron).toBeDisabled();
  });

  it('applies touch-action: manipulation and 44px tablet hit-area classes to toolbar buttons', () => {
    render(<WhiteboardToolbar {...defaultProps} />);

    const selectBtn = screen.getByTestId('tool-select');
    expect(selectBtn.style.touchAction).toBe('manipulation');
    expect(selectBtn).toHaveClass('w-11');
    expect(selectBtn).toHaveClass('h-11');
  });

  it('collapses secondary actions into Actions overflow menu on viewports < 768px', () => {
    const originalInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 400 });

    const onClear = vi.fn();
    const onReward = vi.fn();
    const onOpenEquation = vi.fn();

    render(
      <WhiteboardToolbar
        {...defaultProps}
        onClearPage={onClear}
        onTriggerReward={onReward}
        onOpenEquationModal={onOpenEquation}
      />
    );

    // Secondary actions should not be inline
    expect(screen.queryByTestId('action-clear')).toBeNull();
    expect(screen.queryByTestId('action-reward')).toBeNull();
    expect(screen.queryByTestId('tool-equation')).toBeNull();

    const actionsBtn = screen.getByTestId('tool-actions');
    expect(actionsBtn).toBeInTheDocument();
    expect(actionsBtn.style.touchAction).toBe('manipulation');

    // Open Actions menu and trigger each secondary action
    fireEvent.click(actionsBtn);
    expect(screen.getByTestId('actions-menu')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('tool-equation'));
    expect(onOpenEquation).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('tool-actions'));
    fireEvent.click(screen.getByTestId('action-reward'));
    expect(onReward).toHaveBeenCalledWith('star');

    fireEvent.click(screen.getByTestId('tool-actions'));
    fireEvent.click(screen.getByTestId('action-clear'));
    expect(onClear).toHaveBeenCalledTimes(1);

    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalInnerWidth });
  });

  it('hides Actions menu button at < 768px when no secondary callbacks are provided and wraps cleanly', () => {
    const originalInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 400 });

    render(
      <WhiteboardToolbar
        {...defaultProps}
        onClearPage={undefined}
        onTriggerReward={undefined}
        onOpenEquationModal={undefined}
      />
    );

    expect(screen.queryByTestId('tool-actions')).toBeNull();
    const toolbar = screen.getByTestId('whiteboard-toolbar');
    expect(toolbar).toHaveClass('flex-wrap');

    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalInnerWidth });
  });
});
