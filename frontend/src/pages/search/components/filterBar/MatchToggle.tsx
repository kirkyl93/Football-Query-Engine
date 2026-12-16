import {Fragment, type ReactNode} from "react";
import styles from "./MatchToggle.module.css";

export interface MatchOptions<T> {
    values: T[];
    // In Groups mode, all means every member within a group is required.
    all: boolean;
    groups?: T[][];
    onChange: (values: T[], all: boolean, groups?: T[][]) => void;
}

export interface PickerProps<T> {
    label: string;
    values: T[];
    onChange: (values: T[]) => void;
}

export function matchSummary<T>(match: MatchOptions<T> | undefined, summary: string) {
    if (match?.groups) return (match.all ? "Any of " : "All ") + match.groups.length + " groups";
    return match?.all ? "All · " + summary : summary;
}

export function MatchToggle<T>({label, match, picker}: {
    label: string;
    match?: MatchOptions<T>;
    picker: (props: PickerProps<T>) => ReactNode;
}) {
    if (!match || (!match.groups && !match.values.length)) return null;
    const {values, all, groups, onChange} = match;
    const update = (next: T[][]) => onChange([...new Set(next.flat())], !!groups && all, next.length > 1 ? next : undefined);
    const start = () => update([values.slice(0, 1), values.slice(1)]);
    return <>
        <div className={styles.toggle} role="group" aria-label={"Match " + label}>
            {values.length > 1 || groups ? <>
                <button type="button" aria-pressed={!groups && !all} onClick={() => onChange(values, false)}>Any (OR)</button>
                <button type="button" aria-pressed={!groups && all} onClick={() => onChange(values, true)}>All (AND)</button>
                <button type="button" aria-pressed={!!groups} onClick={() => { if (!groups) start(); }}>Groups</button>
            </> : <button type="button" onClick={start}>Create groups</button>}
        </div>
        {groups && <div className={styles.editor}>
            <div className={styles.toggle} role="group" aria-label={"Match groups for " + label}>
                <button type="button" aria-pressed={!all} onClick={() => onChange(values, false, groups)}>All groups</button>
                <button type="button" aria-pressed={all} onClick={() => onChange(values, true, groups)}>Any group</button>
            </div>
            <p>{all ? "Match every choice in at least one group." : "Match at least one choice in every group."}</p>
            {groups.map((group, index) => {
                const name = label + " group " + (index + 1);
                return <Fragment key={index}>
                    {index > 0 && <div className={styles.connector}>{all ? "OR" : "AND"}</div>}
                    <div className={styles.group} role="group" aria-label={name}>
                        <div className={styles.header}>
                            <strong>Group {index + 1}{group.length > 1 && (all ? " · AND" : " · OR")}</strong>
                            <button type="button" aria-label={"Remove " + name}
                                onClick={() => update(groups.filter((_, i) => i !== index))}>Remove</button>
                        </div>
                        {picker({label: name, values: group, onChange: next =>
                            update(groups.map((current, i) => i === index ? next : current))})}
                    </div>
                </Fragment>;
            })}
            <button type="button" className={styles.add} disabled={groups.some(group => !group.length)}
                onClick={() => update([...groups, []])}>+ Add another group</button>
        </div>}
    </>;
}

export function GroupSelect<T extends string | number>({options, label, values, onChange, name}: PickerProps<T> & {
    options: T[];
    name: (value: T) => string;
}) {
    return <>
        <select aria-label={label} value="" onChange={event => {
            const option = options.find(value => String(value) === event.target.value);
            if (option !== undefined) onChange([...values, option]);
        }}>
            <option value="" disabled>Add a choice…</option>
            {options.filter(value => !values.includes(value)).map(value =>
                <option key={value} value={value}>{name(value)}</option>)}
        </select>
        <div className={styles.choices}>
            {values.map(value => <button type="button" key={value} aria-label={"Remove " + name(value)}
                onClick={() => onChange(values.filter(item => item !== value))}>{name(value)} ×</button>)}
        </div>
    </>;
}
