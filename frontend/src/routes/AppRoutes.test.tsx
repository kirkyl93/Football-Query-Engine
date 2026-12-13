import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AppRoutes from './AppRoutes';

vi.mock('../pages/search/Search', () => ({
    default: () => <div>Mocked Search Page</div>,
}));

vi.mock('../pages/home/HomePage', () => ({
    default: () => <div>Mocked Home Page</div>,
}));

vi.mock('../pages/player/Player', () => ({
    default: () => <div>Mocked Player Page</div>,
}));

describe('AppRoutes', () => {
    afterEach(() => vi.restoreAllMocks());

    const LocationDisplay = () => {
        const location = useLocation();
        return <div data-testid="location-display">{location.pathname}{location.search}{location.hash}</div>;
    };

    const renderAt = (initialEntry: string) => {
        render(
            <MemoryRouter initialEntries={[initialEntry]}>
                <AppRoutes />
                <LocationDisplay />
            </MemoryRouter>,
        );
    };

    it('renders the landing page on bare / (no query params)', () => {
        renderAt('/');

        expect(screen.getByText('Mocked Home Page')).toBeInTheDocument();
        expect(screen.getByTestId('location-display')).toHaveTextContent('/');
    });

    it('renders the search page directly when query params are present', () => {
        renderAt('/?seasons=2024&comps=GB1');

        expect(screen.getByText('Mocked Search Page')).toBeInTheDocument();
        expect(screen.getByTestId('location-display')).toHaveTextContent('/?seasons=2024&comps=GB1');
    });

    it('renders the player page at /player/:playerId', () => {
        render(
            <MemoryRouter initialEntries={['/player/123']}>
                <AppRoutes />
            </MemoryRouter>,
        );

        expect(screen.getByText('Mocked Player Page')).toBeInTheDocument();
    });

    it.each(['', '/archive', '/archive/14?from=bookmark#quiz-leaderboard'])(
        'redirects the old quiz URL with suffix "%s" to the weekly route',
        async (suffix) => {
            vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
                Response.json(String(url).endsWith('/archive') ? [] : null));
            renderAt('/games/daily-quiz' + suffix);

            await waitFor(() => expect(screen.getByTestId('location-display').textContent)
                .toBe('/games/weekly-quiz' + suffix));
            expect(screen.getByRole('heading', {name: suffix === '/archive' ? 'Past quizzes' : 'Weekly Quiz'}))
                .toBeInTheDocument();
        },
    );
});
