import {normalizeLimits, parseStatDimension} from "../lib/statLimits";
import {useMemo} from "react";
import {countries, Country} from "../../../data/Countries";
import {
    HomeOrAwayOptions,
    gameOnlySortOptions,
    PenaltyOptions,
    SortOptions,
    StatScope,
} from "../../../types/SearchOptions";
import {UrlFilters} from "../../../types/UrlFilters";
import {SearchFilterState} from "../../../types/SearchFilterState";

/**
 * Parses the URL query string into typed search filter state.
 * Mirror of filterStateToSearchParams. Pure parsing inside useMemo.
 */
export const useSearchFiltersFromUrl = (search: string): SearchFilterState => {
    return useMemo(() => {
        const params = new URLSearchParams(search);
        const selectedCountryCodes = params.get(UrlFilters.PLAYER_COUNTRIES)?.split(',').map(code => code.trim()) || [];
        const scope = params.get(UrlFilters.SCOPE) as StatScope || StatScope.OVERALL;
        const requestedSort = params.get(UrlFilters.SORT_BY) as SortOptions || SortOptions.GOALS;
        const sort = (scope === StatScope.GAME && !gameOnlySortOptions.includes(requestedSort)) || (scope === StatScope.SEASON && requestedSort === SortOptions.NUMBER_OF_SEASONS_WITH) ? SortOptions.GOALS : requestedSort;
        function selection<T>(key: UrlFilters, modeKey: UrlFilters, parse: (value: string) => T) {
            const mode = key === UrlFilters.SEASONS && scope === StatScope.SEASON ? null : params.get(modeKey);
            const parts = (params.get(key) || '').split('|').map(group => group.split(',').filter(Boolean).map(parse));
            const values = [...new Set(parts.flat())];
            const groups = (mode === 'groups' || mode === 'anygroups') && parts.length > 1 ? parts : undefined;
            return {values, groups, all: groups ? mode === 'anygroups' : mode === 'all' && values.length > 1};
        }
        const seasons = selection(UrlFilters.SEASONS, UrlFilters.SEASONS_MODE, Number);
        const competitions = selection(UrlFilters.COMPETITIONS, UrlFilters.COMPETITIONS_MODE, String);
        const clubsPlayedFor = selection(UrlFilters.CLUBS_PLAYED_FOR, UrlFilters.CLUBS_PLAYED_FOR_MODE, Number);
        const clubsPlayedAgainst = selection(UrlFilters.CLUBS_PLAYED_AGAINST, UrlFilters.CLUBS_PLAYED_AGAINST_MODE, Number);
        return normalizeLimits({
            statPer: parseStatDimension(params.get(UrlFilters.STAT_PER)),
            seasons: seasons.values,
            seasonsGroups: seasons.groups,
            allSeasons: seasons.all,
            competitions: competitions.values,
            competitionsGroups: competitions.groups,
            allCompetitions: competitions.all,
            clubsPlayedFor: clubsPlayedFor.values,
            clubsPlayedForGroups: clubsPlayedFor.groups,
            allClubsPlayedFor: clubsPlayedFor.all,
            clubsPlayedAgainst: clubsPlayedAgainst.values,
            clubsPlayedAgainstGroups: clubsPlayedAgainst.groups,
            allClubsPlayedAgainst: clubsPlayedAgainst.all,
            positions: params.get(UrlFilters.POSITIONS)?.split(',') || [],
            minuteFrom: params.get(UrlFilters.MINUTE_FROM) ?
                parseInt(params.get(UrlFilters.MINUTE_FROM)!, 10) : undefined,
            minuteTo: params.get(UrlFilters.MINUTE_TO) ?
                parseInt(params.get(UrlFilters.MINUTE_TO)!, 10) : undefined,
            minAge: params.get(UrlFilters.MINIMUM_AGE) ?
                parseInt(params.get(UrlFilters.MINIMUM_AGE)!, 10) : undefined,
            maxAge: params.get(UrlFilters.MAXIMUM_AGE) ?
                parseInt(params.get(UrlFilters.MAXIMUM_AGE)!, 10) : undefined,
            minHeight: params.get(UrlFilters.MINIMUM_HEIGHT) ?
                parseInt(params.get(UrlFilters.MINIMUM_HEIGHT)!, 10) : undefined,
            maxHeight: params.get(UrlFilters.MAXIMUM_HEIGHT) ?
                parseInt(params.get(UrlFilters.MAXIMUM_HEIGHT)!, 10) : undefined,
            playerNames: params.get(UrlFilters.PLAYER_NAMES)?.split(',').map(name => name.trim()) || [],
            playerCountries: selectedCountryCodes.map(code =>
                countries.find(country => country.code === code))
                .filter((country): country is Country => country !== undefined),
            subsOnly: params.has(UrlFilters.SUBS_ONLY),
            earliestSubOnTime: params.get(UrlFilters.EARLIEST_SUB_ON_TIME) ?
                parseInt(params.get(UrlFilters.EARLIEST_SUB_ON_TIME)!, 10) : undefined,
            latestSubOnTime: params.get(UrlFilters.LATEST_SUB_ON_TIME) ?
                parseInt(params.get(UrlFilters.LATEST_SUB_ON_TIME)!, 10) : undefined,
            penalties: params.get(UrlFilters.PENALTIES) as PenaltyOptions || PenaltyOptions.INCLUDE_PENALTIES,
            homeOrAway: params.get(UrlFilters.HOME_OR_AWAY) as HomeOrAwayOptions || HomeOrAwayOptions.EITHER,
            sortBy: sort,
            sortDirection: scope === StatScope.GAME ? 'desc' : ['asc', 'desc'].includes(params.get(UrlFilters.SORT_DIRECTION) ?? '') ? params.get(UrlFilters.SORT_DIRECTION) as 'asc' | 'desc' : undefined,
            maximumAppearances: params.has(UrlFilters.MAXIMUM_APPEARANCES) ? Number(params.get(UrlFilters.MAXIMUM_APPEARANCES)) : undefined,
            statScope: params.get(UrlFilters.SCOPE) as StatScope || StatScope.OVERALL,
            minimumAppearances: params.get(UrlFilters.MINIMUM_APPEARANCES) ?
                parseInt(params.get(UrlFilters.MINIMUM_APPEARANCES)!, 10) : undefined,
            minimumGoals: params.get(UrlFilters.MINIMUM_GOALS) ?
                parseInt(params.get(UrlFilters.MINIMUM_GOALS)!, 10) : undefined,
            maximumGoals: params.get(UrlFilters.MAXIMUM_GOALS) ?
                parseInt(params.get(UrlFilters.MAXIMUM_GOALS)!, 10) : undefined,
            minimumAssists: params.get(UrlFilters.MINIMUM_ASSISTS) ?
                parseInt(params.get(UrlFilters.MINIMUM_ASSISTS)!, 10) : undefined,
            maximumAssists: params.get(UrlFilters.MAXIMUM_ASSISTS) ?
                parseInt(params.get(UrlFilters.MAXIMUM_ASSISTS)!, 10) : undefined,
            minimumGoalsAndAssists: params.get(UrlFilters.MINIMUM_GOALS_AND_ASSISTS) ?
                parseInt(params.get(UrlFilters.MINIMUM_GOALS_AND_ASSISTS)!, 10) : undefined,
            maximumGoalsAndAssists: params.get(UrlFilters.MAXIMUM_GOALS_AND_ASSISTS) ?
                parseInt(params.get(UrlFilters.MAXIMUM_GOALS_AND_ASSISTS)!, 10) : undefined,
            minimumYellowCards: params.has(UrlFilters.MINIMUM_YELLOW_CARDS) ? Number(params.get(UrlFilters.MINIMUM_YELLOW_CARDS)) : undefined,
            maximumYellowCards: params.has(UrlFilters.MAXIMUM_YELLOW_CARDS) ? Number(params.get(UrlFilters.MAXIMUM_YELLOW_CARDS)) : undefined,
            minimumRedCards: params.has(UrlFilters.MINIMUM_RED_CARDS) ? Number(params.get(UrlFilters.MINIMUM_RED_CARDS)) : undefined,
            maximumRedCards: params.has(UrlFilters.MAXIMUM_RED_CARDS) ? Number(params.get(UrlFilters.MAXIMUM_RED_CARDS)) : undefined
        });
    }, [search]);
};
