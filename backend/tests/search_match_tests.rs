mod common;
use common::{fixture_pool, get_rows, rows};
use serde_json::json;

#[actix_web::test]
async fn all_checks_distinct_values_within_filtered_appearances_before_ranking() {
    let pool = fixture_pool().await;
    for window in ["", "&minfrom=1&minto=90"] {
        let clubs = format!("clubspf=101,102,101&clubspfmode=all&comps=GB1{window}");
        // Alex scored five for 101 and two for 102. No other player represented both.
        assert_eq!(
            rows(
                &pool,
                "/search",
                &format!("{clubs}&ming=7"),
                &["player_id", "total_goals", "total_appearances"]
            )
            .await,
            [json!([1, 7, 5])]
        );
        for extra in ["&ming=8", "&seasons=2024", "&clubspa=102,103"] {
            assert!(
                get_rows(&pool, "/search", &format!("{clubs}{extra}"))
                    .await
                    .is_empty()
            );
        }
        assert_eq!(
            rows(
                &pool,
                "/search",
                &format!("{clubs}&scope=s&seasons=2024,2025&seasonsmode=all"),
                &["player_id", "season"]
            )
            .await,
            [json!([1, 2025])]
        );
        let games = get_rows(&pool, "/search/game", &clubs).await;
        assert_eq!(games.len(), 5);
        assert!(games.iter().all(|game| game["player_id"] == 1));
        assert_eq!(
            get_rows(&pool, "/search/game", &format!("{clubs}&limit=1"))
                .await
                .len(),
            1
        );
        assert!(
            get_rows(
                &pool,
                "/search/occurrences",
                &format!("{clubs}&sort=gw&ming=3")
            )
            .await
            .is_empty()
        );
    }
}

#[actix_web::test]
async fn all_filters_are_independent_across_qualifying_games_and_seasons() {
    let pool = fixture_pool().await;
    for window in ["", "&minfrom=1&minto=90"] {
        // Alex played CL only for 101, and faced 101 only for 102.
        let query = format!(
            "clubspf=101,102&clubspfmode=all&clubspa=101,102,103&clubspamode=all&seasons=2024,2025&seasonsmode=all&comps=GB1,CL&compsmode=all{window}"
        );
        for (route, sort, field, expected) in [
            ("/search", "g", "total_appearances", 6),
            ("/search/occurrences", "gw", "number_of_games", 6),
            ("/search/occurrences", "sw", "number_of_seasons", 2),
        ] {
            assert_eq!(
                rows(
                    &pool,
                    route,
                    &format!("{query}&sort={sort}"),
                    &["player_id", field]
                )
                .await,
                [json!([1, expected])]
            );
        }
        assert_eq!(get_rows(&pool, "/search/game", &query).await.len(), 6);
        for missing in [
            "&clubspa=102,103&clubspamode=all",
            "&comps=CL,GB1&compsmode=all",
            "&seasons=2024,2025&seasonsmode=all",
        ] {
            let single = format!("clubspf=102{window}{missing}");
            assert!(get_rows(&pool, "/search", &single).await.is_empty());
            assert!(
                get_rows(&pool, "/search/occurrences", &format!("{single}&sort=sw"))
                    .await
                    .is_empty()
            );
        }
        assert!(
            get_rows(
                &pool,
                "/search/occurrences",
                &format!("{query}&sort=sw&ming=4")
            )
            .await
            .is_empty()
        );
    }
}

#[actix_web::test]
async fn groups_require_one_alternative_from_each_group_without_double_counting() {
    let pool = fixture_pool().await;
    for window in ["", "&minfrom=1&minto=90"] {
        // 101 AND (102 OR 103). Alex represented 101 and 102, David only 102 and 103.
        let query = format!("clubspf=101%7C102,103&clubspfmode=groups&comps=GB1{window}");
        assert_eq!(
            rows(
                &pool,
                "/search",
                &format!("{query}&ming=7"),
                &["player_id", "total_goals"]
            )
            .await,
            [json!([1, 7])]
        );
        assert_eq!(
            rows(
                &pool,
                "/search",
                &format!("{query}&scope=s"),
                &["player_id", "season"]
            )
            .await,
            [json!([1, 2025])]
        );
        assert_eq!(get_rows(&pool, "/search/game", &query).await.len(), 5);
        assert!(
            get_rows(&pool, "/search", &format!("{query}&seasons=2024"))
                .await
                .is_empty()
        );
        let combined = format!(
            "clubspf=101%7C102,103&clubspfmode=groups&clubspa=101%7C102,103&clubspamode=groups&comps=GB1%7CCL,ES1&compsmode=groups&seasons=2024%7C2025,2023&seasonsmode=groups{window}"
        );
        for (path, sort, field, count) in [
            ("/search", "g", "total_appearances", 6),
            ("/search/occurrences", "gw", "number_of_games", 6),
            ("/search/occurrences", "sw", "number_of_seasons", 2),
        ] {
            assert_eq!(
                rows(
                    &pool,
                    path,
                    &format!("{combined}&sort={sort}"),
                    &["player_id", field]
                )
                .await,
                [json!([1, count])]
            );
        }
        for extra in [
            "&clubspa=101%7C102%7C301,302&clubspamode=groups",
            "&seasons=2024%7C2022,2023&seasonsmode=groups",
        ] {
            assert!(
                get_rows(&pool, "/search", &format!("{query}{extra}"))
                    .await
                    .is_empty()
            );
        }
    }
}

#[actix_web::test]
async fn any_group_requires_a_complete_pair_before_ranking() {
    let pool = fixture_pool().await;
    for window in ["", "&minfrom=1&minto=90"] {
        // 1 played for 101 and 102. 5 and 6 played for 103 and 301.
        // 4 represented 102 and 103, one from each pair, so must not qualify.
        let pairs = format!("clubspf=101,102%7C103,301&clubspfmode=anygroups{window}");
        for (path, sort) in [
            ("/search", "g"),
            ("/search/game", "g"),
            ("/search/occurrences", "gw"),
            ("/search/occurrences", "sw"),
        ] {
            let results = get_rows(&pool, path, &format!("{pairs}&sort={sort}")).await;
            let mut ids: Vec<_> = results
                .iter()
                .map(|row| row["player_id"].as_i64().unwrap())
                .collect();
            ids.sort_unstable();
            ids.dedup();
            assert_eq!(ids, vec![1, 5, 6], "{path} {sort} {window}");
        }
        assert_eq!(
            rows(
                &pool,
                "/search",
                &format!("{pairs}&comps=GB1&ming=7"),
                &["player_id", "total_goals"]
            )
            .await,
            [json!([1, 7])]
        );
        let mixed = format!(
            "{pairs}&comps=GB1,CL%7CES1,IT1&compsmode=anygroups&seasons=2024,2025%7C2022,2023&seasonsmode=anygroups&clubspa=101,103%7C301,302&clubspamode=anygroups"
        );
        for (path, sort) in [("/search", "g"), ("/search/occurrences", "sw")] {
            assert_eq!(
                rows(&pool, path, &format!("{mixed}&sort={sort}"), &["player_id"]).await,
                [json!([1])]
            );
        }
        // Omitting 103 removes the only Champions League game, breaking the competition pair.
        let missing = mixed.replace("clubspa=101,103", "clubspa=101,102");
        assert!(get_rows(&pool, "/search", &missing).await.is_empty());
        let duplicate = format!("clubspf=101,101,102%7C301,999&clubspfmode=anygroups{window}");
        assert_eq!(
            rows(&pool, "/search", &duplicate, &["player_id"]).await,
            [json!([1])]
        );
    }
}
