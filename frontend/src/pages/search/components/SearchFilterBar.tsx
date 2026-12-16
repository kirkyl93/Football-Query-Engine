import {nextSortSelection} from "../lib/columnSort";
import React, {useEffect, useState} from 'react';
import styles from './SearchFilterBar.module.css';
import shared from "../../../styles/shared.module.css";
import {countries, Country} from "../../../data/Countries";
import {
    gameOnlySortOptions,
    HomeOrAwayOptions,
    PenaltyOptions,
    SortOptions,
    StatScope
} from "../../../types/SearchOptions";
import {limitUnit, normalizeLimits} from "../lib/statLimits";
import {SearchFilterState, StatDimension} from "../../../types/SearchFilterState";
import {ages, heights, homeOrAwayOptions, minutes, penaltyOptions} from "../lib/searchFilterOptions";
import {createDefaultSearchFilterState} from "../lib/defaultSearchFilter";
import {validateSearchFilters} from "../lib/searchFilterValidation";
import {parseOptionalNumber, toggleArrayValue} from "../../../lib/filterStateUtils";
import type {MatchOptions} from "./filterBar/MatchToggle";
import SeasonFilterSection from "./filterBar/SeasonFilterSection";
import CompetitionFilterSection from "./filterBar/CompetitionFilterSection";
import PositionFilterSection from "./filterBar/PositionFilterSection";
import MinMaxSelectSection from "./filterBar/MinMaxSelectSection";
import PlayerNameFilterSection from "./filterBar/PlayerNameFilterSection";
import PlayerCountryFilterSection from "./filterBar/PlayerCountryFilterSection";
import ClubsFilterSection from "./filterBar/ClubsFilterSection";
import SubstitutesFilterSection from "./filterBar/SubstitutesFilterSection";
import RadioGroupSection from "../../../components/RadioGroupSection";
import SortByFilterSection from "./filterBar/SortByFilterSection";

interface SearchFilterBarProps {
    isOpen: boolean;
    filterState: SearchFilterState;
    onFilterChange: (filterState: SearchFilterState) => void;
    onClose: () => void;
}

const SearchFilterBar: React.FC<SearchFilterBarProps> = (
    {
        isOpen,
        filterState,
        onFilterChange,
        onClose,
    }) => {
    const [localFilterState, setWorkingState] = useState<SearchFilterState>(filterState);
    const setLocalFilterState = (change: React.SetStateAction<SearchFilterState>) =>
        setWorkingState(previous => normalizeLimits(typeof change === "function" ? change(previous) : change));
    const [newCountry, setNewCountry] = useState<string>("");
    const [filteredCountries, setFilteredCountries] = useState<Country[]>([]);
    const [newPlayerName, setNewPlayerName] = useState<string>("");

    // Refresh the working copy whenever the drawer opens, so sorts (or
    // anything else) applied elsewhere — e.g. table headers — show up.
    // Deliberately keyed on opening only, so in-progress edits are kept.
    useEffect(() => {
        if (isOpen) {
            setLocalFilterState(filterState);
        }
    }, [isOpen]);

    const resetFilters = () => {
        setLocalFilterState(createDefaultSearchFilterState());
        setNewPlayerName("");
    };

    const setField = <K extends keyof SearchFilterState>(key: K, value: SearchFilterState[K]) => {
        setLocalFilterState(prevState => ({...prevState, [key]: value}));
    };

    function matchOptions<T extends number | string>(
        dimension: StatDimension, values: T[], all: boolean | undefined, groups: T[][] | undefined,
        change: (values: T[], all: boolean, groups?: T[][]) => Partial<SearchFilterState>,
    ): MatchOptions<T> {
        const unit = limitUnit(localFilterState, dimension);
        return {
            limits: unit ? {
                unit,
                active: localFilterState.statPer === dimension,
                current: limitUnit(localFilterState),
                onChange: enabled => setField("statPer", enabled ? dimension : undefined),
            } : undefined,
            values, all: !!all && (!!groups || values.length > 1), groups,
            onChange: (next, every, grouped) => setLocalFilterState(previous => ({
                ...previous, ...change(next, every && (!!grouped || next.length > 1), grouped),
            })),
        };
    }

    const updateField = <K extends keyof SearchFilterState>(
        key: K,
        updater: (current: SearchFilterState[K]) => SearchFilterState[K],
    ) => {
        setLocalFilterState(prevState => ({...prevState, [key]: updater(prevState[key])}));
    };

    const handlePlayerCountryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setNewCountry(value);
        if (value.length > 0) {
            setFilteredCountries(
                countries.filter((country) =>
                    country.name.toLowerCase().startsWith(value.toLowerCase())
                )
            );
        } else {
            setFilteredCountries([]);
        }
    };

    const handlePlayerCountryClick = (country: Country) => {
        setNewCountry("");
        setFilteredCountries([]);

        if (!localFilterState.playerCountries?.some((n) => n.name === country.name)) {
            setLocalFilterState((prevState) => ({
                ...prevState,
                playerCountries: [...(prevState.playerCountries || []), country],
            }));
        }
    };


    const handleRemovePlayerCountry = (countryName: string) => {
        setLocalFilterState((prevState) => ({
            ...prevState,
            playerCountries: prevState.playerCountries.filter(
                (n) => n.name !== countryName
            ),
        }));
    };


    const handleRemovePlayerName = (nameToRemove: string) => {
        setLocalFilterState(prevState => ({
            ...prevState,
            playerNames: prevState.playerNames.filter(name => name !== nameToRemove)
        }));
    }

    const handleAddPlayerName = () => {
        if (newPlayerName.trim() && !localFilterState.playerNames.includes(newPlayerName.trim())) {
            setLocalFilterState(prevState => ({
                ...prevState,
                playerNames: [...prevState.playerNames, newPlayerName.trim()]
            }));
        }
        setNewPlayerName("");
    }

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            handleAddPlayerName();
            e.preventDefault();
        }
    }

    const handleStatScopeChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const statScope = event.target.value as StatScope;
        setLocalFilterState(previous => {
            const invalid = statScope === StatScope.GAME ? !gameOnlySortOptions.includes(previous.sortBy)
                : statScope === StatScope.SEASON && previous.sortBy === SortOptions.NUMBER_OF_SEASONS_WITH;
            return {...previous, statScope,
                allSeasons: statScope === StatScope.SEASON ? false : previous.allSeasons,
                seasonsGroups: statScope === StatScope.SEASON ? undefined : previous.seasonsGroups,
                sortBy: invalid ? SortOptions.GOALS : previous.sortBy,
                sortDirection: statScope === StatScope.GAME ? 'desc' : invalid || previous.statScope === StatScope.GAME ? undefined : previous.sortDirection};
        });
    };

    const handleSortSelection = (sortBy: SortOptions) => {
        setLocalFilterState(previous => ({...previous, ...nextSortSelection(previous, sortBy)}));
    };

    const applyFilters = () => {
        if (filtersValidated()) {
            onFilterChange(localFilterState);
            onClose();
        }
    };

    const filtersValidated = () => {
        const errors = validateSearchFilters(localFilterState);
        if (errors.length > 0) {
            alert(errors[0]);
            return false;
        }
        return true;
    }

    return (
        <div className={`${styles['filter-drawer']} ${isOpen ? styles['open'] : ''}`}>
            <div className={shared['filter-header']}>
                <div className={shared['filter-title']}><h2>Filter & Sort</h2></div>
                <div className={shared['filter-actions']}>
                    <button className={shared['reset-button']} onClick={resetFilters}>Reset</button>
                    <button className={shared['close-button']} onClick={onClose}>&#10006;</button>
                </div>
            </div>

            <div className={shared['filter-drawer-content']}>
                <SeasonFilterSection
                    match={localFilterState.statScope === StatScope.SEASON ? undefined : matchOptions(
                        "seasons", localFilterState.seasons, localFilterState.allSeasons, localFilterState.seasonsGroups,
                        (seasons, allSeasons, seasonsGroups) => ({seasons, allSeasons, seasonsGroups}))}
                    selectedSeasons={localFilterState.seasons}
                    onSeasonChange={seasons => setField('seasons', seasons)}
                />
                <CompetitionFilterSection
                    match={matchOptions(
                        "comps", localFilterState.competitions, localFilterState.allCompetitions, localFilterState.competitionsGroups,
                        (competitions, allCompetitions, competitionsGroups) => ({competitions, allCompetitions, competitionsGroups}))}
                    selectedCompetitions={localFilterState.competitions}
                    onCompetitionChange={(e) => updateField('competitions', competitions => toggleArrayValue(competitions, e.target.value))}
                />
                <PositionFilterSection
                    selectedPositions={localFilterState.positions}
                    onPositionChange={(e) => updateField('positions', positions => toggleArrayValue(positions, e.target.value))}
                />
                <MinMaxSelectSection
                    title="MINUTES"
                    summaryUnit="'"
                    options={minutes}
                    minLabel="Played from:"
                    maxLabel="Played to:"
                    minValue={localFilterState.minuteFrom}
                    maxValue={localFilterState.minuteTo}
                    onMinChange={(e) => setField('minuteFrom', parseOptionalNumber(e.target.value))}
                    onMaxChange={(e) => setField('minuteTo', parseOptionalNumber(e.target.value))}
                />
                <MinMaxSelectSection
                    title="AGE"
                    description="Age on the match date, not current age. Older players can appear for performances within this age range."
                    options={ages}
                    minLabel="Min age:"
                    maxLabel="Max age:"
                    minValue={localFilterState.minAge}
                    maxValue={localFilterState.maxAge}
                    onMinChange={(e) => setField('minAge', parseOptionalNumber(e.target.value))}
                    onMaxChange={(e) => setField('maxAge', parseOptionalNumber(e.target.value))}
                />
                <MinMaxSelectSection
                    title="HEIGHT"
                    summaryUnit="cm"
                    options={heights}
                    minLabel="Min height (cms):"
                    maxLabel="Max height (cms):"
                    minValue={localFilterState.minHeight}
                    maxValue={localFilterState.maxHeight}
                    onMinChange={(e) => setField('minHeight', parseOptionalNumber(e.target.value))}
                    onMaxChange={(e) => setField('maxHeight', parseOptionalNumber(e.target.value))}
                />
                <PlayerNameFilterSection
                    playerNames={localFilterState.playerNames}
                    inputValue={newPlayerName}
                    onInputChange={(e) => setNewPlayerName(e.target.value)}
                    onKeyDown={handleKeyDown}
                    onRemovePlayerName={handleRemovePlayerName}
                />
                <PlayerCountryFilterSection
                    selectedCountries={localFilterState.playerCountries}
                    query={newCountry}
                    filteredCountries={filteredCountries}
                    onQueryChange={handlePlayerCountryChange}
                    onSelectCountry={handlePlayerCountryClick}
                    onRemoveCountry={handleRemovePlayerCountry}
                />
                <ClubsFilterSection
                    matchFor={matchOptions(
                        "clubspf", localFilterState.clubsPlayedFor, localFilterState.allClubsPlayedFor, localFilterState.clubsPlayedForGroups,
                        (clubsPlayedFor, allClubsPlayedFor, clubsPlayedForGroups) => ({clubsPlayedFor, allClubsPlayedFor, clubsPlayedForGroups}))}
                    matchAgainst={matchOptions(
                        "clubspa", localFilterState.clubsPlayedAgainst, localFilterState.allClubsPlayedAgainst, localFilterState.clubsPlayedAgainstGroups,
                        (clubsPlayedAgainst, allClubsPlayedAgainst, clubsPlayedAgainstGroups) => ({clubsPlayedAgainst, allClubsPlayedAgainst, clubsPlayedAgainstGroups}))}
                />
                <SubstitutesFilterSection
                    subsOnly={localFilterState.subsOnly}
                    earliestSubOnTime={localFilterState.earliestSubOnTime}
                    latestSubOnTime={localFilterState.latestSubOnTime}
                    onSubsOnlyChange={() => updateField('subsOnly', subsOnly => !subsOnly)}
                    onEarliestSubOnTimeChange={(e) => setField('earliestSubOnTime', parseOptionalNumber(e.target.value))}
                    onLatestSubOnTimeChange={(e) => setField('latestSubOnTime', parseOptionalNumber(e.target.value))}
                />
                <RadioGroupSection
                    title="PENALTIES"
                    options={penaltyOptions}
                    selectedId={localFilterState.penalties}
                    defaultId={PenaltyOptions.INCLUDE_PENALTIES}
                    showDefaultSummary
                    onChange={(e) => setField('penalties', e.target.value as PenaltyOptions)}
                />
                <RadioGroupSection
                    title="HOME OR AWAY"
                    options={homeOrAwayOptions}
                    selectedId={localFilterState.homeOrAway}
                    defaultId={HomeOrAwayOptions.EITHER}
                    showDefaultSummary
                    onChange={(e) => setField('homeOrAway', e.target.value as HomeOrAwayOptions)}
                />
                <SortByFilterSection
                    filterState={localFilterState}
                    onStatScopeChange={handleStatScopeChange}
                    onSortSelection={handleSortSelection}
                    onMaximumAppearanceChange={(e) => setField('maximumAppearances', e.target.value === '' ? undefined : Number(e.target.value))}
                    onMinimumAppearanceChange={(e) => setField('minimumAppearances', e.target.value === '' ? undefined : Number(e.target.value))}
                    onMinimumGoalsChange={(e) => setField('minimumGoals', parseOptionalNumber(e.target.value))}
                    onMaximumGoalsChange={(e) => setField('maximumGoals', parseOptionalNumber(e.target.value))}
                    onMinimumAssistsChange={(e) => setField('minimumAssists', parseOptionalNumber(e.target.value))}
                    onMaximumAssistsChange={(e) => setField('maximumAssists', parseOptionalNumber(e.target.value))}
                    onMinimumGoalsAndAssistsChange={(e) => setField('minimumGoalsAndAssists', parseOptionalNumber(e.target.value))}
                    onMinimumYellowCardsChange={(e) => setField('minimumYellowCards', parseOptionalNumber(e.target.value))}
                    onMaximumYellowCardsChange={(e) => setField('maximumYellowCards', parseOptionalNumber(e.target.value))}
                    onMinimumRedCardsChange={(e) => setField('minimumRedCards', parseOptionalNumber(e.target.value))}
                    onMaximumRedCardsChange={(e) => setField('maximumRedCards', parseOptionalNumber(e.target.value))}
                    onMaximumGoalsAndAssistsChange={(e) => setField('maximumGoalsAndAssists', parseOptionalNumber(e.target.value))}
                />
            </div>

            <button className={shared['apply-button']} onClick={applyFilters}>APPLY</button>
        </div>
    );
};

export default SearchFilterBar;
