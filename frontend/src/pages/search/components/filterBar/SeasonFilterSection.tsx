import {useRef} from "react";
import {matchSummary, MatchToggle, type MatchOptions} from "./MatchToggle";
import {formatSeason} from "../../../../lib/DateUtils";
import {toggleArrayValue} from "../../../../lib/filterStateUtils";
import {seasons} from "../../lib/searchFilterOptions";
import FilterSection from "../../../../components/FilterSection";
import {seasonSummary} from "../../lib/filterSummaries";
import shared from "../../../../styles/shared.module.css";

interface SeasonGridProps {
    values: number[];
    onChange: (values: number[]) => void;
}

function SeasonGrid({values, onChange}: SeasonGridProps) {
    // Keep the anchor local to this grid. Changing groups or resetting the
    // selection externally must not extend a range from an earlier selection.
    const anchor = useRef<{season: number; selection: number[]} | null>(null);

    function toggle(season: number, shift: boolean) {
        const start = anchor.current;
        let next: number[];
        if (shift && start?.selection === values) {
            const low = Math.min(start.season, season);
            const high = Math.max(start.season, season);
            const range = seasons.filter(year => year >= low && year <= high);
            next = values.includes(start.season)
                ? [...new Set([...values, ...range])]
                : values.filter(year => year < low || year > high);
        } else {
            next = toggleArrayValue(values, season);
        }
        anchor.current = {season, selection: next};
        onChange(next);
    }

    return (
        <div className={shared["season-group"]}>
            {seasons.map(season => (
                <label className={shared["season-checkbox-label"]} key={season}>
                    <input
                        type="checkbox"
                        value={season}
                        checked={values.includes(season)}
                        onChange={event => toggle(season, event.nativeEvent instanceof MouseEvent && event.nativeEvent.shiftKey)}
                        className={shared["season-checkbox-input"]}
                    />
                    <span>{formatSeason(season)}</span>
                </label>
            ))}
        </div>
    );
}

interface SeasonFilterSectionProps {
    match?: MatchOptions<number>;
    selectedSeasons: number[];
    onSeasonChange: (seasons: number[]) => void;
}

export default function SeasonFilterSection({match, selectedSeasons, onSeasonChange}: SeasonFilterSectionProps) {
    return (
        <FilterSection title="SEASONS" summary={matchSummary(match, seasonSummary(selectedSeasons))}>
            <p className={shared["filter-description"]}>Click a season, then Shift-click another to select a range.</p>
            <MatchToggle label="seasons" match={match} picker={props => <SeasonGrid {...props}/>}/>
            {!match?.groups && <SeasonGrid values={selectedSeasons} onChange={onSeasonChange}/>}
        </FilterSection>
    );
}
