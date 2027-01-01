import { render } from 'preact';
import './main.css';

/** A first page to build and test on. The menus replace it. */
function App() {
  return (
    <main>
      <h1>Yahtzee</h1>
      <p>Version 2.0 is being built.</p>
    </main>
  );
}

render(<App />, document.getElementById('app') as HTMLElement);
