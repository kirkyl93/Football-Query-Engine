import {Country} from "../data/Countries";
import {HomeOrAwayOptions, PenaltyOptions, SortOptions, StatScope} from "./SearchOptions";

export type StatDimension = 'clubspf' | 'clubspa' | 'comps' | 'seasons';

export interface SearchFilterState {
    statPer?: StatDimension;
    seasonsGroups?: number[][];
    competitionsGroups?: string[][];
    clubsPlayedForGroups?: number[][];
    clubsPlayedAgainstGroups?: number[][];
    // All flags apply within each group. Requiring every member makes the groups alternatives.
    allSeasons?: boolean;
    allCompetitions?: boolean;
    allClubsPlayedFor?: boolean;
    allClubsPlayedAgainst?: boolean;
    seasons: number[];
    competitions: string[];
    positions: string[];
    minuteFrom?: number;
    minuteTo?: number;
    minAge?: number;
    maxAge?: number;
    minHeight?: number;
    maxHeight?: number;
    playerNames: string[];
    playerCountries: Country[];
    clubsPlayedFor: number[];
    clubsPlayedAgainst: number[];
    subsOnly: boolean;
    earliestSubOnTime?: number;
    latestSubOnTime?: number;
    penalties: PenaltyOptions;
    homeOrAway: HomeOrAwayOptions;
    statScope: StatScope;
    sortBy: SortOptions;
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