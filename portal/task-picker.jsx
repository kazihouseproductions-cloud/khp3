// @ts-check
import { ChoicePicker } from "./choice-picker";
import { Avatar } from "./shared";

export function TaskPicker({
  label,
  placeholder,
  options,
  value,
  onChange,
  people = false,
}) {
  return (
    <ChoicePicker
      label={label}
      placeholder={placeholder}
      options={options}
      value={value}
      onChange={onChange}
      renderIcon={people ? (id) => <Avatar u={id} s={25} /> : undefined}
    />
  );
}
