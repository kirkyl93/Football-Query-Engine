//! Qualify players (or player-seasons) separately from the displayed totals.
//! Only the qualifying step can expand an appearance into overlapping groups.
use super::{
    models::{MatchRule, ProcessedSearchParams, SortOption, StatScope, StatThresholds},
    player_query_builder::{
        AggregateFilterMethods, PlayerFilterMethods, PlayerMinuteFilterMethods, TotalsKind,
        add_rule, get_goals_calculation,
    },
};
use crate::competitions::Competition;
use sqlx::{Postgres, QueryBuilder};

enum Dimension {
    Club(MatchRule<i32>),
    Opponent(MatchRule<i32>),
    Season(MatchRule<i32>),
    Competition(MatchRule<Competition>),
}

pub(super) struct IndividualLimits {
    dimension: Dimension,
    thresholds: StatThresholds,
}

impl IndividualLimits {
    // Consume just the chosen rule and its thresholds. The final query still
    // applies every other match rule, without testing combined totals again.
    pub(super) fn take(params: &mut ProcessedSearchParams) -> Option<Self> {
        if params.thresholds == StatThresholds::default()
            || params.scope == StatScope::Game
            || matches!(
                params.sort,
                SortOption::NumberOfGamesWith | SortOption::NumberOfSeasonsWith
            )
        {
            return None;
        }
        let required = &mut params.required;
        let dimension = match params.stat_per.as_deref()? {
            "clubspf" => Dimension::Club(required.clubs.take()?),
            "clubspa" => Dimension::Opponent(required.opponents.take()?),
            "seasons" => Dimension::Season(required.seasons.take()?),
            "comps" => Dimension::Competition(required.competitions.take()?),
            _ => return None,
        };
        Some(Self {
            dimension,
            thresholds: std::mem::take(&mut params.thresholds),
        })
    }

    pub(super) fn prepare_rows(
        self,
        query: &mut QueryBuilder<Postgres>,
        params: &ProcessedSearchParams,
    ) {
        if params.has_minute_filter() {
            query.construct_appearances_table_using_minute_filters(params)
                .push(", filtered AS (SELECT * FROM games_minute_appearance_filter WHERE appearances > 0)");
        } else {
            query.push("WITH filtered AS (
                SELECT a.player_id, a.player_name, p.image_url, p.country_of_citizenship, p.sub_position,
                    c.club_id, a.game_id, g.season, a.competition_id,
                    CASE WHEN c.club_id = g.home_club_id THEN g.away_club_id ELSE g.home_club_id END AS opponent_id,
                    a.goals, a.penalty_goals, a.assists, a.minutes_played, a.yellow_cards,
                    a.red_cards + CASE WHEN a.yellow_cards >= 2 THEN 1 ELSE 0 END AS red_cards,
                    CASE WHEN a.played_from_minute > 0 THEN 1 ELSE 0 END AS substitute_appearances
                FROM appearances_enhanced a
                JOIN clubs c ON c.club_id = a.player_club_id
                JOIN players p ON p.player_id = a.player_id
                JOIN games g ON g.game_id = a.game_id
                WHERE TRUE").add_player_filters(params).push(")");
        }
        let season = params.scope == StatScope::Season;
        let goals = get_goals_calculation(&params.penalty, TotalsKind::PerSeason);
        let mut qualify = |column, rule| {
            qualify_units(
                query,
                season,
                goals,
                &self.thresholds,
                column,
                rule,
                |id: &i32| *id,
            )
        };
        match self.dimension {
            Dimension::Club(rule) => qualify("a.club_id", rule),
            Dimension::Opponent(rule) => qualify("a.opponent_id", rule),
            Dimension::Season(rule) => qualify("a.season", rule),
            Dimension::Competition(rule) => qualify_units(
                query,
                season,
                goals,
                &self.thresholds,
                "a.competition_id",
                rule,
                Competition::competition_code,
            ),
        }
    }
}

fn qualify_units<T, U>(
    query: &mut QueryBuilder<Postgres>,
    season: bool,
    goals: &str,
    thresholds: &StatThresholds,
    column: &'static str,
    rule: MatchRule<T>,
    bind: impl Fn(&T) -> U,
) where
    Vec<U>: for<'q> sqlx::Encode<'q, Postgres> + sqlx::Type<Postgres>,
{
    let keys = if season {
        "player_id, season"
    } else {
        "player_id"
    };
    query.push(", qualifying_units AS (SELECT ").push(keys);
    // All groups pools alternatives in each group. All and Any group test
    // individual members first, then reuse the normal matching rules.
    let group_count = if let MatchRule::AllGroups(groups) = &rule {
        let mut members = Vec::new();
        let mut group_ids = Vec::new();
        for (index, group) in groups.iter().enumerate() {
            for member in group {
                members.push(bind(member));
                group_ids.push(index as i32);
            }
        }
        query
            .push(", membership.group_id AS unit FROM filtered a JOIN UNNEST(")
            .push_bind(members)
            .push(", ")
            .push_bind(group_ids)
            .push(") AS membership(member, group_id) ON membership.member = ")
            .push(column);
        Some(groups.len() as i64)
    } else {
        query
            .push(", ")
            .push(column)
            .push(" AS unit FROM filtered a");
        None
    };
    query
        .push(" GROUP BY ")
        .push(keys)
        .push(", unit HAVING TRUE")
        .add_stat_bounds(thresholds, goals, "SUM(a.red_cards)")
        .push("), qualified_players AS (SELECT ")
        .push(keys)
        .push(" FROM qualifying_units GROUP BY ")
        .push(keys)
        .push(" HAVING TRUE");
    if let Some(count) = group_count {
        query.push(" AND COUNT(*) = ").push_bind(count);
    } else {
        add_rule(query, "unit", &Some(rule), bind);
    }
    query
        .push(
            "), qualified_appearances AS (
        SELECT a.* FROM filtered a JOIN qualified_players USING (",
        )
        .push(keys)
        .push(")) ");
}
