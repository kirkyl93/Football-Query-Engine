mod common;
use common::{
    GroupMode::{AllGroups, AnyGroup},
    SearchParamsBuilder, fixture_pool, get_rows, rows,
};
use football_game::competitions::Competition::{ChampionsLeague, LaLiga, PremierLeague, SerieA};
use football_game::services::player::models::{
    SortOption::{Goals, NumberOfGamesWith, NumberOfSeasonsWith},
    StatScope,
};
use serde_json::json;

#[actix_web::test]
async fn all_checks_distinct_values_within_filtered_appearances_before_ranking() {
    let pool = fixture_pool().await;
    for source in SearchParamsBuilder::appearance_sources() {
        let clubs = source
            .clone()
            .all_clubs_played_for(vec!["101", "102", "101"])
            .competitions(vec![PremierLeague]);
        // Alex scored five for 101 and two for 102. No other player represented both.
        assert_eq!(
            rows(
                &pool,
                "/search",
                &clubs.clone().minimum_goals(7),
                &["player_id", "total_goals", "total_appearances"]
            )
            .await,
            [json!([1, 7, 5])]
        );
        for extra in [
            SearchParamsBuilder::new().minimum_goals(8),
            SearchParamsBuilder::new().seasons(vec![2024]),
            SearchParamsBuilder::new().clubs_played_against("102,103"),
        ] {
            assert!(
                get_rows(&pool, "/search", &clubs.clone().with_filters(&extra))
                    .await
                    .is_empty()
            );
        }
        assert_eq!(
            rows(
                &pool,
                "/search",
                &clubs
                    .clone()
                    .scope(StatScope::Season)
                    .all_seasons(vec![2024, 2025]),
                &["player_id", "season"]
            )
            .await,
            [json!([1, 2025])]
        );
        let games = get_rows(&pool, "/search/game", &clubs).await;
        assert_eq!(games.len(), 5);
        assert!(games.iter().all(|game| game["player_id"] == 1));
        assert_eq!(
            get_rows(&pool, "/search/game", &clubs.clone().limit(1))
                .await
                .len(),
            1
        );
        assert!(
            get_rows(
                &pool,
                "/search/occurrences",
                &clubs.clone().sort(NumberOfGamesWith).minimum_goals(3)
            )
            .await
            .is_empty()
        );
    }
}

#[actix_web::test]
async fn all_filters_are_independent_across_qualifying_games_and_seasons() {
    let pool = fixture_pool().await;
    for source in SearchParamsBuilder::appearance_sources() {
        // Alex played CL only for 101, and faced 101 only for 102.
        let query = source
            .clone()
            .all_clubs_played_for(vec!["101", "102"])
            .all_clubs_played_against("101,102,103")
            .all_seasons(vec![2024, 2025])
            .all_competitions(vec![PremierLeague, ChampionsLeague]);
        for (route, sort, field, expected) in [
            ("/search", Goals, "total_appearances", 6),
            (
                "/search/occurrences",
                NumberOfGamesWith,
                "number_of_games",
                6,
            ),
            (
                "/search/occurrences",
                NumberOfSeasonsWith,
                "number_of_seasons",
                2,
            ),
        ] {
            assert_eq!(
                rows(
                    &pool,
                    route,
                    &query.clone().sort(sort),
                    &["player_id", field]
                )
                .await,
                [json!([1, expected])]
            );
        }
        assert_eq!(get_rows(&pool, "/search/game", &query).await.len(), 6);
        for missing in [
            SearchParamsBuilder::new().all_clubs_played_against("102,103"),
            SearchParamsBuilder::new().all_competitions(vec![ChampionsLeague, PremierLeague]),
            SearchParamsBuilder::new().all_seasons(vec![2024, 2025]),
        ] {
            let single = source
                .clone()
                .clubs_played_for(vec!["102"])
                .with_filters(&missing);
            assert!(get_rows(&pool, "/search", &single).await.is_empty());
            assert!(
                get_rows(
                    &pool,
                    "/search/occurrences",
                    &single.clone().sort(NumberOfSeasonsWith)
                )
                .await
                .is_empty()
            );
        }
        assert!(
            get_rows(
                &pool,
                "/search/occurrences",
                &query.clone().sort(NumberOfSeasonsWith).minimum_goals(4)
            )
            .await
            .is_empty()
        );
    }
}

#[actix_web::test]
async fn groups_require_one_alternative_from_each_group_without_double_counting() {
    let pool = fixture_pool().await;
    for source in SearchParamsBuilder::appearance_sources() {
        // 101 AND (102 OR 103). Alex represented 101 and 102, David only 102 and 103.
        let query = source
            .clone()
            .club_groups(AllGroups, &[&[101], &[102, 103]])
            .competitions(vec![PremierLeague]);
        assert_eq!(
            rows(
                &pool,
                "/search",
                &query.clone().minimum_goals(7),
                &["player_id", "total_goals"]
            )
            .await,
            [json!([1, 7])]
        );
        assert_eq!(
            rows(
                &pool,
                "/search",
                &query.clone().scope(StatScope::Season),
                &["player_id", "season"]
            )
            .await,
            [json!([1, 2025])]
        );
        assert_eq!(get_rows(&pool, "/search/game", &query).await.len(), 5);
        assert!(
            get_rows(&pool, "/search", &query.clone().seasons(vec![2024]))
                .await
                .is_empty()
        );
        let combined = source
            .clone()
            .club_groups(AllGroups, &[&[101], &[102, 103]])
            .opponent_groups(AllGroups, &[&[101], &[102, 103]])
            .competition_groups(AllGroups, &[&[PremierLeague], &[ChampionsLeague, LaLiga]])
            .season_groups(AllGroups, &[&[2024], &[2025, 2023]]);
        for (path, sort, field, count) in [
            ("/search", Goals, "total_appearances", 6),
            (
                "/search/occurrences",
                NumberOfGamesWith,
                "number_of_games",
                6,
            ),
            (
                "/search/occurrences",
                NumberOfSeasonsWith,
                "number_of_seasons",
                2,
            ),
        ] {
            assert_eq!(
                rows(
                    &pool,
                    path,
                    &combined.clone().sort(sort),
                    &["player_id", field]
                )
                .await,
                [json!([1, count])]
            );
        }
        for extra in [
            SearchParamsBuilder::new().opponent_groups(AllGroups, &[&[101], &[102], &[301, 302]]),
            SearchParamsBuilder::new().season_groups(AllGroups, &[&[2024], &[2022, 2023]]),
        ] {
            assert!(
                get_rows(&pool, "/search", &query.clone().with_filters(&extra))
                    .await
                    .is_empty()
            );
        }
    }
}

#[actix_web::test]
async fn any_group_requires_a_complete_pair_before_ranking() {
    let pool = fixture_pool().await;
    for source in SearchParamsBuilder::appearance_sources() {
        // 1 played for 101 and 102. 5 and 6 played for 103 and 301.
        // 4 represented 102 and 103, one from each pair, so must not qualify.
        let pairs = source
            .clone()
            .club_groups(AnyGroup, &[&[101, 102], &[103, 301]]);
        for (path, sort) in [
            ("/search", Goals),
            ("/search/game", Goals),
            ("/search/occurrences", NumberOfGamesWith),
            ("/search/occurrences", NumberOfSeasonsWith),
        ] {
            let results = get_rows(&pool, path, &pairs.clone().sort(sort)).await;
            let mut ids: Vec<_> = results
                .iter()
                .map(|row| row["player_id"].as_i64().unwrap())
                .collect();
            ids.sort_unstable();
            ids.dedup();
            assert_eq!(ids, vec![1, 5, 6], "{path} {sort:?} {source}");
        }
        assert_eq!(
            rows(
                &pool,
                "/search",
                &pairs
                    .clone()
                    .competitions(vec![PremierLeague])
                    .minimum_goals(7),
                &["player_id", "total_goals"]
            )
            .await,
            [json!([1, 7])]
        );
        let mixed = pairs
            .clone()
            .competition_groups(
                AnyGroup,
                &[&[PremierLeague, ChampionsLeague], &[LaLiga, SerieA]],
            )
            .season_groups(AnyGroup, &[&[2024, 2025], &[2022, 2023]])
            .opponent_groups(AnyGroup, &[&[101, 103], &[301, 302]]);
        for (path, sort) in [
            ("/search", Goals),
            ("/search/occurrences", NumberOfSeasonsWith),
        ] {
            assert_eq!(
                rows(&pool, path, &mixed.clone().sort(sort), &["player_id"]).await,
                [json!([1])]
            );
        }
        // Omitting 103 removes the only Champions League game, breaking the competition pair.
        let missing = mixed.opponent_groups(AnyGroup, &[&[101, 102], &[301, 302]]);
        assert!(get_rows(&pool, "/search", &missing).await.is_empty());
        let duplicate = source
            .clone()
            .club_groups(AnyGroup, &[&[101, 101, 102], &[301, 999]]);
        assert_eq!(
            rows(&pool, "/search", &duplicate, &["player_id"]).await,
            [json!([1])]
        );
    }
}
