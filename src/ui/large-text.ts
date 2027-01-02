import { createContext } from 'preact';
import { useContext, useLayoutEffect, useRef, useState } from 'preact/hooks';
import './large-text.css';

/** Up to this much larger, a game fits in its normal layout. */
const NORMAL_UP_TO = 1.3;
/** Less than this is rounding. */
const LARGER_FROM = 1.05;
/** The size of the letter that is measured, as in the style sheet. */
const RULER = 20;

const NORMAL = { text: 1, em: 1 };

const LargeText = createContext(false);
export const LargeTextProvider = LargeText.Provider;
/** If the device makes text so large that the screens need another layout. */
export const useLargeText = () => useContext(LargeText);

/**
 * How much larger the device or the browser makes text, and only text: 2 is 200 %. Nothing in CSS
 * tells, so the element with `ruler` holds one letter of a known size. It is also `1em` wide, because in
 * Firefox an `em` grows with the text, and in other browsers it does not.
 */
export function useTextScale() {
  const ruler = useRef<HTMLElement>(null);
  const [scales, setScales] = useState(NORMAL);
  useLayoutEffect(() => {
    const element = ruler.current;
    if (!element) return;
    const measure = () => {
      const { height, width } = element.getBoundingClientRect();
      const scaleOf = (size: number) => Math.round((100 * size) / RULER) / 100;
      // Without a size, such as in a page that is hidden, nothing is known.
      if (height > 0) setScales({ text: scaleOf(height), em: scaleOf(width) });
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  const isLarge = scales.text > NORMAL_UP_TO;
  /** For `large-text.css`. */
  const classes = `${scales.text >= LARGER_FROM ? 'larger-text' : ''} ${isLarge ? 'large-text' : ''}`;
  return { ruler, scales, isLarge, classes };
}
