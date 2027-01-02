import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { Dice } from '../game/index.ts';
import type { DiceSkin } from './dice/index.ts';
import { DiePicture } from './dice/index.ts';
import { Icon } from './icons.tsx';
import { scrollClear } from './last-input.ts';
import './page.css';

/** A screen that fills the window: a coloured part with what it is about, and the rest on paper. */
export const Page = (props: { hero: ComponentChildren; children?: ComponentChildren }) => (
  <main class="page">
    <header class="page-hero">{props.hero}</header>
    {props.children && <div class="page-body">{props.children}</div>}
  </main>
);

type MenuPageProps = {
  /** For a page with a style of its own. */
  class?: string;
  title: string;
  /** Under the title, if there is room. */
  hero: ComponentChildren;
  /** Shows `hero` on a phone too, and keeps it in view. */
  showsHero?: boolean;
  onBack: () => void;
  /** Stays in view at the bottom. */
  foot?: ComponentChildren;
  children: ComponentChildren;
};

/** A page that you can scroll, with a way back. */
export const MenuPage = ({
  class: className = '',
  title,
  hero,
  showsHero,
  onBack,
  foot,
  children,
}: MenuPageProps) => (
  <main class={`menu-page ${showsHero ? 'menu-page-tall' : ''} ${className}`}>
    <header class="menu-head">
      <div class="menu-bar">
        <button type="button" class="round-button" aria-label="Back" onClick={onBack}>
          <Icon name="back" size={22} />
        </button>
        <PageTitle>{title}</PageTitle>
      </div>
      <div class="menu-hero">{hero}</div>
    </header>
    <div class="menu-paper">
      <div class="menu-body" onFocusIn={scrollClear}>
        {children}
      </div>
      {foot && <div class="menu-foot">{foot}</div>}
    </div>
  </main>
);

/** For a title that takes the focus when its page opens, so a screen reader says where you are. */
export function useFocusOnOpen() {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return title;
}

export function PageTitle({ children }: { children: ComponentChildren }) {
  const title = useFocusOnOpen();
  return (
    <h1 class="page-title" tabIndex={-1} ref={title}>
      {children}
    </h1>
  );
}

export const PageButtons = ({ children }: { children: ComponentChildren }) => (
  <div class="page-buttons">{children}</div>
);

/** A line that opens something. */
export const LinkLine = (props: { name: string; hint?: string; onClick: () => void }) => (
  <button type="button" class="line link-line" onClick={props.onClick}>
    <span>
      {props.name}
      {props.hint && <small>{props.hint}</small>}
    </span>
    <Icon name="next" size={18} />
  </button>
);

const ANGLES = [-5, 4, -3, 6, -4] as const;
export const SOME_DICE: Dice = [5, 3, 6, 2, 4];

/** Five dice, only to look at. The parent gives their size as `--die-size`. */
export const DiceRow = (props: { dice: Dice; skin: DiceSkin; held?: readonly boolean[] }) => (
  <span class="dice-row">
    {ANGLES.map((angle, index) => (
      <DiePicture
        key={angle}
        index={index}
        value={props.dice[index] ?? 1}
        skin={props.skin}
        angle={angle}
        held={props.held?.[index] ?? false}
      />
    ))}
  </span>
);
