use super::individual_limits::IndividualLimits;
use crate::services::errors::db_list_result;
use crate::services::player::models::{
    ProcessedSearchParams, SearchParams, SortDirection, SortOption, StatScope,
};
use crate::services::player::player_query_builder::{
    AggregateFilterMethods, MatchSource, PlayerFilterMethods, PlayerMinuteFilterMethods,
    TotalsKind, get_goals_calculation,
};
use crate::services::player::sql_models::PlayerSearchResult;
use actix_web::{HttpResponse, get, web};
use sqlx::{PgPool, Postgres, QueryBuilder};

/// Prepared rows come from minute filtering or individual qualification.
/// The CTE already folds double-yellow reds into `red_cards`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum AppearancesSource {
    Direct,
    Prepared,
}

impl AppearancesSource {
    fn red_cards_sum(&self) -> &'static str {
        match self {
            AppearancesSource::Prepared => "SUM(a.red_cards)",
            AppearancesSource::Direct => {
                "SUM(a.red_cards) + SUM(CASE WHEN a.yellow_cards >= 2 THEN 1 ELSE 0 END)"
            }
        }
    }
}

#[get("/search")]
pub async fn search_by_season_or_across_seasons(
    pool: web::Data<PgPool>,
    params: web::Query<SearchParams>,
) -> HttpResponse {
    let search_params = params.to_processed();
    let mut query = construct_query_from_params(search_params);
    db_list_result(
        query
            .build_query_as::<PlayerSearchResult>()
            .fetch_all(pool.get_ref())
            .await,
    )
}

pub(crate) fn construct_query_from_params(
    mut params: ProcessedSearchParams,
) -> QueryBuilder<Postgres> {
    let limits = IndividualLimits::take(&mut params);
    if limits.is_some() || params.has_minute_filter() {
        build_query_from_prepared_rows(params, limits)
    } else {
        build_query_from_appearances(params)
    }
}

fn build_query_from_appearances(params: ProcessedSearchParams) -> QueryBuilder<Postgres> {
    let goals_calculation = get_goals_calculation(&params.penalty, TotalsKind::PerSeason);
    let season_scoped = params.scope == StatScope::Season;

    let mut query = QueryBuilder::new(
        "
    SELECT ",
    );

    query
        .add_rank(
            &params.sort,
            goals_calculation,
            AppearancesSource::Direct,
            params.direction,
        )
        .push(
            "
        a.player_id, a.player_name, p.image_url, p.country_of_citizenship, p.sub_position,
        ARRAY_AGG(DISTINCT a.game_id ORDER BY a.game_id) AS qualifying_game_ids,
        COUNT(*) AS total_appearances,
        SUM(CASE WHEN a.played_from_minute > 0 THEN 1 ELSE 0 END) AS substitute_appearances,
        ",
        )
        .push(goals_calculation)
        .push(
            " AS total_goals,
        SUM(a.assists) AS total_assists,
        SUM(a.yellow_cards) AS total_yellow_cards,
        SUM(a.red_cards) + SUM(CASE WHEN a.yellow_cards >= 2 THEN 1 ELSE 0 END) AS total_red_cards,
        SUM(a.minutes_played) AS total_minutes_played,
        STRING_AGG(DISTINCT c.club_id::TEXT, ', ') AS clubs_played_for,",
        )
        .push(if season_scoped {
            "
        g.season AS season,"
        } else {
            ""
        })
        .add_minutes_per_event_calculations(goals_calculation, AppearancesSource::Direct)
        .push(
            "
        FROM
            appearances_enhanced a
        JOIN
            clubs c ON c.club_id = a.player_club_id
        JOIN
            players p ON p.player_id = a.player_id
        JOIN
            games g ON g.game_id = a.game_id
        WHERE 1 = 1",
        )
        .add_player_filters(&params)
        .add_group_by(season_scoped)
        .push(" HAVING TRUE")
        .require_matches(&params.required, MatchSource::Direct)
        .add_stat_bounds(
            &params.thresholds,
            goals_calculation,
            AppearancesSource::Direct.red_cards_sum(),
        )
        .add_order_by(
            &params.sort,
            goals_calculation,
            AppearancesSource::Direct,
            season_scoped,
            params.direction,
        )
        .add_player_pagination(params.pagination);

    query
}

fn build_query_from_prepared_rows(
    params: ProcessedSearchParams,
    limits: Option<IndividualLimits>,
) -> QueryBuilder<Postgres> {
    let goals_calculation = get_goals_calculation(&params.penalty, TotalsKind::PerSeason);
    let season_scoped = params.scope == StatScope::Season;
    let mut query = QueryBuilder::new("");

    let source = if let Some(limits) = limits {
        limits.prepare_rows(&mut query, &params);
        "qualified_appearances a"
    } else {
        query.construct_appearances_table_using_minute_filters(&params);
        "games_minute_appearance_filter a WHERE appearances > 0"
    };
    query
        .push(
            "
    SELECT ",
        )
        .add_rank(
            &params.sort,
            goals_calculation,
            AppearancesSource::Prepared,
            params.direction,
        )
        .push(
            "player_id, player_name, image_url, country_of_citizenship, sub_position,
        ARRAY_AGG(DISTINCT a.game_id ORDER BY a.game_id) AS qualifying_game_ids,
        COUNT(*) AS total_appearances,
        SUM(substitute_appearances) AS substitute_appearances,
	    ",
        )
        .push(goals_calculation)
        .push(
            " AS total_goals,
	    SUM(assists) AS total_assists,
        SUM(yellow_cards) AS total_yellow_cards,
        SUM(red_cards) AS total_red_cards,
        SUM(minutes_played) AS total_minutes_played,
        STRING_AGG(DISTINCT a.club_id::TEXT, ', ') AS clubs_played_for,",
        )
        .push(if season_scoped {
            "a.season AS season,"
        } else {
            ""
        })
        .add_minutes_per_event_calculations(goals_calculation, AppearancesSource::Prepared)
        .push(" FROM ")
        .push(source)
        .add_group_by(season_scoped)
        .push(" HAVING TRUE")
        .require_matches(&params.required, MatchSource::Minute)
        .add_stat_bounds(
            &params.thresholds,
            goals_calculation,
            AppearancesSource::Prepared.red_cards_sum(),
        )
        .add_order_by(
            &params.sort,
            goals_calculation,
            AppearancesSource::Prepared,
            season_scoped,
            params.direction,
        )
        .add_player_pagination(params.pagination);

    query
}

trait SeasonOrSeasonsQueryMethods {
    fn add_rank(
        &mut self,
        sort_by: &SortOption,
        goals_calculation: &str,
        source: AppearancesSource,
        direction: SortDirection,
    ) -> &mut Self;
    fn add_order_by(
        &mut self,
        sort_by: &SortOption,
        goals_calculation: &str,
        source: AppearancesSource,
        season_scope: bool,
        direction: SortDirection,
    ) -> &mut Self;
    fn add_minutes_per_event_calculations(
        &mut self,
        goals_calculation: &str,
        source: AppearancesSource,
    ) -> &mut Self;
    fn add_group_by(&mut self, season_scope: bool) -> &mut Self;
}

impl SeasonOrSeasonsQueryMethods for QueryBuilder<Postgres> {
    fn add_rank(
        &mut self,
        sort_by: &SortOption,
        goals_calculation: &str,
        source: AppearancesSource,
        direction: SortDirection,
    ) -> &mut Self {
        self.push("RANK() OVER (ORDER BY ");
        let red_sum = source.red_cards_sum();
        let rank_order = match sort_by {
            SortOption::Goals => format!("{goals_calculation} DESC"),
            SortOption::Assists => "SUM(a.assists) DESC".to_string(),
            SortOption::GoalsAndAssists => {
                format!("SUM(a.assists) + {goals_calculation} DESC")
            }
            SortOption::Appearances => "COUNT(*) DESC".to_string(),
            SortOption::MinutesPlayed => "SUM(a.minutes_played) DESC".to_string(),
            SortOption::YellowCards => "SUM(a.yellow_cards) DESC".to_string(),
            SortOption::RedCards => format!("{red_sum} DESC"),
            SortOption::MinutesPerGoal => {
                format!(
                    "SUM(a.minutes_played)::numeric / NULLIF({goals_calculation}, 0) ASC NULLS LAST"
                )
            }
            SortOption::MinutesPerAssist => {
                "SUM(a.minutes_played)::numeric / NULLIF(SUM(a.assists), 0) ASC NULLS LAST"
                    .to_string()
            }
            SortOption::MinutesPerGoalOrAssist => {
                format!(
                    "SUM(a.minutes_played)::numeric / NULLIF({goals_calculation} + SUM(a.assists), 0) ASC NULLS LAST"
                )
            }
            SortOption::MinutesPerYellow => {
                "SUM(a.minutes_played)::numeric / NULLIF(SUM(a.yellow_cards), 0) ASC NULLS LAST"
                    .to_string()
            }
            SortOption::MinutesPerRed => {
                format!("SUM(a.minutes_played)::numeric / NULLIF(({red_sum}), 0) ASC NULLS LAST")
            }
            _ => format!("{goals_calculation} DESC"),
        };

        self.push(direction.apply(&rank_order)).push("), ");

        self
    }

    fn add_order_by(
        &mut self,
        sort_by: &SortOption,
        goals_calculation: &str,
        source: AppearancesSource,
        season_scope: bool,
        direction: SortDirection,
    ) -> &mut Self {
        self.push(
            "
        ORDER BY ",
        );

        let red_sum = source.red_cards_sum();
        let sort_clause = match sort_by {
            SortOption::Goals => format!(
                "{goals_calculation} DESC, SUM(a.assists) DESC, SUM(a.minutes_played) ASC, SUM(a.red_cards) ASC, SUM(a.yellow_cards) ASC, a.player_name"
            ),
            SortOption::Assists => format!(
                "SUM(a.assists) DESC, {goals_calculation} DESC, a.player_name"
            ),
            SortOption::GoalsAndAssists => format!(
                "SUM(a.assists) + {goals_calculation} DESC, a.player_name"
            ),
            SortOption::Appearances => {
                "COUNT(*) DESC, SUM(a.minutes_played) DESC, a.player_name".to_string()
            }
            SortOption::MinutesPlayed => {
                "SUM(a.minutes_played) DESC, COUNT(*) DESC, a.player_name".to_string()
            }
            SortOption::YellowCards => {
                "SUM(a.yellow_cards) DESC, SUM(a.red_cards) DESC, a.player_name".to_string()
            }
            SortOption::RedCards => {
                format!("{red_sum} DESC, SUM(a.yellow_cards) DESC, a.player_name")
            }
            SortOption::MinutesPerGoal => format!(
                "SUM(a.minutes_played)::numeric / NULLIF({goals_calculation}, 0) ASC NULLS LAST, {goals_calculation} DESC, a.player_name"
            ),
            SortOption::MinutesPerAssist => "SUM(a.minutes_played)::numeric / NULLIF(SUM(a.assists), 0) ASC NULLS LAST, SUM(a.assists) DESC, a.player_name".to_string(),
            SortOption::MinutesPerGoalOrAssist => format!(
                "SUM(a.minutes_played)::numeric / NULLIF({goals_calculation} + SUM(a.assists), 0) ASC NULLS LAST, a.player_name"
            ),
            SortOption::MinutesPerYellow => "SUM(a.minutes_played)::numeric / NULLIF(SUM(a.yellow_cards), 0) ASC NULLS LAST, SUM(a.yellow_cards) DESC, a.player_name".to_string(),
            SortOption::MinutesPerRed => {
                format!(
                    "SUM(a.minutes_played)::numeric / NULLIF(({red_sum}), 0) ASC NULLS LAST, {red_sum} DESC, a.player_name"
                )
            }
            _ => format!(
                "{goals_calculation} DESC, SUM(a.assists) DESC, SUM(a.minutes_played) ASC, SUM(a.red_cards) ASC, SUM(a.yellow_cards) ASC, a.player_name"
            ),
        };

        self.push(direction.apply(&sort_clause));

        if season_scope {
            self.push(", season");
        }

        self
    }

    fn add_minutes_per_event_calculations(
        &mut self,
        goals_calculation: &str,
        source: AppearancesSource,
    ) -> &mut Self {
        // Keep rates unrounded; presentation is handled by the frontend.
        for (index, (denominator, alias)) in [
            (goals_calculation.to_string(), "mins_per_goal"),
            ("SUM(a.assists)".to_string(), "mins_per_assist"),
            (
                format!("{goals_calculation} + SUM(a.assists)"),
                "mins_per_goal_or_assist",
            ),
            ("SUM(a.yellow_cards)".to_string(), "mins_per_yellow"),
            (source.red_cards_sum().to_string(), "mins_per_red"),
        ]
        .into_iter()
        .enumerate()
        {
            if index > 0 {
                self.push(", ");
            }
            self.push(format!(
                "(SUM(a.minutes_played)::numeric / NULLIF(({denominator}), 0))::double precision AS {alias}"
            ));
        }
        self
    }

    fn add_group_by(&mut self, season_scope: bool) -> &mut Self {
        self.push(
            "
        GROUP BY a.player_id, a.player_name, image_url, country_of_citizenship, sub_position",
        )
        .push(if season_scope { ", season" } else { "" });

        self
    }
}
