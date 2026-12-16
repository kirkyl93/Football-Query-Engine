import {searchFiltersForApi} from '../../../lib/SearchUrlUtils';
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HomeOrAwayOptions, PenaltyOptions, SortOptions, StatScope } from '../../../types/SearchOptions';
import { useSearchFiltersFromUrl } from './useSearchFiltersFromUrl';
import { filterStateToSearchParams } from '../lib/searchParamsSerializer';
import { createDefaultSearchFilterState } from '../lib/defaultSearchFilter';

describe('useSearchFiltersFromUrl', () => {
    it.each([SortOptions.NUMBER_OF_GAMES_WITH, SortOptions.NUMBER_OF_SEASONS_WITH])(
        'preserves zero bounds through a URL round trip for %s', sortBy => {
            const bounds = {
                minimumGoals: 0, maximumGoals: 0,
                minimumAssists: 0, maximumAssists: 0,
                minimumGoalsAndAssists: 0, maximumGoalsAndAssists: 0,
            };
            const search = '?' + filterStateToSearchParams({
                ...createDefaultSearchFilterState(), sortBy, ...bounds,
            });
            const {result} = renderHook(() => useSearchFiltersFromUrl(search));
            expect(result.current).toMatchObject(bounds);
        },
    );

    it('returns defaults for an empty query string', () => {
        const {result} = renderHook(({search}) => useSearchFiltersFromUrl(search), {
            initialProps: {search: ''},
        });

        expect(result.current.seasons).toEqual([]);
        expect(result.current.competitions).toEqual([]);
        expect(result.current.subsOnly).toBe(false);
        expect(result.current.penalties).toBe(PenaltyOptions.INCLUDE_PENALTIES);
        expect(result.current.homeOrAway).toBe(HomeOrAwayOptions.EITHER);
        expect(result.current.sortBy).toBe(SortOptions.GOALS);
        expect(result.current.statScope).toBe(StatScope.OVERALL);
        expect(result.current.minuteFrom).toBeUndefined();
    });

    it('parses a full filter query', () => {
        const search =
            '?seasons=2024,2025&comps=GB1&positions=CF&minfrom=10&minto=80' +
            '&minage=20&maxage=30&names=Kane&c=gb-eng,de&clubspf=1,2&subonly=1' +
            '&earliestsub=60&latestsub=75&penalty=ep&home=h&sort=a&scope=s';
        const {result} = renderHook(({search: s}) => useSearchFiltersFromUrl(s), {
            initialProps: {search},
        });

        expect(result.current.seasons).toEqual([2024, 2025]);
        expect(result.current.competitions).toEqual(['GB1']);
        expect(result.current.positions).toEqual(['CF']);
        expect(result.current.minuteFrom).toBe(10);
        expect(result.current.minuteTo).toBe(80);
        expect(result.current.minAge).toBe(20);
        expect(result.current.maxAge).toBe(30);
        expect(result.current.playerNames).toEqual(['Kane']);
        expect(result.current.playerCountries.map(c => c.name)).toEqual(['England', 'Germany']);
        expect(result.current.clubsPlayedFor).toEqual([1, 2]);
        expect(result.current.subsOnly).toBe(true);
        expect(result.current.earliestSubOnTime).toBe(60);
        expect(result.current.latestSubOnTime).toBe(75);
        expect(result.current.penalties).toBe(PenaltyOptions.EXCLUDE_PENALTIES);
        expect(result.current.homeOrAway).toBe(HomeOrAwayOptions.HOME);
        expect(result.current.sortBy).toBe(SortOptions.ASSISTS);
        expect(result.current.statScope).toBe(StatScope.SEASON);
    });

    it('drops unknown country codes', () => {
        const {result} = renderHook(({search}) => useSearchFiltersFromUrl(search), {
            initialProps: {search: '?c=xx,de'},
        });

        expect(result.current.playerCountries.map(c => c.code)).toEqual(['de']);
    });
});

it('restores card season bounds from a shared URL',()=>{
    const {result}=renderHook(()=>useSearchFiltersFromUrl('?sort=sw&miny=10&maxy=12&minr=0&maxr=0'));
    expect(result.current).toMatchObject({minimumYellowCards:10,maximumYellowCards:12,minimumRedCards:0,maximumRedCards:0});
});

it.each([SortOptions.GOALS, SortOptions.APPEARANCES, SortOptions.NUMBER_OF_SEASONS_WITH])('round trips direction and appearance limits for %s', sortBy => {
    const state = {...createDefaultSearchFilterState(), sortBy, sortDirection: 'asc' as const, minimumAppearances: 50, maximumAppearances: 100, maximumGoals: 0};
    const {result} = renderHook(() => useSearchFiltersFromUrl('?' + filterStateToSearchParams(state)));
    expect(result.current).toMatchObject({sortDirection: 'asc', minimumAppearances: 50, maximumAppearances: 100, maximumGoals: 0});
});

it('normalizes old individual-game URLs to the supported most-first rankings', () => {
    const {result} = renderHook(() => useSearchFiltersFromUrl('?scope=g&sort=y&direction=asc'));
    expect(result.current).toMatchObject({statScope: StatScope.GAME, sortBy: SortOptions.GOALS, sortDirection: 'desc'});
});

it('restores match modes from links and forwards them to the search and quiz APIs', () => {
    const query = 'clubspf=985,11&clubspfmode=all&clubspa=3,4&clubspamode=all&comps=GB1,CL&compsmode=all&seasons=2024,2025&seasonsmode=all';
    const {result} = renderHook(() => useSearchFiltersFromUrl(query));
    expect(result.current).toMatchObject({allClubsPlayedFor: true, allClubsPlayedAgainst: true, allCompetitions: true, allSeasons: true});
    const params = searchFiltersForApi(filterStateToSearchParams(result.current));
    new URLSearchParams(query).forEach((value, key) => expect(params.get(key)).toBe(value));
});

it('preserves each group through shared URLs and quiz API requests', () => {
    const params = new URLSearchParams({
        clubspf: '399|11,148,762', clubspfmode: 'groups', clubspa: '22,23|24', clubspamode: 'groups',
        comps: 'GB1|CL,ES1', compsmode: 'groups', seasons: '2022,2023|2024,2025', seasonsmode: 'groups',
    });
    const {result} = renderHook(() => useSearchFiltersFromUrl(params.toString()));
    expect(result.current).toMatchObject({
        clubsPlayedFor: [399,11,148,762], clubsPlayedForGroups: [[399],[11,148,762]],
        clubsPlayedAgainstGroups: [[22,23],[24]], competitionsGroups: [['GB1'],['CL','ES1']],
        seasonsGroups: [[2022,2023],[2024,2025]],
    });
    const api = searchFiltersForApi(filterStateToSearchParams(result.current));
    params.forEach((value, key) => expect(api.get(key)).toBe(value));
});

it('preserves Any group alongside All groups in search and quiz requests', () => {
    const params = new URLSearchParams({
        statper: 'clubspf', ming: '50', clubspf: '281,985|31,29', clubspfmode: 'anygroups', clubspa: '11|148,762', clubspamode: 'groups',
        comps: 'GB1,CL|ES1,EL', compsmode: 'anygroups', seasons: '2020,2021|2023,2024', seasonsmode: 'anygroups',
    });
    const {result} = renderHook(() => useSearchFiltersFromUrl(params.toString()));
    expect(result.current).toMatchObject({
        clubsPlayedForGroups: [[281,985],[31,29]], allClubsPlayedFor: true,
        clubsPlayedAgainstGroups: [[11],[148,762]], allClubsPlayedAgainst: false,
        allCompetitions: true, allSeasons: true,
    });
    const api = searchFiltersForApi(filterStateToSearchParams(result.current));
    params.forEach((value, key) => expect(api.get(key)).toBe(value));
});
