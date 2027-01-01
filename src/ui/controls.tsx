import type { ComponentChildren } from 'preact';
import './controls.css';
import { Icon } from './icons.tsx';

type Named = { name: string; hint?: string | undefined };

/** A line with a switch. What it does stands below its name. */
export const Switch = (
  props: Named & { checked: boolean; onChange: (checked: boolean) => void },
) => (
  <label class="line">
    <span>
      {props.name} {props.hint && <small>{props.hint}</small>}
    </span>
    <span class="switch">
      <input
        type="checkbox"
        checked={props.checked}
        onChange={(event) => props.onChange(event.currentTarget.checked)}
      />
      <span />
    </span>
  </label>
);

type PickProps<T extends string> = {
  label: string;
  value: T;
  options: readonly (readonly [value: T, name: string])[];
  onChange: (value: T) => void;
};

/** The list of the device itself, which works everywhere. */
export const Pick = <T extends string>({ label, value, options, onChange }: PickProps<T>) => (
  <span class="pick">
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value as T)}
    >
      {options.map(([each, name]) => (
        <option key={each} value={each} selected={each === value}>
          {name}
        </option>
      ))}
    </select>
    <Icon name="down" size={16} />
  </span>
);

/** One of several pictures. */
export const Choice = (props: {
  group: string;
  label: string;
  class: string;
  checked: boolean;
  onChoose: () => void;
  children: ComponentChildren;
}) => (
  <label class={`choice ${props.class}`}>
    <input
      type="radio"
      name={props.group}
      aria-label={props.label}
      checked={props.checked}
      onChange={props.onChoose}
    />
    {props.children}
  </label>
);
