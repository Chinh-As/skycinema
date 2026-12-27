// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../apps/web/src/components/ui/toast';
import { ShareButton } from '../../apps/web/src/features/movies/components/share-button';

const movie = { id: 'movie-1', title: 'Dune' };
const url = 'http://localhost:3000/share/movies/movie-1';
const writeText = vi.fn<(text: string) => Promise<void>>();
const shareSheet = vi.fn<(data: ShareData) => Promise<void>>();

function open({ touch = false } = {}) {
  vi.stubGlobal('matchMedia', () => ({
    matches: touch,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  render(
    <ToastProvider>
      <ShareButton movie={movie} />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Chia sẻ' }));
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  writeText.mockReset().mockResolvedValue();
  shareSheet.mockReset().mockResolvedValue();
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  Object.defineProperty(navigator, 'share', {
    configurable: true,
    value: shareSheet,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('share button', () => {
  it('copies the share link on a computer', async () => {
    open();
    expect(await screen.findByText('Đã chép link')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(url);
    expect(shareSheet).not.toHaveBeenCalled();
  });

  it('opens the share sheet on a phone', async () => {
    open({ touch: true });
    await vi.waitFor(() =>
      expect(shareSheet).toHaveBeenCalledWith({ title: 'Dune', url }),
    );
    expect(writeText).not.toHaveBeenCalled();
  });

  it('does nothing when the reader closes the share sheet', async () => {
    shareSheet.mockRejectedValue(new DOMException('', 'AbortError'));
    open({ touch: true });
    await vi.waitFor(() => expect(shareSheet).toHaveBeenCalled());
    await Promise.resolve();
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the link when copying is blocked', async () => {
    writeText.mockRejectedValue(new DOMException('', 'NotAllowedError'));
    open();
    expect(await screen.findByLabelText('Link chia sẻ')).toHaveValue(url);
  });
});
