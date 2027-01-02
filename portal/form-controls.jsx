import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export function Btn({
  icon: I = null,
  children = null,
  className = "",
  label = undefined,
  ...rest
}) {
  return (
    <button
      type="button"
      className={"btn " + className + (children ? "" : " square")}
      title={label}
      aria-label={label}
      {...rest}
    >
      {I && <I size={16} />} {children}
    </button>
  );
}

export function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Select({
  options,
  value,
  onChange,
  label = undefined,
  first = undefined,
  disabled = false,
}) {
  return (
    <select
      aria-label={label}
      disabled={disabled}
      value={value || ""}
      onChange={(e) => onChange(e.target.value)}
    >
      {first && <option value="">{first}</option>}
      {options.map((o) => {
        let [v, n] = Array.isArray(o) ? o : [o, o];
        return (
          <option key={v} value={v}>
            {n}
          </option>
        );
      })}
    </select>
  );
}

export function PasswordField({
  label,
  value,
  set,
  current = false,
  maxLength = undefined,
}) {
  const id = useId();
  const [visible, toggle] = useState(false);
  return (
    <div className="field">
      <span>
        <label htmlFor={id}>{label}</label>
      </span>
      <div className="secret">
        <input
          id={id}
          type={visible ? "text" : "password"}
          required
          autoComplete={current ? "current-password" : "new-password"}
          maxLength={maxLength}
          value={value}
          onChange={(e) => set(e.target.value)}
        />
        <Btn
          className="ghost"
          aria-controls={id}
          icon={visible ? EyeOff : Eye}
          label={(visible ? "Hide " : "Show ") + label.toLowerCase()}
          onClick={() => toggle(!visible)}
        />
      </div>
    </div>
  );
}
