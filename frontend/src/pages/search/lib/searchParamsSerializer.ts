import {limitUnit} from "./statLimits";
import {SearchFilterState} from "../../../types/SearchFilterState";
import {SortOptions, StatScope} from "../../../types/SearchOptions";
import {UrlFilters} from "../../../types/UrlFilters";

/**
 * Serializes filter state to URL search params (mirror of
 * useSearchFiltersFromUrl). Pure and unit-testable; the caller owns
 * navigation.
 */
export const filterStateToSearchParams = (filterState: SearchFilterState): URLSearchParams => {
    const params = new URLSearchParams();

    const addParam = (key: string, value: unknown) => {
        if (value !== undefined && value !== null) {
            const serialized = value.toString().trim();
            if (serialized !== '') {
                params.append(key, serialized);
            }
        }
    }
    // Pipes separate groups and commas separate members. The mode determines which must all match.
    const addSelection = <T extends number | string>(key: UrlFilters, mode: UrlFilters,
        values: T[], all?: boolean, groups?: T[][]) => {
        if (groups && groups.length > 1) {
            addParam(key, groups.map(group => group.join(',')).join('|'));
            addParam(mode, all ? 'anygroups' : 'groups');
        } else {
            addParam(key, values);
            if (all && values.length > 1) addParam(mode, 'all');
        }
    };
    if (limitUnit(filterState)) addParam(UrlFilters.STAT_PER, filterState.statPer);
    const perSeason = filterState.statScope === StatScope.SEASON;
    addSelection(UrlFilters.SEASONS, UrlFilters.SEASONS_MODE, filterState.seasons,
        !perSeason && filterState.allSeasons, perSeason ? undefined : filterState.seasonsGroups);
    addSelection(UrlFilters.COMPETITIONS, UrlFilters.COMPETITIONS_MODE, filterState.competitions,
        filterState.allCompetitions, filterState.competitionsGroups);
    addSelection(UrlFilters.CLUBS_PLAYED_FOR, UrlFilters.CLUBS_PLAYED_FOR_MODE, filterState.clubsPlayedFor,
        filterState.allClubsPlayedFor, filterState.clubsPlayedForGroups);
    addSelection(UrlFilters.CLUBS_PLAYED_AGAINST, UrlFilters.CLUBS_PLAYED_AGAINST_MODE, filterState.clubsPlayedAgainst,
        filterState.allClubsPlayedAgainst, filterState.clubsPlayedAgainstGroups);
    addParam(UrlFilters.POSITIONS, filterState.positions.join(','));
    addParam(UrlFilters.MINUTE_FROM, filterState.minuteFrom);
    addParam(UrlFilters.MINUTE_TO, filterState.minuteTo);
    addParam(UrlFilters.MINIMUM_AGE, filterState.minAge);
    addParam(UrlFilters.MAXIMUM_AGE, filterState.maxAge);
    addParam(UrlFilters.MINIMUM_HEIGHT, filterState.minHeight);
    addParam(UrlFilters.MAXIMUM_HEIGHT, filterState.maxHeight);
    addParam(UrlFilters.PLAYER_NAMES, filterState.playerNames);
    addParam(UrlFilters.PLAYER_COUNTRIES, filterState.playerCountries.map(country => country.code));
    if (filterState.subsOnly) {
        addParam(UrlFilters.SUBS_ONLY, 1);
        addParam(UrlFilters.EARLIEST_SUB_ON_TIME, filterState.earliestSubOnTime);
        addParam(UrlFilters.LATEST_SUB_ON_TIME, filterState.latestSubOnTime);
    }
    addParam(UrlFilters.PENALTIES, filterState.penalties);
    addParam(UrlFilters.HOME_OR_AWAY, filterState.homeOrAway);
    addParam(UrlFilters.SORT_BY, filterState.sortBy);
    addParam(UrlFilters.SORT_DIRECTION, filterState.statScope === StatScope.GAME ? 'desc' : filterState.sortDirection);
    addParam(UrlFilters.SCOPE, filterState.statScope);
    if (filterState.statScope !== StatScope.GAME) {
        if (filterState.sortBy !== SortOptions.NUMBER_OF_GAMES_WITH) {
            addParam(UrlFilters.MINIMUM_APPEARANCES, filterState.minimumAppearances);
            addParam(UrlFilters.MAXIMUM_APPEARANCES, filterState.maximumAppearances);
        }
        addParam(UrlFilters.MINIMUM_GOALS, filterState.minimumGoals);
        addParam(UrlFilters.MAXIMUM_GOALS, filterState.maximumGoals);
        addParam(UrlFilters.MINIMUM_ASSISTS, filterState.minimumAssists);
        addParam(UrlFilters.MAXIMUM_ASSISTS, filterState.maximumAssists);
        addParam(UrlFilters.MINIMUM_GOALS_AND_ASSISTS, filterState.minimumGoalsAndAssists);
        addParam(UrlFilters.MAXIMUM_GOALS_AND_ASSISTS, filterState.maximumGoalsAndAssists);
    }

    if (filterState.statScope !== StatScope.GAME) {
        addParam(UrlFilters.MINIMUM_YELLOW_CARDS, filterState.minimumYellowCards);
        addParam(UrlFilters.MAXIMUM_YELLOW_CARDS, filterState.maximumYellowCards);
        addParam(UrlFilters.MINIMUM_RED_CARDS, filterState.minimumRedCards);
        addParam(UrlFilters.MAXIMUM_RED_CARDS, filterState.maximumRedCards);
    }
    return params;
};
