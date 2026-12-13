import {Navigate, Route, Routes, useLocation} from "react-router-dom";
import Search from "../pages/search/Search";
import Player from "../pages/player/Player";
import HomePage from "../pages/home/HomePage";
import {CAREER_ARCHIVE, CAREER_GAME, GamesPage, QuizArchive, WEEKLY_ARCHIVE, WEEKLY_QUIZ, WeeklyQuizPage} from "../pages/games/Games";
import {QuizOwnerPage} from "../pages/games/QuizOwner";
import {CareerQuizPage} from "../pages/games/CareerQuiz";

const SearchRoute = () => {
    const location = useLocation();
    // Bare `/` (no query params) is the landing page. Any query string
    // switches to the search view, whose state lives in the URL.
    if (!new URLSearchParams(location.search).toString()) {
        return <HomePage />;
    }
    return <Search />;
};

const LEGACY_QUIZ = "/games/daily-quiz";

const LegacyQuizRedirect = () => {
    const {pathname, search, hash} = useLocation();
    return <Navigate replace to={{
        pathname: WEEKLY_QUIZ + pathname.slice(LEGACY_QUIZ.length),
        search,
        hash,
    }}/>;
};

const AppRoutes = () => {
    return (
        <Routes>
            <Route path="/" element={<SearchRoute />}/>
            <Route path="/player/:playerId" element={<Player/>}/>
            <Route path="/games" element={<GamesPage/>}/>
            <Route path={CAREER_GAME} element={<CareerQuizPage/>}/>
            <Route path={CAREER_ARCHIVE} element={<QuizArchive game="career"/>}/>
            <Route path={CAREER_ARCHIVE + "/:quizKey"} element={<CareerQuizPage/>}/>
            <Route path={WEEKLY_QUIZ} element={<WeeklyQuizPage/>}/>
            <Route path={WEEKLY_ARCHIVE} element={<QuizArchive/>}/>
            <Route path={WEEKLY_ARCHIVE + "/:quizKey"} element={<WeeklyQuizPage/>}/>
            <Route path={LEGACY_QUIZ + "/*"} element={<LegacyQuizRedirect/>}/>
            <Route path="/admin" element={<QuizOwnerPage/>}/>
        </Routes>
    );
};

export default AppRoutes;
