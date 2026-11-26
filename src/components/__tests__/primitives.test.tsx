import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button25D } from '../Button25D';
import { Card25D } from '../Card25D';
import { TonePinyin } from '../TonePinyin';
import { SplashScreen } from '../SplashScreen';

describe('Core 2.5D UI Primitives', () => {
  describe('Button25D', () => {
    it('renders tactile 2.5D classes and fires onClick', async () => {
      const user = userEvent.setup();
      const handleClick = vi.fn();

      render(
        <Button25D color="coral" size="md" onClick={handleClick}>
          Start Study
        </Button25D>,
      );

      const button = screen.getByRole('button', { name: 'Start Study' });
      expect(button).toHaveClass('rounded-2xl', 'border-b-[5px]');

      await user.click(button);
      expect(handleClick).toHaveBeenCalledTimes(1);
    });
  });

  describe('Card25D', () => {
    it('renders children inside a rounded-3xl container', () => {
      const { container } = render(
        <Card25D className="p-6">
          <p>HSK 1 Card</p>
        </Card25D>,
      );

      expect(screen.getByText('HSK 1 Card')).toBeInTheDocument();
      const card = container.firstElementChild;
      expect(card).toHaveClass('rounded-3xl', 'border-b-[6px]');
    });
  });

  describe('TonePinyin', () => {
    it('renders each syllable with the exact tone color when colored is true', () => {
      render(
        <TonePinyin
          pinyin="mā má mǎ mà ma"
          tones={[1, 2, 3, 4, 5]}
          colored={true}
        />,
      );

      expect(screen.getByText('mā')).toHaveStyle({ color: '#EF4444' });
      expect(screen.getByText('má')).toHaveStyle({ color: '#D97706' });
      expect(screen.getByText('mǎ')).toHaveStyle({ color: '#059669' });
      expect(screen.getByText('mà')).toHaveStyle({ color: '#0284C7' });
      expect(screen.getByText('ma')).toHaveStyle({ color: '#64748B' });
    });

    it('renders syllables in neutral slate when colored is false', () => {
      render(
        <TonePinyin
          pinyin="nǐ hǎo"
          tones={[3, 3]}
          colored={false}
        />,
      );

      expect(screen.getByText('nǐ')).toHaveStyle({ color: '#475569' });
      expect(screen.getByText('hǎo')).toHaveStyle({ color: '#475569' });
    });
  });

  describe('SplashScreen', () => {
    it('shows Nihao + Pop, 100% progress, and invokes onStart when initialReady is true', async () => {
      const user = userEvent.setup();
      const onStart = vi.fn();

      render(<SplashScreen lang="en" onStart={onStart} initialReady={true} />);

      expect(screen.getByText('Nihao')).toBeInTheDocument();
      expect(screen.getByText('Pop')).toBeInTheDocument();
      expect(screen.getByText('100%')).toBeInTheDocument();

      const startButton = screen.getByRole('button', { name: /start/i });
      await user.click(startButton);
      expect(onStart).toHaveBeenCalledTimes(1);
    });
  });
});
