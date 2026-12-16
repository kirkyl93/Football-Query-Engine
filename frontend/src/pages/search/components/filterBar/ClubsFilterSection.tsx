import {MatchToggle, type MatchOptions, type PickerProps} from "./MatchToggle";
import React from "react";
import {useClubAutocomplete} from "../../hooks/useClubAutocomplete";
import styles from "./MatchToggle.module.css";
import {getClubName} from "../../../../lib/ClubDirectory";
import FilterSection from "../../../../components/FilterSection";
import {clubsSummary} from "../../lib/filterSummaries";
import shared from '../../../../styles/shared.module.css';

interface ClubsFilterSectionProps {
    matchFor: MatchOptions<number>;
    matchAgainst: MatchOptions<number>;
}

const badgeUrl = (clubId: number) =>
    "https://tmssl.akamaized.net/images/wappen/head/" + clubId + ".png";

function ClubPicker({label, values, onChange}: PickerProps<number>) {
    const autocomplete = useClubAutocomplete();
    const choices = autocomplete.suggestions.filter(club => !values.includes(club.club_id));
    return <div className={shared["player-name-and-club-dropdown-content"]}>
        <input type="text" placeholder={label} aria-label={label} value={autocomplete.query}
            onChange={event => autocomplete.setQuery(event.target.value)}/>
        {autocomplete.isDropdownVisible && choices.length > 0 && (
            <ul className={shared["suggestions-dropdown"]}>
                {choices.map(club => <li key={club.club_id}>
                    <button type="button" className={shared["suggestion-item"] + " " + styles.suggestion}
                        onClick={() => {
                            autocomplete.clear();
                            onChange([...values, club.club_id]);
                        }}>
                        <img alt="" src={badgeUrl(club.club_id)}/>
                        {club.name}
                    </button>
                </li>)}
            </ul>
        )}
        <div className={shared["club-names-list"]}>
            {values.map(id => <span key={id} className={shared["club-name-item"]}>
                <img alt="" src={badgeUrl(id)}/>
                {getClubName(id)}
                <button type="button" aria-label={"Remove " + getClubName(id)}
                    onClick={() => onChange(values.filter(value => value !== id))}>×</button>
            </span>)}
        </div>
    </div>;
}

function ClubFilter({label, match}: {label: string; match: MatchOptions<number>}) {
    return <>
        {match.groups ? <strong>{label}</strong> :
            <ClubPicker label={label} values={match.values} onChange={values => match.onChange(values, match.all)}/>}
        <MatchToggle label={label.toLowerCase()} match={match} picker={props => <ClubPicker {...props}/>}/>
    </>;
}

function modeSummary(match: MatchOptions<number>) {
    const mode = match.groups ? (match.all ? "any of " : "all ") + match.groups.length + " groups" :
        (match.all ? "all" : "any") + " (" + match.values.length + ")";
    return match.limits?.active ? mode + " · per " + match.limits.unit : mode;
}

const ClubsFilterSection: React.FC<ClubsFilterSectionProps> = ({matchFor, matchAgainst}) => {
    const clubsPlayedFor = matchFor.values;
    const clubsPlayedAgainst = matchAgainst.values;
    const totalClubs = clubsPlayedFor.length + clubsPlayedAgainst.length;
    const clubBadges = (clubIds: number[], keyPrefix: string, title: string) => (
        <span className={shared['summary-inline']}>
            <span>{title}:</span>
            {clubIds.map((clubId) => (
                <img
                    key={`${keyPrefix}-${clubId}`}
                    className={shared['club-badge']}
                    alt={getClubName(clubId)}
                    title={`${title}: ${getClubName(clubId)}`}
                    src={badgeUrl(clubId)}
                />
            ))}
        </span>
    );
    // Stack the two modes so neither gets clipped in a narrow drawer.
    const clubSummary = matchFor.groups || matchAgainst.groups || matchFor.all || matchAgainst.all ? (
        <>
            {clubsPlayedFor.length > 0 && <span>For {modeSummary(matchFor)}</span>}
            {clubsPlayedFor.length > 0 && clubsPlayedAgainst.length > 0 && <br/>}
            {clubsPlayedAgainst.length > 0 && <span>Against {modeSummary(matchAgainst)}</span>}
        </>
    ) : totalClubs === 0 || totalClubs > 4 ? clubsSummary(clubsPlayedFor, clubsPlayedAgainst) : (
        <>
            {clubsPlayedFor.length > 0 && clubBadges(clubsPlayedFor, "for", "For")}
            {clubsPlayedAgainst.length > 0 && clubBadges(clubsPlayedAgainst, "against", "Against")}
        </>
    );
    return (
        <FilterSection title="CLUBS" summary={clubSummary}>
            <ClubFilter label="Clubs played for" match={matchFor}/>
            <ClubFilter label="Clubs played against" match={matchAgainst}/>
        </FilterSection>
    );
};

export default ClubsFilterSection;
