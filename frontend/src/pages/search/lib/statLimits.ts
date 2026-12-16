import type {SearchFilterState, StatDimension} from "../../../types/SearchFilterState";
import {numberOfGamesOrSeasonsSortOptions, StatScope} from "../../../types/SearchOptions";

export function limitUnit(state: SearchFilterState, dimension = state.statPer): string | undefined {
    if (state.statScope === StatScope.GAME || numberOfGamesOrSeasonsSortOptions.includes(state.sortBy)) return;
    function unit(name: string, values: unknown[], all?: boolean, groups?: unknown[][]) {
        if (groups && groups.length > 1) return all ? name : name + " group";
        return all && values.length > 1 ? name : undefined;
    }
    switch (dimension) {
        case "clubspf": return unit("club", state.clubsPlayedFor, state.allClubsPlayedFor, state.clubsPlayedForGroups);
        case "clubspa": return unit("opponent", state.clubsPlayedAgainst, state.allClubsPlayedAgainst, state.clubsPlayedAgainstGroups);
        case "comps": return unit("competition", state.competitions, state.allCompetitions, state.competitionsGroups);
        case "seasons": return state.statScope === StatScope.SEASON ? undefined :
            unit("season", state.seasons, state.allSeasons, state.seasonsGroups);
    }
}

// Drop stale settings after a mode change, removal, reset or an incompatible URL.
export function normalizeLimits(state: SearchFilterState): SearchFilterState {
    return state.statPer && !limitUnit(state) ? {...state, statPer: undefined} : state;
}

export function parseStatDimension(value: string | null): StatDimension | undefined {
    if (value === "clubspf" || value === "clubspa" || value === "comps" || value === "seasons") return value;
}
