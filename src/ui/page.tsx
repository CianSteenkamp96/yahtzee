import type { ComponentChildren } from 'preact';
import './page.css';

/** Every screen around the game: a coloured part with what it is about, and the rest on paper. */
export const Page = (props: { hero: ComponentChildren; children?: ComponentChildren }) => (
  <main class="page">
    <header class="page-hero">{props.hero}</header>
    {props.children && <div class="page-body">{props.children}</div>}
  </main>
);

export const PageButtons = ({ children }: { children: ComponentChildren }) => (
  <div class="page-buttons">{children}</div>
);
