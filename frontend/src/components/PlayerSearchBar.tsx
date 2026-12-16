import React, {useEffect, useRef, useState} from "react";
import {useNavigate} from "react-router-dom";
import {Player, PlayerAppearance} from "../types/Player";
import {API_BASE_URL} from "../config";
import styles from './PlayerSearchBar.module.css'

const PAGE_SIZE = 10;

interface SearchResults {
    query: string;
    players: Player[];
    nextPage: number | null;
}

async function fetchPlayers(query: string, page: number, signal: AbortSignal): Promise<Player[]> {
    const params = new URLSearchParams({search_name: query, page: String(page), limit: String(PAGE_SIZE)});
    const response = await fetch(`${API_BASE_URL}/players?${params}`, {signal});
    if (!response.ok) {
        throw new Error(`Player search failed (${response.status})`);
    }
    return response.json();
}

interface PlayerSearchBarProps {
    placeHolderText: string;
    linkToPlayer: boolean;
    onSelectPlayer?: (name: string, playerGameData: PlayerAppearance[]) => void;
    onSelectPlayerId?: (playerId: number, playerName: string) => void;
    selectionName?: "last" | "full";
    disabled?: boolean;
    disabledReason?: (playerId: number) => string | undefined;
    inputId?: string;
    onDismiss?: () => void;
    variant?: "inline";
}

const PlayerSearchBar: React.FC<PlayerSearchBarProps> = ({ placeHolderText, linkToPlayer, onSelectPlayer, onSelectPlayerId, selectionName = "last", disabled, disabledReason, inputId, onDismiss, variant }) => {
    const [searchTerm, setSearchTerm] = React.useState('');
    const [results, setResults] = useState<SearchResults>();
    const [loadingMore, setLoadingMore] = useState(false);
    const [loadMoreError, setLoadMoreError] = useState(false);
    const [highlightIndex, setHighlightIndex] = useState(-1);
    const inputRef = useRef<HTMLInputElement>(null);
    const dropdownRef = useRef<HTMLFormElement>(null);
    const itemRefs = useRef<Array<HTMLLIElement | null>>([]);
    const moreRequest = useRef<AbortController | null>(null);
    const navigate = useNavigate();
    const listId = React.useId();
    const query = searchTerm.trim();
    const currentResults = !disabled && results?.query === query ? results : undefined;
    const suggestions = currentResults?.players ?? [];

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setSearchTerm('');
            }
        };

        document.addEventListener('mousedown', handleClickOutside);

        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, []);

    useEffect(() => {
        const handleEscPress = (event: KeyboardEvent) => {
            if (dropdownRef.current && event.key === 'Escape') {
                setSearchTerm('');
            }
        };

        document.addEventListener('keydown', handleEscPress);

        return () => {
            document.removeEventListener('keydown', handleEscPress);
        }
    }, []);

    // Keep the highlighted option in view while arrowing through results.
    useEffect(() => {
        if (highlightIndex >= 0) {
            itemRefs.current[highlightIndex]?.scrollIntoView?.({block: 'nearest'});
        }
    }, [highlightIndex]);

    useEffect(() => {
        setResults(undefined);
        setLoadingMore(false);
        setLoadMoreError(false);
        setHighlightIndex(-1);
        if (disabled || query.length < 2) {
            return;
        }

        const controller = new AbortController();
        const debounce = setTimeout(async () => {
            try {
                const players = await fetchPlayers(query, 0, controller.signal);
                if (controller.signal.aborted) {
                    return;
                }
                setResults({query, players, nextPage: players.length === PAGE_SIZE ? 1 : null});
                // Preselect the top result so Enter immediately confirms it.
                setHighlightIndex(players.length > 0 ? 0 : -1);
            } catch (error) {
                if (!controller.signal.aborted) {
                    console.error('Error fetching player suggestions:', error);
                }
            }
        }, 300);

        return () => {
            clearTimeout(debounce);
            controller.abort();
            moreRequest.current?.abort();
            moreRequest.current = null;
        };
    }, [query, disabled]);

    const loadMorePlayers = async () => {
        if (!currentResults || currentResults.nextPage === null || moreRequest.current) {
            return;
        }

        const {nextPage, players} = currentResults;
        const controller = new AbortController();
        moreRequest.current = controller;
        setLoadingMore(true);
        setLoadMoreError(false);
        inputRef.current?.focus();

        try {
            const page = await fetchPlayers(query, nextPage, controller.signal);
            if (controller.signal.aborted) {
                return;
            }
            const seenIds = new Set(players.map(player => player.player_id));
            const additionalPlayers = page.filter(player => !seenIds.has(player.player_id));
            setResults({
                query,
                players: [...players, ...additionalPlayers],
                nextPage: page.length === PAGE_SIZE ? nextPage + 1 : null,
            });
            if (additionalPlayers.length > 0) {
                setHighlightIndex(players.length);
            }
        } catch (error) {
            if (!controller.signal.aborted) {
                setLoadMoreError(true);
            }
        } finally {
            if (moreRequest.current === controller) {
                moreRequest.current = null;
                setLoadingMore(false);
            }
        }
    }

    const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setSearchTerm(e.target.value);
        setHighlightIndex(-1);
    };

    const handleSuggestionClick = async ({player_id: playerId, first_name, last_name}: Player) => {
        if (disabledReason?.(playerId)) return;
        setSearchTerm('');
        setHighlightIndex(-1);
        onDismiss?.();
        if (linkToPlayer) {
            navigate(`/player/${playerId}`);
            return;
        }
        if (onSelectPlayerId) {
            const name = selectionName === "full" ? [first_name, last_name].filter(Boolean).join(" ") : last_name;
            onSelectPlayerId(playerId, name);
            return;
        }
        const playerGameData = await fetch(`${API_BASE_URL}/players/${playerId}/games`);
        const data: PlayerAppearance[] = await playerGameData.json();
        if (onSelectPlayer) {
            onSelectPlayer(last_name, data);
        }
    };

    const highlightedSuggestion =
        suggestions.length > 0
            ? suggestions[Math.min(Math.max(highlightIndex, 0), suggestions.length - 1)]
            : undefined;

    const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter') {
            return;
        }
        if (suggestions.length === 0) {
            return;
        }
        e.preventDefault();
        if (e.key === 'ArrowDown') {
            setHighlightIndex((index) => Math.min(index + 1, suggestions.length - 1));
        } else if (e.key === 'ArrowUp') {
            setHighlightIndex((index) => Math.max(index - 1, 0));
        } else if (highlightedSuggestion) {
            // Enter confirms the highlighted option; with nothing
            // highlighted the swallowed form submit keeps it a no-op.
            void handleSuggestionClick(highlightedSuggestion);
        }
    };

    return (
        <form
            ref={dropdownRef}
            className={variant === 'inline' ? styles.inline : styles['search-form']}
            // Enter in the input must not natively submit (it appends "?" to
            // the URL and reloads the page): selection happens by clicking
            // or arrowing to a suggestion and pressing Enter.
            onSubmit={(event) => event.preventDefault()}
        >
            <input
                ref={inputRef}
                type="text"
                id={inputId}
                placeholder={placeHolderText}
                value={searchTerm}
                onChange={handleSearchChange}
                onKeyDown={handleInputKeyDown}
                className={styles['search-input']}
                disabled={disabled}
                autoComplete="off"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={suggestions.length > 0}
                aria-controls={listId}
                aria-activedescendant={highlightedSuggestion ? `${listId}-option-${highlightedSuggestion.player_id}` : undefined}
            />
            {variant === 'inline' && <svg className={styles.searchIcon} viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="10.5" cy="10.5" r="6.5"/>
                <path d="m16 16 4 4"/>
            </svg>}

            {suggestions.length > 0 && (
                <div className={styles['header-suggestions-dropdown']} data-player-suggestions>
                    <ul id={listId} role="listbox" className={styles.suggestionsList}>
                        {suggestions.map((suggestion, index) => {
                            const reason = disabledReason?.(suggestion.player_id);
                            return (
                                <li
                                    key={suggestion.player_id}
                                    id={`${listId}-option-${suggestion.player_id}`}
                                    role="option"
                                    aria-disabled={reason ? true : undefined}
                                    aria-selected={!reason && highlightedSuggestion?.player_id === suggestion.player_id}
                                    className={`${styles['header-suggestion-item']} ${highlightedSuggestion?.player_id === suggestion.player_id ? styles['highlighted'] : ''}`}
                                    onClick={() => handleSuggestionClick(suggestion)}
                                    onMouseEnter={() => setHighlightIndex(index)}
                                    ref={(element) => {
                                        itemRefs.current[index] = element;
                                    }}
                                >
                                    <span style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            width: '100%'
                                        }}>
                                        {renderPlayerContent(suggestion)}
                                        {reason && <small className={styles.disabledReason}>{reason}</small>}
                                    </span>
                                </li>
                            );
                        })}
                    </ul>
                    {currentResults?.nextPage != null && (
                        <button type="button" className={styles.showMore} aria-controls={listId}
                            onClick={() => void loadMorePlayers()} disabled={loadingMore}>
                            {loadingMore ? 'Loading players…' : 'Show more players'}
                        </button>
                    )}
                    {loadMoreError && <p className={styles.loadMoreError} role="status">Could not load more players.</p>}
                </div>
            )}
        </form>
    );
};

const renderPlayerContent = (player: Player) => (
    <>
        <img src={`https://flagicons.lipis.dev/flags/4x3/${player.country_code}.svg`}
             alt={player.country_of_citizenship}
             style={{ width: '20px', height: '13px', marginRight: '6px', marginLeft: '6px', borderRadius: 1 }}
        />
        {/*<img src={player.image_url || '/football.png'}*/}
        {/*     alt={`${player.first_name} ${player.last_name}`}*/}
        {/*     style={{ width: '30px', height: '37px', marginRight: '10px', borderRadius: '50%' }}*/}
        {/*/>*/}
        <span>{`${player.first_name} ${player.last_name}`}</span>
    </>
);

export default PlayerSearchBar;
