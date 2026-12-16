import React, {useMemo} from "react";
import {SearchFilterState} from "../../../types/SearchFilterState";
import {clubsTitle, constructSearchTitleParts} from "../lib/searchTitleBuilders";
import TitleClubBadges from "../../../components/TitleClubBadges";
import styles from "./SearchTitle.module.css";

interface SearchTitleProps {
    filterState: SearchFilterState;
    compact?: boolean;
}

function ClubClause({label, ids, all, groups}: {label: string; ids: number[]; all?: boolean; groups?: number[][]}) {
    if (!ids.length) return null;
    const description = label + " " + clubsTitle(ids, all, groups);
    return <li className={styles.clubs} aria-label={description} title={description}>
        <TitleClubBadges label={label} clubIds={ids} separator="" operator={all ? "AND" : "OR"} groups={groups}/>
    </li>;
}

const SearchTitle: React.FC<SearchTitleProps> = (
    {
        filterState, compact = false
    }) => {
    const {headline, filters} = useMemo(() => constructSearchTitleParts(filterState), [filterState]);

    return (
        <div className={`${styles.title} ${compact ? styles.compact : ""}`}>
            {compact ? <p className={styles.headline}>{headline}</p> : <h1 className={styles.headline}>{headline}</h1>}
            <ul className={styles.filters} aria-label="Applied filters">
                {filters.map((filter, index) => <li key={`${index}-${filter}`}>{filter}</li>)}
                <ClubClause label="playing for" ids={filterState.clubsPlayedFor}
                    all={filterState.allClubsPlayedFor} groups={filterState.clubsPlayedForGroups}/>
                <ClubClause label="playing against" ids={filterState.clubsPlayedAgainst}
                    all={filterState.allClubsPlayedAgainst} groups={filterState.clubsPlayedAgainstGroups}/>
            </ul>
        </div>
    );
}

export default SearchTitle;
