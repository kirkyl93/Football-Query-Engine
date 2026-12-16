import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import SearchTitle from './SearchTitle';
import { createDefaultSearchFilterState } from '../lib/defaultSearchFilter';
import {PenaltyOptions, SortOptions} from '../../../types/SearchOptions';

describe('SearchTitle', () => {
    it('keeps club badge strips with the applied filters', () => {
        render(
            <SearchTitle
                filterState={{
                    ...createDefaultSearchFilterState(),
                    clubsPlayedFor: [1, 2],
                    clubsPlayedAgainst: [3],
                }}
            />,
        );

        expect(screen.getByRole('heading', {level: 1})).toHaveTextContent('Top scorers');
        const filters = screen.getByRole('list', {name: 'Applied filters'});
        expect(filters.textContent).toContain('playing for:');
        expect(filters.textContent).toContain('playing against:');
    });

    it('collapses more than ten club badges to a count', () => {
        render(
            <SearchTitle
                filterState={{
                    ...createDefaultSearchFilterState(),
                    clubsPlayedFor: Array.from({length: 11}, (_, i) => i + 1),
                }}
            />,
        );

        const filters = screen.getByRole('list', {name: 'Applied filters'});
        expect(filters.textContent).toContain('11 clubs selected');
        expect(filters.querySelectorAll('img')).toHaveLength(0);
    });

    it('separates the ranking from the complete filter description', () => {
        render(<SearchTitle filterState={{
            ...createDefaultSearchFilterState(), competitions: ['L1'], seasons: [],
            sortBy: SortOptions.MINUTES_PER_GOAL, minimumAppearances: 50,
            minuteTo: 45, penalties: PenaltyOptions.EXCLUDE_PENALTIES,
        }} />);
        expect(screen.getByRole('heading', {level: 1})).toHaveTextContent(/^Fewest minutes per goal$/);
        const filters = screen.getByRole('list', {name: 'Applied filters'});
        for (const clause of ['Bundesliga', 'all seasons', 'until minute 45', 'excluding penalties', 'at least 50 appearances']) {
            expect(filters).toHaveTextContent(clause);
        }
    });
});

it.each([true, false])('shows the operators between the correct badges (compact %s)', compact => {
    render(<SearchTitle compact={compact} filterState={{
        ...createDefaultSearchFilterState(),
        clubsPlayedFor: [399, 11, 148, 762], clubsPlayedForGroups: [[399], [11, 148, 762]],
        clubsPlayedAgainst: [11, 148], allClubsPlayedAgainst: true,
    }}/>);
    const playedFor = screen.getByRole('listitem', {
        name: 'playing for Leeds United AND (Arsenal FC OR Tottenham Hotspur OR Newcastle United)',
    });
    expect(within(playedFor).getAllByRole('img').map(img => img.getAttribute('alt')))
        .toEqual(['Leeds United', 'Arsenal FC', 'Tottenham Hotspur', 'Newcastle United']);
    expect(playedFor).toHaveTextContent('AND ( OR OR )');
    expect(screen.getByRole('listitem', {name: 'playing against Arsenal FC AND Tottenham Hotspur'}))
        .toHaveTextContent('AND');
});

it('renders AND within complete pairs and OR between them', () => {
    render(<SearchTitle filterState={{
        ...createDefaultSearchFilterState(), clubsPlayedFor: [281, 985, 31, 29],
        clubsPlayedForGroups: [[281,985], [31,29]], allClubsPlayedFor: true,
        competitionsGroups: [['GB1','CL'],['ES1','EL']], allCompetitions: true,
        seasonsGroups: [[2020,2021], [2023,2024]], allSeasons: true,
    }}/>);
    const clubs = screen.getByRole('listitem', {
        name: 'playing for (Manchester City AND Manchester United) OR (Liverpool FC AND Everton FC)',
    });
    expect(clubs).toHaveTextContent('( AND ) OR ( AND )');
    expect(screen.getByText('(Premier League AND Champions League) OR (La Liga AND Europa League)')).toBeVisible();
    expect(screen.getByText('(2020/21 AND 2021/22) OR (2023/24 AND 2024/25)')).toBeVisible();
});
