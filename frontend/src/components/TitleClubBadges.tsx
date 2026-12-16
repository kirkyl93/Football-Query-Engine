import React from "react";
import {getClubName} from "../lib/ClubDirectory";
import shared from "../styles/shared.module.css";

interface TitleClubBadgesProps {
    label: string;
    clubIds: number[];
    separator?: string;
    operator?: "AND" | "OR";
    groups?: number[][];
}

/**
 * Shared club-badge strip for page titles (search + player appearances).
 * Owns its ", label: " separator so clause spacing is never caller-owned.
 * Search titles can show operators and grouped alternatives.
 */
const TitleClubBadges: React.FC<TitleClubBadgesProps> = ({label, clubIds, separator = ", ", operator, groups}) => {
    if (!clubIds.length) return null;

    function badges(ids: number[], join?: "AND" | "OR") {
        if (ids.length > 10) {
            const prefix = join === "AND" ? "all " : join === "OR" ? "any of " : "";
            return <span style={{marginLeft: 5}}>{prefix}{ids.length} clubs selected</span>;
        }
        return ids.map((id, index) => (
            <React.Fragment key={id}>
                {index > 0 && join && <span> {join} </span>}
                <img className={shared['title-badge']}
                    src={"https://tmssl.akamaized.net/images/wappen/head/" + encodeURIComponent(id) + ".png"}
                    alt={getClubName(id)} title={getClubName(id)}
                    width={20} height={20} loading="lazy" decoding="async"/>
            </React.Fragment>
        ));
    }

    return <>
        <span>{separator}{label}:</span>
        {groups?.length ? groups.map((group, index) => (
            <React.Fragment key={index}>
                {index > 0 && <span>{operator === "AND" ? " OR " : " AND "}</span>}
                <span>{group.length > 1 && "("}{badges(group, operator)}{group.length > 1 && ")"}</span>
            </React.Fragment>
        )) : badges(clubIds, operator)}
    </>;
};

export default TitleClubBadges;
