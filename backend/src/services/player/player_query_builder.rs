use crate::competitions::Competition;
use crate::countries::Country;
use crate::services::base_query_builder::{BaseQueryMethods, escape_like_pattern};
use crate::services::player::models::{
    AgeRange, HeightRange, HomeAwayOption, MatchRule, MinuteWindow, Pagination, PenaltyOption,
    ProcessedSearchParams, RequiredMatches, SubFilter,
};
use crate::services::player::player_enums::PlayerSubPosition;
use sqlx::{Postgres, QueryBuilder};

/// Which aggregation level the goals expression targets.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TotalsKind {
    PerGame,
    PerSeason,
}

// Match each dimension independently within the rows that passed WHERE.
fn add_rule<T, U>(
    query: &mut QueryBuilder<Postgres>,
    column: &'static str,
    rule: &Option<MatchRule<T>>,
    bind: impl Fn(&T) -> U,
) where
    Vec<U>: for<'q> sqlx::Encode<'q, Postgres> + sqlx::Type<Postgres>,
{
    match rule {
        Some(MatchRule::All(count)) => {
            query
                .push(" AND COUNT(DISTINCT ")
                .push(column)
                .push(") = ")
                .push_bind(*count);
        }
        Some(MatchRule::AllGroups(groups)) => {
            for group in groups {
                query
                    .push(" AND BOOL_OR(")
                    .push(column)
                    .push(" = ANY(")
                    .push_bind(group.iter().map(&bind).collect::<Vec<_>>())
                    .push("))");
            }
        }
        Some(MatchRule::AnyGroup(groups)) => {
            // Only count distinct members of this group. Extra appearances for
            // another group still contribute to the player's combined stats.
            query.push(" AND (FALSE");
            for group in groups.iter().filter(|group| !group.is_empty()) {
                query
                    .push(" OR COUNT(DISTINCT ")
                    .push(column)
                    .push(") FILTER (WHERE ")
                    .push(column)
                    .push(" = ANY(")
                    .push_bind(group.iter().map(&bind).collect::<Vec<_>>())
                    .push(")) = ")
                    .push_bind(group.len() as i64);
            }
            query.push(")");
        }
        None => {}
    }
}

pub enum MatchSource {
    Direct,
    Minute,
    QualifyingSeasons,
}

pub trait PlayerFilterMethods {
    fn require_matches(&mut self, required: &RequiredMatches, source: MatchSource) -> &mut Self;
    fn add_player_filters(&mut self, params: &ProcessedSearchParams) -> &mut Self;
    fn add_player_pagination(&mut self, pagination: Option<Pagination>) -> &mut Self;
}

impl PlayerFilterMethods for QueryBuilder<Postgres> {
    fn require_matches(&mut self, required: &RequiredMatches, source: MatchSource) -> &mut Self {
        let [club, opponent, season, competition] = match source {
            MatchSource::Direct => [
                "a.player_club_id",
                "CASE WHEN a.player_club_id = g.home_club_id THEN g.away_club_id ELSE g.home_club_id END",
                "g.season",
                "a.competition_id",
            ],
            MatchSource::Minute => ["a.club_id", "a.opponent_id", "a.season", "a.competition_id"],
            MatchSource::QualifyingSeasons => {
                ["club_id", "opponent_id", "ps.season", "competition_id"]
            }
        };
        add_rule(self, club, &required.clubs, |id| *id);
        add_rule(self, opponent, &required.opponents, |id| *id);
        add_rule(self, season, &required.seasons, |id| *id);
        add_rule(
            self,
            competition,
            &required.competitions,
            Competition::competition_code,
        );
        self
    }

    fn add_player_filters(&mut self, params: &ProcessedSearchParams) -> &mut Self {
        if !params.player_ids.is_empty() {
            self.push(" AND a.player_id = ANY(")
                .push_bind(params.player_ids.clone())
                .push(") ");
        }
        self.add_seasons(&params.seasons)
            .add_competitions(&params.competitions)
            .add_positions(&params.positions)
            .add_ages(params.age)
            .add_height(params.height)
            .add_home_or_away(&params.home_or_away)
            .add_player_names(&params.names)
            .add_player_countries(&params.countries)
            .add_clubs_played_for(&params.clubs_played_for)
            .add_clubs_played_against(&params.clubs_played_against)
            .add_sub_info(params.subs)
    }

    fn add_player_pagination(&mut self, pagination: Option<Pagination>) -> &mut Self {
        if let Some(pagination) = pagination {
            self.add_limit_and_offset(pagination.limit, pagination.page);
        }
        self
    }
}

trait PrivatePlayerFilterMethods {
    fn add_seasons(&mut self, seasons: &[i32]) -> &mut Self;
    fn add_competitions(&mut self, competitions: &[Competition]) -> &mut Self;
    fn add_positions(&mut self, positions: &[PlayerSubPosition]) -> &mut Self;
    fn add_home_or_away(&mut self, home_or_away: &HomeAwayOption) -> &mut Self;
    fn add_height(&mut self, height: HeightRange) -> &mut Self;
    fn add_ages(&mut self, age: AgeRange) -> &mut Self;
    fn add_player_names(&mut self, player_names: &[String]) -> &mut Self;
    fn add_player_countries(&mut self, player_countries: &[Country]) -> &mut Self;
    fn add_clubs_played_for(&mut self, clubs_played_for: &[i32]) -> &mut Self;
    fn add_clubs_played_against(&mut self, clubs_played_against: &[i32]) -> &mut Self;
    fn add_sub_info(&mut self, subs: SubFilter) -> &mut Self;
}

impl PrivatePlayerFilterMethods for QueryBuilder<Postgres> {
    fn add_seasons(&mut self, seasons: &[i32]) -> &mut Self {
        if !seasons.is_empty() {
            self.push(
                "
            AND season IN (",
            );

            for (i, season) in seasons.iter().enumerate() {
                if i > 0 {
                    self.push(", ");
                }
                self.push_bind(*season);
            }

            self.push(")");
        }

        self
    }

    fn add_competitions(&mut self, competitions: &[Competition]) -> &mut Self {
        if !competitions.is_empty() {
            self.push(
                "
            AND a.competition_id IN (",
            );

            for (i, competition) in competitions.iter().enumerate() {
                if i > 0 {
                    self.push(", ");
                }
                self.push_bind(competition.competition_code());
            }
            self.push(")");
        }

        self
    }

    fn add_positions(&mut self, positions: &[PlayerSubPosition]) -> &mut Self {
        if !positions.is_empty() {
            self.push(
                "
            AND p.sub_position IN (",
            );

            for (i, position) in positions.iter().enumerate() {
                if i > 0 {
                    self.push(", ");
                }
                self.push_bind(position.as_str());
            }
            self.push(")");
        }

        self
    }

    fn add_home_or_away(&mut self, home_or_away: &HomeAwayOption) -> &mut Self {
        let home_or_away = match home_or_away {
            HomeAwayOption::Home => {
                "
            AND player_club_id = home_club_id"
            }
            HomeAwayOption::Away => {
                "
            AND player_club_id = away_club_id"
            }
            _ => "",
        };

        if !home_or_away.is_empty() {
            self.push(home_or_away);
        }

        self
    }

    fn add_height(&mut self, height: HeightRange) -> &mut Self {
        if height.min > 0 {
            self.push(
                "
            AND height_in_cm >= ",
            )
            .push_bind(height.min);
        }

        if height.max > 0 {
            self.push(
                "
            AND height_in_cm <= ",
            )
            .push_bind(height.max);
        }

        self
    }

    fn add_ages(&mut self, age: AgeRange) -> &mut Self {
        if age.min > 0 {
            self.push(
                "
            AND p.date_of_birth <= (a.date - make_interval(years => ",
            )
            .push_bind(age.min)
            .push("))");
        }

        if age.max > 0 {
            self.push(
                "
            AND p.date_of_birth > (a.date - make_interval(years => ",
            )
            .push_bind(age.max + 1)
            .push("))");
        }

        self
    }

    fn add_player_names(&mut self, player_names: &[String]) -> &mut Self {
        if !player_names.is_empty() {
            let name_count = player_names.len();
            self.push(
                "
            AND (",
            );
            for (i, name) in player_names.iter().enumerate() {
                let tokens: Vec<&str> = name.split_whitespace().collect();
                let count = tokens.len();
                for (j, token) in tokens.iter().enumerate() {
                    self.push("player_code iLIKE ");
                    self.push_bind(format!("%{}%", escape_like_pattern(token)));
                    self.push(" ESCAPE '\\' ");
                    if j + 1 < count {
                        self.push("AND ");
                    }
                }
                if i + 1 < name_count {
                    self.push("OR ");
                }
            }
            self.push(")");
        }

        self
    }

    fn add_player_countries(&mut self, player_countries: &[Country]) -> &mut Self {
        if !player_countries.is_empty() {
            self.push(
                "
            AND country_of_citizenship IN (",
            );

            for (i, country) in player_countries.iter().enumerate() {
                if i > 0 {
                    self.push(", ");
                }
                self.push_bind(country.as_str());
            }
            self.push(")");
        }

        self
    }

    fn add_clubs_played_for(&mut self, clubs_played_for: &[i32]) -> &mut Self {
        if !clubs_played_for.is_empty() {
            self.push(
                "
            AND player_club_id IN (",
            );

            for (i, club) in clubs_played_for.iter().enumerate() {
                if i > 0 {
                    self.push(", ");
                }
                self.push_bind(*club);
            }
            self.push(")");
        }

        self
    }

    fn add_clubs_played_against(&mut self, clubs_played_against: &[i32]) -> &mut Self {
        if !clubs_played_against.is_empty() {
            self.push(
                "
            AND (",
            );

            for (i, club_id) in clubs_played_against.iter().enumerate() {
                if i > 0 {
                    self.push(" OR ");
                }

                self.push("(")
                    .push_bind(*club_id)
                    .push(" = home_club_id AND player_club_id != ")
                    .push_bind(*club_id)
                    .push(")");

                self.push(" OR (")
                    .push_bind(*club_id)
                    .push(" = away_club_id AND player_club_id != ")
                    .push_bind(*club_id)
                    .push(")");
            }
            self.push(")");
        }

        self
    }

    fn add_sub_info(&mut self, subs: SubFilter) -> &mut Self {
        if subs.only > 0 {
            self.push(
                "
            AND a.played_from_minute > ",
            )
            .push_bind(if subs.earliest_on > 0 {
                subs.earliest_on - 1
            } else {
                0
            });

            if subs.latest_on > 0 {
                self.push(
                    "
                AND a.played_from_minute <= ",
                )
                .push_bind(subs.latest_on);
            }
        }

        self
    }
}

pub trait PlayerMinuteFilterMethods {
    /// Builds per-game appearances with a stable column set, including season.
    fn construct_player_appearances_using_minute_filters(
        &mut self,
        params: &ProcessedSearchParams,
        player_id: Option<i32>,
    ) -> &mut Self;
    fn construct_appearances_table_using_minute_filters(
        &mut self,
        params: &ProcessedSearchParams,
    ) -> &mut Self;
}

impl PlayerMinuteFilterMethods for QueryBuilder<Postgres> {
    fn construct_appearances_table_using_minute_filters(
        &mut self,
        params: &ProcessedSearchParams,
    ) -> &mut Self {
        self.construct_player_appearances_using_minute_filters(params, None)
    }

    fn construct_player_appearances_using_minute_filters(
        &mut self,
        params: &ProcessedSearchParams,
        player_id: Option<i32>,
    ) -> &mut Self {
        self.push(
            "
        WITH games_minute_appearance_filter AS
        (SELECT a.player_id, a.player_name, p.image_url, p.country_of_citizenship, p.sub_position, c.club_id, g.game_id, g.season, g.competition_id,
            CASE WHEN c.club_id = g.home_club_id THEN g.away_club_id ELSE g.home_club_id END AS opponent_id,",
        )
        .add_all_minute_filters(params.minute_window)
        .push(
            "
            MIN(CASE WHEN a.played_from_minute > 0 THEN 1 ELSE 0 END) AS substitute_appearances
            FROM
                appearances_enhanced a
            JOIN
                clubs c ON c.club_id = a.player_club_id
            JOIN
                players p ON p.player_id = a.player_id
            JOIN
                games g ON g.game_id = a.game_id
            LEFT JOIN
                game_events e ON e.game_id = a.game_id AND (e.player_id = a.player_id OR e.player_assist_id = a.player_id) AND e.type IN ('Goals', 'Cards') AND e.minute <= ",
        )
        .push_bind(params.minute_window.to)
        .push(
            "
            WHERE 1 = 1",
        );
        if let Some(id) = player_id {
            self.push(" AND a.player_id = ").push_bind(id);
        }
        self.add_player_filters(params)
            .push(
            "
            GROUP BY a.player_id, a.player_name, p.image_url, p.country_of_citizenship, p.sub_position, c.club_id, g.game_id)

    ",
        )
    }
}

trait PrivatePlayerMinuteFilterMethods {
    fn add_credited_minutes_expression(&mut self, window: MinuteWindow) -> &mut Self;
    fn add_all_minute_filters(&mut self, window: MinuteWindow) -> &mut Self;
    fn add_appearances_minute_filter(&mut self, window: MinuteWindow) -> &mut Self;
    fn add_goals_minute_filter(&mut self, window: MinuteWindow) -> &mut Self;
    fn add_penalties_minute_filter(&mut self, window: MinuteWindow) -> &mut Self;
    fn add_assists_minute_filter(&mut self, window: MinuteWindow) -> &mut Self;
    fn add_yellows_minute_filter(&mut self, window: MinuteWindow) -> &mut Self;
    fn add_reds_minute_filter(&mut self, window: MinuteWindow) -> &mut Self;
    fn add_minutes_played_minute_filter(&mut self, window: MinuteWindow) -> &mut Self;
}

impl PrivatePlayerMinuteFilterMethods for QueryBuilder<Postgres> {
    fn add_credited_minutes_expression(&mut self, window: MinuteWindow) -> &mut Self {
        // Minute labels are inclusive, including the substitution minute. Cap
        // that estimate by the appearance's recorded duration and the window
        // length. Do not impose a regulation-time ceiling: recorded appearances
        // can include extra time. Minute 0 is the start boundary, so 0–45 and
        // 1–45 both contain at most 45 credited minutes.
        self.push("LEAST(a.minutes_played, ")
            .push_bind((window.to - window.from.max(1) + 1).max(0))
            .push(", GREATEST(LEAST(")
            .push_bind(window.to)
            // Match appearances_with_event_times: a half-time entry at 46
            // with 45 recorded minutes ends at 90, rather than 91.
            .push(", subbed_off_minute, CASE WHEN played_from_minute = 46 AND a.minutes_played = 45 THEN 90 ELSE played_from_minute + a.minutes_played END) - GREATEST(")
            .push_bind(window.from)
            .push(", played_from_minute) + 1, 0))")
    }

    fn add_all_minute_filters(&mut self, window: MinuteWindow) -> &mut Self {
        self.add_appearances_minute_filter(window)
            .add_goals_minute_filter(window)
            .add_penalties_minute_filter(window)
            .add_assists_minute_filter(window)
            .add_yellows_minute_filter(window)
            .add_reds_minute_filter(window)
            .add_minutes_played_minute_filter(window)
    }

    fn add_appearances_minute_filter(&mut self, window: MinuteWindow) -> &mut Self {
        self.push("\n            MIN(CASE WHEN ")
            .add_credited_minutes_expression(window)
            .push(" > 0 THEN 1 ELSE 0 END) AS appearances,")
    }

    fn add_goals_minute_filter(&mut self, window: MinuteWindow) -> &mut Self {
        self.push(
            "
            CAST(SUM(CASE WHEN e.type = 'Goals' AND e.description NOT ILIKE '%own-goal%' AND e.player_id = a.player_id AND e.minute BETWEEN ",
        )
        .push_bind(window.from)
        .push(" AND ")
        .push_bind(window.to)
        .push(" THEN 1 ELSE 0 END) AS integer) AS goals,");

        self
    }

    fn add_penalties_minute_filter(&mut self, window: MinuteWindow) -> &mut Self {
        self.push(
            "
            CAST(SUM(CASE WHEN e.type = 'Goals' AND e.player_id = a.player_id AND e.minute BETWEEN ",
        )
        .push_bind(window.from)
        .push(" AND ")
        .push_bind(window.to)
        .push(
            " AND e.is_penalty THEN 1 ELSE 0 END) AS integer) AS penalty_goals,",
        );

        self
    }

    fn add_assists_minute_filter(&mut self, window: MinuteWindow) -> &mut Self {
        self.push(
            "
            CAST(SUM(CASE WHEN e.type = 'Goals' AND e.player_assist_id = a.player_id AND e.minute BETWEEN ",
        )
        .push_bind(window.from)
        .push(" AND ")
        .push_bind(window.to)
        .push(
            " AND e.player_id != e.player_assist_id THEN 1 ELSE 0 END) AS integer) AS assists,",
        );

        self
    }

    fn add_yellows_minute_filter(&mut self, window: MinuteWindow) -> &mut Self {
        self.push(
            "
            CAST(SUM(CASE WHEN e.type = 'Cards' AND e.player_id = a.player_id AND e.minute BETWEEN ",
        )
        .push_bind(window.from)
        .push(" AND ")
        .push_bind(window.to)
        .push(
            " AND e.is_yellow THEN 1 ELSE 0 END) AS integer) AS yellow_cards,",
        );

        self
    }

    fn add_reds_minute_filter(&mut self, window: MinuteWindow) -> &mut Self {
        self.push(
            "
            CAST(SUM(CASE WHEN e.type = 'Cards' AND e.player_id = a.player_id AND e.minute BETWEEN ",
        )
        .push_bind(window.from)
        .push(" AND ")
        .push_bind(window.to)
        .push(
            " AND e.is_red THEN 1 ELSE 0 END)
                + CASE WHEN SUM(CASE WHEN e.type = 'Cards' AND e.player_id = a.player_id AND e.minute BETWEEN 0 AND ",
        )
        .push_bind(window.to)
        .push(
            " AND e.is_yellow THEN 1 ELSE 0 END) >= 2
                AND SUM(CASE WHEN e.type = 'Cards' AND e.player_id = a.player_id AND e.minute BETWEEN ",
        )
        .push_bind(window.from)
        .push(" AND ")
        .push_bind(window.to)
        .push(
            " AND e.is_yellow THEN 1 ELSE 0 END) >= 1 THEN 1 ELSE 0 END AS integer) AS red_cards,",
        );

        self
    }

    fn add_minutes_played_minute_filter(&mut self, window: MinuteWindow) -> &mut Self {
        self.push("\n            MIN(")
            .add_credited_minutes_expression(window)
            .push(") AS minutes_played,")
    }
}

pub fn get_goals_calculation(penalties: &PenaltyOption, kind: TotalsKind) -> &'static str {
    match (kind, penalties) {
        (TotalsKind::PerGame, PenaltyOption::ExcludePenalties) => "goals - penalty_goals",
        (TotalsKind::PerGame, PenaltyOption::OnlyPenalties) => "penalty_goals",
        (TotalsKind::PerGame, _) => "goals",
        (TotalsKind::PerSeason, PenaltyOption::ExcludePenalties) => {
            "SUM(a.goals) - SUM(a.penalty_goals)"
        }
        (TotalsKind::PerSeason, PenaltyOption::OnlyPenalties) => "SUM(a.penalty_goals)",
        (TotalsKind::PerSeason, _) => "SUM(a.goals)",
    }
}

pub trait AggregateFilterMethods {
    fn add_aggregate_bounds(
        &mut self,
        params: &ProcessedSearchParams,
        goals: &str,
        reds: &str,
    ) -> &mut Self;
}

impl AggregateFilterMethods for QueryBuilder<Postgres> {
    fn add_aggregate_bounds(
        &mut self,
        params: &ProcessedSearchParams,
        goals: &str,
        reds: &str,
    ) -> &mut Self {
        let t = &params.thresholds;
        let combined = format!("({goals}) + SUM(a.assists)");
        self.push(" HAVING 1 = 1").require_matches(
            &params.required,
            if params.has_minute_filter() {
                MatchSource::Minute
            } else {
                MatchSource::Direct
            },
        );
        for (expression, min, max) in [
            ("COUNT(*)", t.min_appearances, t.max_appearances),
            (goals, t.min_goals, t.max_goals),
            ("SUM(a.assists)", t.min_assists, t.max_assists),
            (
                combined.as_str(),
                t.min_goals_and_assists,
                t.max_goals_and_assists,
            ),
            (
                "SUM(a.yellow_cards)",
                t.min_yellow_cards,
                t.max_yellow_cards,
            ),
            (reds, t.min_red_cards, t.max_red_cards),
        ] {
            if min >= 0 {
                self.push(" AND ")
                    .push(expression)
                    .push(" >= ")
                    .push_bind(min);
            }
            if max >= 0 {
                self.push(" AND ")
                    .push(expression)
                    .push(" <= ")
                    .push_bind(max);
            }
        }
        self
    }
}
