import {countries} from "../data/Countries";
import {API_BASE_URL} from "../config";
import {Club} from "../types/Club";
import {SearchFilterState, StatDimension} from "../types/SearchFilterState";
import {HomeOrAwayOptions, PenaltyOptions, SortOptions, StatScope} from "../types/SearchOptions";

/** Mirrors the backend FilterProposal JSON contract. */
export interface NaturalLanguageFilterProposal {
    seasonsGroups?: number[][];
    competitionsGroups?: string[][];
    clubsPlayedForGroups?: string[][];
    clubsPlayedAgainstGroups?: string[][];
    allSeasons?: boolean;
    allCompetitions?: boolean;
    allClubsPlayedFor?: boolean;
    allClubsPlayedAgainst?: boolean;
    seasons?: number[];
    competitions?: string[];
    positions?: string[];
    minuteFrom?: number;
    minuteTo?: number;
    minAge?: number;
    maxAge?: number;
    minHeight?: number;
    maxHeight?: number;
    playerNames?: string[];
    clubsPlayedFor?: string[];
    clubsPlayedAgainst?: string[];
    subsOnly?: boolean;
    earliestSubOnTime?: number;
    latestSubOnTime?: number;
    countries?: string[];
    penalties?: PenaltyOptions;
    homeOrAway?: HomeOrAwayOptions;
    statPer?: StatDimension;
    statScope?: StatScope;
    sortBy?: SortOptions;
    sortDirection?: 'asc' | 'desc';
    minimumAppearances?: number;
    maximumAppearances?: number;
    minimumGoals?: number;
    maximumGoals?: number;
    minimumAssists?: number;
    maximumAssists?: number;
    minimumGoalsAndAssists?: number;
    maximumGoalsAndAssists?: number;
    minimumYellowCards?: number;
    maximumYellowCards?: number;
    minimumRedCards?: number;
    maximumRedCards?: number;
}

export interface NaturalLanguageSearchResponse {
    summary: string;
    errorCode: string | null;
    filters: NaturalLanguageFilterProposal;
}

interface NaturalLanguageSearchError {
    error?: string;
    message?: string;
}

/** Calls POST /natural-language-search. Pass a signal to cancel an in-flight request. */
export async function translateNaturalLanguageSearch(
    query: string,
    signal?: AbortSignal,
): Promise<NaturalLanguageSearchResponse> {
    const normalizedQuery = query.trim();
    if (!normalizedQuery) throw new Error("Enter a search query.");
    if (normalizedQuery.length > 500) throw new Error("Search queries must be 500 characters or fewer.");

    const response = await fetch(`${API_BASE_URL}/natural-language-search`, {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({query: normalizedQuery}),
        signal,
    });

    if (!response.ok) {
        const body = await response.json().catch(() => null) as NaturalLanguageSearchError | null;
        throw new Error(body?.message || body?.error || `Search translation failed (${response.status}).`);
    }

    return await response.json() as Promise<NaturalLanguageSearchResponse>;
}

/**
 * Maps the backend's sparse proposal to the existing search state. Do not use
 * createDefaultSearchFilterState here: it intentionally preselects PL/2025.
 */
export async function naturalLanguageFiltersToSearchState(
    proposal: NaturalLanguageFilterProposal,
    signal?: AbortSignal,
): Promise<SearchFilterState> {
    async function resolveSelection(names?: string[], groups?: string[][], requireEvery = false) {
        if (!groups) return {values: await resolveClubNames(names, signal, requireEvery)};
        const resolved = await Promise.all(groups.map(group => resolveClubNames(group, signal, requireEvery)));
        if (resolved.some(group => !group.length)) {
            throw new Error("Couldn't identify a club in one of the groups. Try using full club names.");
        }
        return {values: [...new Set(resolved.flat())], groups: resolved};
    }
    const [playedFor, playedAgainst] = await Promise.all([
        resolveSelection(proposal.clubsPlayedFor, proposal.clubsPlayedForGroups, proposal.allClubsPlayedFor),
        resolveSelection(proposal.clubsPlayedAgainst, proposal.clubsPlayedAgainstGroups, proposal.allClubsPlayedAgainst),
    ]);
    const countryCodes = new Set((proposal.countries ?? []).map(code => code.trim().toLowerCase()));
    return {
        allSeasons: proposal.allSeasons,
        allCompetitions: proposal.allCompetitions,
        allClubsPlayedFor: proposal.allClubsPlayedFor,
        allClubsPlayedAgainst: proposal.allClubsPlayedAgainst,
        seasons: proposal.seasonsGroups?.flat() ?? proposal.seasons ?? [],
        seasonsGroups: proposal.seasonsGroups,
        competitions: proposal.competitionsGroups?.flat() ?? proposal.competitions ?? [],
        competitionsGroups: proposal.competitionsGroups,
        positions: proposal.positions ?? [],
        minuteFrom: proposal.minuteFrom,
        minuteTo: proposal.minuteTo,
        minAge: proposal.minAge,
        maxAge: proposal.maxAge,
        minHeight: proposal.minHeight,
        maxHeight: proposal.maxHeight,
        playerNames: proposal.playerNames ?? [],
        playerCountries: countries.filter(country => countryCodes.has(country.code.toLowerCase())),
        clubsPlayedFor: playedFor.values,
        clubsPlayedForGroups: playedFor.groups,
        clubsPlayedAgainst: playedAgainst.values,
        clubsPlayedAgainstGroups: playedAgainst.groups,
        subsOnly: proposal.subsOnly ?? false,
        earliestSubOnTime: proposal.subsOnly ? proposal.earliestSubOnTime : undefined,
        latestSubOnTime: proposal.subsOnly ? proposal.latestSubOnTime : undefined,
        penalties: proposal.penalties ?? PenaltyOptions.INCLUDE_PENALTIES,
        homeOrAway: proposal.homeOrAway ?? HomeOrAwayOptions.EITHER,
        statPer: proposal.statPer,
        statScope: proposal.statScope ?? StatScope.OVERALL,
        sortBy: proposal.sortBy ?? SortOptions.GOALS,
        minimumAppearances: proposal.minimumAppearances,
        maximumAppearances: proposal.maximumAppearances,
        sortDirection: proposal.sortDirection,
        minimumGoals: proposal.minimumGoals,
        maximumGoals: proposal.maximumGoals,
        minimumAssists: proposal.minimumAssists,
        maximumAssists: proposal.maximumAssists,
        minimumGoalsAndAssists: proposal.minimumGoalsAndAssists,
        maximumGoalsAndAssists: proposal.maximumGoalsAndAssists,
        minimumYellowCards: proposal.minimumYellowCards,
        maximumYellowCards: proposal.maximumYellowCards,
        minimumRedCards: proposal.minimumRedCards,
        maximumRedCards: proposal.maximumRedCards,
    };
}

async function resolveClubNames(names: string[] = [], signal?: AbortSignal, requireEvery = false): Promise<number[]> {
    const ids = await Promise.all(names.map(async name => {
        const searchName = name.trim().split(/\s+/).filter(word => !/^f\.?c\.?$/i.test(word)).join(" ");
        if (!searchName) {
            console.warn("Dropping unrecognised club in search translation:", name.slice(0, 100));
            return null;
        }
        const params = new URLSearchParams({search_name: searchName, limit: "1"});
        const response = await fetch(`${API_BASE_URL}/clubs?${params}`, {signal});
        if (!response.ok) {
            throw new Error(`Club lookup failed (${response.status}). Please try again.`);
        }
        // The endpoint prioritises GB1/ES1/IT1/FR1, then stadium capacity.
        const matches = await response.json() as Club[];
        if (matches.length === 0) {
            console.warn("Dropping unrecognised club in search translation:", name.slice(0, 100));
            return null;
        }
        return matches[0].club_id;
    }));
    if (requireEvery && ids.includes(null)) {
        throw new Error("Couldn't identify every required club. Try using full club names.");
    }
    return [...new Set(ids.filter((id): id is number => id !== null))];
}

/** Returns a rejection message, or null when usable. */
export function getNaturalLanguageSearchIssue(response: NaturalLanguageSearchResponse): string | null {
    if (response.errorCode) return response.summary;
    return null;
}
