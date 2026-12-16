mod common;
use common::{
    GroupMode::{AllGroups, AnyGroup},
    SearchParamsBuilder, StatPer, fixture_pool, get_rows, rows,
};
use football_game::competitions::Competition::{ChampionsLeague, LaLiga, PremierLeague};
use football_game::services::player::models::{PenaltyOption, StatScope};
use serde_json::json;

#[actix_web::test]
async fn club_bounds_replace_combined_limits_and_keep_all_displayed_stats() {
    let pool = fixture_pool().await;
    for source in SearchParamsBuilder::appearance_sources() {
        let base = source
            .clone()
            .all_clubs_played_for(vec!["101", "102"])
            .competitions(vec![PremierLeague]);
        let each = base.clone().stat_per(StatPer::Club);
        // Alex scored five and two, with two assists for 101 only.
        let combined = get_rows(&pool, "/search", &base.clone().minimum_goals(7)).await;
        assert_eq!(combined.len(), 1);
        assert_eq!(
            get_rows(
                &pool,
                "/search",
                &each
                    .clone()
                    .minimum_goals(2)
                    .maximum_goals(5)
                    .minimum_goals_and_assists(2)
                    .maximum_appearances(4)
            )
            .await,
            combined
        );
        for extra in [
            SearchParamsBuilder::new().minimum_goals(3),
            SearchParamsBuilder::new()
                .minimum_goals(2)
                .minimum_assists(1),
            SearchParamsBuilder::new().minimum_appearances(2),
            SearchParamsBuilder::new()
                .minimum_goals(2)
                .penalty(PenaltyOption::ExcludePenalties),
            SearchParamsBuilder::new().maximum_appearances(3),
            SearchParamsBuilder::new().maximum_goals(4),
        ] {
            assert!(
                get_rows(&pool, "/search", &each.clone().with_filters(&extra))
                    .await
                    .is_empty(),
                "{extra}"
            );
        }
        assert_eq!(
            rows(
                &pool,
                "/search",
                &each
                    .clone()
                    .scope(StatScope::Season)
                    .minimum_goals(1)
                    .maximum_goals(2),
                &["player_id", "season", "total_goals"]
            )
            .await,
            [json!([1, 2025, 3])]
        );
        assert!(
            get_rows(
                &pool,
                "/search",
                &each.clone().scope(StatScope::Season).minimum_goals(2)
            )
            .await
            .is_empty()
        );
    }
}

#[actix_web::test]
async fn all_groups_pool_alternatives_and_never_duplicate_overlapping_appearances() {
    let pool = fixture_pool().await;
    for source in SearchParamsBuilder::appearance_sources() {
        // Alex scored 2, 2, 3 against 101, 102, 103. Group totals are 4 and 5.
        let query = source
            .clone()
            .opponent_groups(AllGroups, &[&[101, 102], &[102, 103]])
            .stat_per(StatPer::Opponent)
            .competitions(vec![PremierLeague]);
        assert_eq!(
            rows(
                &pool,
                "/search",
                &query.clone().minimum_goals(4).maximum_goals(5),
                &[
                    "player_id",
                    "total_goals",
                    "total_appearances",
                    "qualifying_game_ids"
                ]
            )
            .await,
            // Jamie scored all four against the shared opponent.
            [
                json!([1, 7, 5, [1, 2, 3, 4, 5]]),
                json!([2, 4, 5, [1, 2, 3, 4, 5]]),
            ]
        );
        assert!(
            get_rows(&pool, "/search", &query.clone().minimum_goals(5))
                .await
                .is_empty()
        );
        let comps = source
            .clone()
            .competition_groups(AllGroups, &[&[PremierLeague, LaLiga], &[ChampionsLeague]])
            .stat_per(StatPer::Competition)
            .minimum_goals(3)
            .maximum_goals(7);
        assert_eq!(
            rows(&pool, "/search", &comps, &["player_id", "total_goals"]).await,
            [json!([1, 11])]
        );
    }
}

#[actix_web::test]
async fn any_group_needs_every_member_of_one_group_to_pass_all_bounds() {
    let pool = fixture_pool().await;
    for source in SearchParamsBuilder::appearance_sources() {
        let query = source
            .clone()
            .club_groups(AnyGroup, &[&[102, 103], &[101, 102]])
            .stat_per(StatPer::Club)
            .competitions(vec![PremierLeague]);
        // David has three and one, Alex has five and two.
        assert_eq!(
            rows(
                &pool,
                "/search",
                &query.clone().minimum_goals(2),
                &["player_id", "total_goals"]
            )
            .await,
            [json!([1, 7])]
        );
        assert_eq!(
            rows(
                &pool,
                "/search",
                &query.clone().maximum_goals(3),
                &["player_id", "total_goals", "rank"]
            )
            .await,
            [json!([4, 4, 1])]
        );
        assert!(
            get_rows(
                &pool,
                "/search",
                &query.clone().minimum_goals(2).maximum_goals(3)
            )
            .await
            .is_empty()
        );
        let seasons = source
            .clone()
            .season_groups(AnyGroup, &[&[2023, 2024], &[2024, 2025]])
            .stat_per(StatPer::Season)
            .competitions(vec![PremierLeague])
            .minimum_goals(3);
        assert_eq!(
            rows(&pool, "/search", &seasons, &["player_id", "total_goals"]).await,
            [json!([1, 7])]
        );
        assert!(
            get_rows(&pool, "/search", &seasons.clone().maximum_goals(3))
                .await
                .is_empty()
        );
        assert!(
            get_rows(
                &pool,
                "/search",
                &seasons.clone().all_clubs_played_for(vec!["101", "103"])
            )
            .await
            .is_empty()
        );
    }
}

#[actix_web::test]
async fn individual_limits_honour_windows_zeroes_and_other_filters() {
    let pool = fixture_pool().await;
    let clubs = SearchParamsBuilder::new()
        .all_clubs_played_for(vec!["101", "102"])
        .stat_per(StatPer::Club)
        .competitions(vec![PremierLeague])
        .minimum_goals(2);
    assert!(
        get_rows(&pool, "/search", &clubs.clone().minute_played_to(45))
            .await
            .is_empty()
    );
    let zero_goals = SearchParamsBuilder::new()
        .all_competitions(vec![PremierLeague, ChampionsLeague])
        .stat_per(StatPer::Competition)
        .maximum_goals(0)
        .minimum_red_cards(0)
        .maximum_red_cards(2)
        .maximum_yellow_cards(3)
        .clubs_played_for(vec!["101"]);
    for source in SearchParamsBuilder::appearance_sources() {
        let season = source
            .clone()
            .all_seasons(vec![2024, 2025])
            .stat_per(StatPer::Season)
            .competitions(vec![PremierLeague])
            .clubs_played_for(vec!["101"])
            .maximum_goals(1)
            .maximum_assists(0)
            .maximum_red_cards(2)
            .maximum_yellow_cards(3);
        assert_eq!(
            rows(&pool, "/search", &season, &["player_id", "total_red_cards"]).await,
            [json!([3, 2])]
        );
        assert!(
            get_rows(&pool, "/search", &zero_goals.clone().with_filters(&source))
                .await
                .is_empty()
        );
        let competitions = source
            .clone()
            .all_competitions(vec![PremierLeague, ChampionsLeague])
            .stat_per(StatPer::Competition)
            .minimum_goals(4)
            .maximum_goals(7)
            .all_seasons(vec![2024, 2025]);
        assert_eq!(
            rows(
                &pool,
                "/search",
                &competitions,
                &["player_id", "total_goals"]
            )
            .await,
            [json!([1, 11])]
        );
    }
}
