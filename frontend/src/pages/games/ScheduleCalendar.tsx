import {useEffect, useState} from "react";
import {quizRequest} from "./api";
import games from "./Games.module.css";
import styles from "./ScheduleCalendar.module.css";

interface Schedule {
    today: string;
    weekly: string[];
    career: string[];
    careerPlayerIds: number[];
}

interface Props {
    owner: string;
    game: "weekly" | "career";
    label: string;
    value: string;
    saved?: string;
    disabled: boolean;
    onCareerPlayers?: (ids: number[]) => void;
    onChange: (date: string) => void;
}

const monthName = new Intl.DateTimeFormat("en-GB", {month: "long", year: "numeric", timeZone: "UTC"});
const weekdays = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

export function ScheduleCalendar({owner, game, label, value, saved, disabled, onChange, onCareerPlayers}: Props) {
    const [schedule, setSchedule] = useState<Schedule>();
    const [month, setMonth] = useState(value.slice(0, 7));
    const [error, setError] = useState("");
    const [retry, setRetry] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        void quizRequest<Schedule>("/owner/calendar", owner, undefined, controller.signal).then(
            data => {
                if (controller.signal.aborted) return;
                setSchedule(data);
                onCareerPlayers?.(data.careerPlayerIds);
            },
            reason => { if (!controller.signal.aborted) setError(reason.message); },
        );
        return () => controller.abort();
    }, [owner, retry, onCareerPlayers]);

    useEffect(() => {
        if (saved) setSchedule(previous => previous && {
            ...previous, [game]: [...previous[game], saved],
        });
    }, [game, saved]);

    if (error) return <div role="alert" className={games.adminError}>
        Could not load scheduled dates. {error} <button type="button" onClick={() => {
            setError("");
            setRetry(count => count + 1);
        }}>Retry</button>
    </div>;
    if (!schedule) return <span role="status">Loading scheduled dates?</span>;

    const booked = new Set(schedule[game]);
    const visible = month || schedule.today.slice(0, 7);
    const first = new Date(visible + "-01T00:00:00Z");
    const heading = monthName.format(first);
    const offset = (first.getUTCDay() + 6) % 7;
    const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();

    function move(delta: number) {
        first.setUTCMonth(first.getUTCMonth() + delta);
        setMonth(first.toISOString().slice(0, 7));
    }

    return <div className={styles.calendar} role="group" aria-label={label}>
        <div>{label}</div>
        <div className={styles.month}>
            <button type="button" aria-label="Previous month" onClick={() => move(-1)}>&lsaquo;</button>
            <strong aria-live="polite">{heading}</strong>
            <button type="button" aria-label="Next month" onClick={() => move(1)}>&rsaquo;</button>
        </div>
        <div className={styles.days}>
            {weekdays.map(day => <span key={day} aria-hidden="true">{day}</span>)}
            {Array.from({length: days}, (_, index) => {
                const day = index + 1;
                const date = visible + "-" + String(day).padStart(2, "0");
                const taken = booked.has(date);
                return <button type="button" key={date}
                    style={index === 0 ? {gridColumnStart: offset + 1} : undefined}
                    aria-label={day + " " + heading + (taken ? ", scheduled" : "")}
                    aria-pressed={date === value}
                    className={taken ? styles.booked : undefined}
                    disabled={disabled || taken || date < schedule.today}
                    onClick={() => onChange(date)}>
                    {day}{taken && <span aria-hidden="true">&#10003;</span>}
                </button>;
            })}
        </div>
        <div className={styles.legend}>
            <span>&#10003; Scheduled</span>
            {value && <span>Selected {value.split("-").reverse().join("/")}</span>}
        </div>
    </div>;
}
