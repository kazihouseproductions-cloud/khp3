// @ts-check
import { useId, useRef, useState, useEffect } from "react";
import { Check, ChevronDown } from "lucide-react";
import { filterChoices } from "./task-views.mjs";
import { Avatar } from "./shared";

export function TaskPicker({
  label,
  placeholder,
  options,
  value,
  onChange,
  people = false,
}) {
  const list = useId();
  const input = useRef(null);
  const [query, write] = useState(null);
  const [index, point] = useState(0);
  const shown = query !== null;
  const selected = options.find(([key]) => key === value);
  const matches = filterChoices(options, query || "");
  const active = matches.length ? Math.min(index, matches.length - 1) : -1;
  const option = list + "-" + active;
  useEffect(() => {
    if (shown && active >= 0)
      document.getElementById(option)?.scrollIntoView({ block: "nearest" });
  }, [shown, option, active]);
  function start() {
    write("");
    point(Math.max(0, options.indexOf(selected)));
  }
  function choose(row) {
    write(null);
    if (row) onChange(row[0]);
  }
  return (
    <span className="taskPicker">
      <input
        ref={input}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-label={label}
        aria-expanded={shown}
        aria-controls={shown ? list : undefined}
        aria-activedescendant={shown && active >= 0 ? option : undefined}
        aria-autocomplete="list"
        placeholder={placeholder}
        value={shown ? query : selected?.[1] || ""}
        onFocus={(e) => e.target.select()}
        onClick={() => {
          if (!shown) start();
        }}
        onBlur={() => write(null)}
        onChange={(e) => {
          write(e.target.value);
          point(0);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!shown) start();
            else if (matches.length)
              point(
                (active + (e.key === "ArrowDown" ? 1 : -1) + matches.length) %
                  matches.length,
              );
          } else if (shown && e.key === "Enter") {
            e.preventDefault();
            if (active >= 0) choose(matches[active]);
          } else if (shown && e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            write(null);
            requestAnimationFrame(() => input.current?.select());
          }
        }}
      />
      <ChevronDown aria-hidden="true" size={15} />
      {shown && (
        <span
          className="pickerList"
          id={list}
          role="listbox"
          aria-label={label}
        >
          {matches.map(([key, title, detail], i) => (
            <span
              role="option"
              aria-selected={key === value}
              id={list + "-" + i}
              key={key}
              className={i === active ? "highlight" : ""}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.preventDefault();
                choose(matches[i]);
              }}
            >
              {people && key && <Avatar u={key} s={25} />}
              <span>
                {title}
                {detail && <small>{detail}</small>}
              </span>
              {key === value && <Check size={15} aria-hidden="true" />}
            </span>
          ))}
          {!matches.length && <span role="status">No matches found.</span>}
        </span>
      )}
    </span>
  );
}
