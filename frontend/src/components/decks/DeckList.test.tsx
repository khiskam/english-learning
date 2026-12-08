// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { DeckList } from './DeckList';

describe('DeckList', () => {
  it('groups total cards and untouched words separately from today’s activity', () => {
    render(
      <MemoryRouter>
        <DeckList
          decks={[
            {
              id: 'deck-1',
              name: 'Phrasal Verbs',
              description: '',
              createdAt: '2026-11-01T12:00:00Z',
              updatedAt: '2026-11-01T12:00:00Z',
              cardCount: 889,
              newBacklog: 879,
              newAvailableToday: 0,
              reviewAvailableToday: 0,
              reviewsToday: 42,
            },
          ]}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
        />
      </MemoryRouter>,
    );

    const cards = within(screen.getByRole('region', { name: 'Карточки' }));
    expect(cards.getByText('Всего')).toBeTruthy();
    expect(cards.getByText('889')).toBeTruthy();
    expect(cards.getByText('Ещё не изучали')).toBeTruthy();
    expect(cards.getByText('879')).toBeTruthy();

    const today = within(screen.getByRole('region', { name: 'Сегодня' }));
    expect(today.getByText('Ответов дано')).toBeTruthy();
    expect(today.getByText('42')).toBeTruthy();
    expect(today.getByText('Новых слов доступно')).toBeTruthy();
    expect(today.getByText('0')).toBeTruthy();
  });
});
