import type { CSSProperties } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Die } from '../../game/index.ts';
import './dice.css';
import { type DiceSkin, drawFace, drawInside, drawPip, shadowTint } from './skins.ts';
import { FACES, type Move, middle } from './throw.ts';

type Props = {
  /** Its place among the five dice, from 0. */
  index: number;
  /** `null` before the first roll of a turn: a blank die. */
  value: Die | null;
  held: boolean;
  skin: DiceSkin;
  /** How it lies on the table, in degrees. Never turn the die in another way. */
  angle?: number;
  /** From `useThrow`. */
  move?: Move | null | undefined;
  /** Without it, the die cannot be held or let go now. */
  onTap?: (() => void) | undefined;
};

/**
 * One die, as a button that is pressed while the die is held. The parent places it, and gives its
 * size as `--die-size`. See "A parent" in decision 0008 for what the parents must not do.
 */
export function DieView({ index, value, held, skin, angle = 0, move, onTap }: Props) {
  // A die that appears halfway a throw lies still.
  const [moveAtMount] = useState(move);
  const moving = move && move !== moveAtMount && value ? move : null;
  const shadow = useRef<HTMLSpanElement>(null);
  const body = useRef<HTMLSpanElement>(null);
  const cube = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    if (!moving) return;
    const running = [
      play(shadow.current, moving, shadowFrame),
      play(body.current, moving, bodyFrame),
      play(cube.current, moving, cubeFrame),
      body.current?.animate({ opacity: [0, 1] }, 80),
    ];
    return () => {
      for (const animation of running) animation?.cancel();
    };
  }, [moving]);

  return (
    <button
      type="button"
      class={moving ? 'die die-moving' : 'die'}
      aria-label={`Die ${index + 1}: ${moving ? 'rolling' : (value ?? 'not rolled')}`}
      aria-pressed={held}
      aria-disabled={!onTap}
      onClick={onTap}
      style={{ '--angle': `${angle}deg`, '--tint': shadowTint(skin) } as CSSProperties}
    >
      <span class="die-shadow" aria-hidden="true" ref={shadow} />
      <span class="die-bar" aria-hidden="true" />
      <span class="die-body" aria-hidden="true" ref={body}>
        <span class="die-angle">
          {moving && value ? (
            <span class="die-cube" ref={cube}>
              <Cube value={value} index={index} skin={skin} />
            </span>
          ) : (
            <Face value={value} index={index} skin={skin} />
          )}
        </span>
      </span>
    </button>
  );
}

/** A picture of a die, where nothing can be done with it. The text next to it says what it shows. */
export function DiePicture({
  value,
  skin,
  index = 0,
  held = false,
  angle = 0,
}: Pick<Props, 'skin'> & Partial<Pick<Props, 'index' | 'held' | 'angle'>> & { value: Die }) {
  return (
    <span
      class={`die die-picture ${held ? 'die-held' : ''}`}
      aria-hidden="true"
      style={{ '--angle': `${angle}deg`, '--tint': shadowTint(skin) } as CSSProperties}
    >
      <span class="die-shadow" />
      <span class="die-bar" />
      <span class="die-body">
        <span class="die-angle">
          <Face value={value} index={index} skin={skin} />
        </span>
      </span>
    </span>
  );
}

const PIPS: Record<Die, readonly (readonly [number, number])[]> = {
  1: [[50, 50]],
  2: [
    [25, 25],
    [75, 75],
  ],
  3: [
    [25, 25],
    [50, 50],
    [75, 75],
  ],
  4: [
    [25, 25],
    [75, 25],
    [25, 75],
    [75, 75],
  ],
  5: [
    [25, 25],
    [75, 25],
    [50, 50],
    [25, 75],
    [75, 75],
  ],
  6: [
    [25, 25],
    [75, 25],
    [25, 50],
    [75, 50],
    [25, 75],
    [75, 75],
  ],
};

type FaceProps = { value: Die | null; index: number; skin: DiceSkin; transform?: string };

function Face({ value, index, skin, transform }: FaceProps) {
  const style = { ...drawFace(skin, ((value ?? 0) * 5 + index * 7) % 12), transform };
  return (
    <span class="die-face" style={style}>
      {value &&
        PIPS[value].map(([left, top]) => (
          <span
            key={`${left} ${top}`}
            class="die-pip"
            style={{ left: `${left}%`, top: `${top}%`, ...drawPip(skin) }}
          />
        ))}
    </span>
  );
}

/** The whole die, turned so that `value` is in front. The throw turns it more, and back to this. */
function Cube({ value, index, skin }: { value: Die; index: number; skin: DiceSkin }) {
  const [x, y] = FACES[value];
  return (
    <span class="die-cube" style={{ transform: `rotateY(${-y}deg) rotateX(${-x}deg)` }}>
      {([1, 2, 3, 4, 5, 6] as const).map((face) => {
        const turn = `rotateX(${FACES[face][0]}deg) rotateY(${FACES[face][1]}deg)`;
        return [
          <span
            key={`inside ${face}`}
            class="die-inside"
            style={{ ...drawInside(skin), transform: `${turn} translateZ(.465em)` }}
          />,
          <Face
            key={face}
            value={face}
            index={index}
            skin={skin}
            transform={`${turn} translateZ(.5em)`}
          />,
        ];
      })}
    </span>
  );
}

type Draw = (pose: Move['poses'][number]) => Keyframe;
const bodyFrame: Draw = (pose) => {
  const [x, y] = middle(pose);
  return { transform: `translate(${x}em, ${y}em) scale(${1 + pose.height * 0.14})` };
};
const cubeFrame: Draw = ({ turn }) => {
  if (turn.length === 3) {
    const [z, x, y] = turn;
    return { transform: `rotateZ(${z}deg) rotateX(${x}deg) rotateY(${y}deg)` };
  }
  // CSS wants the columns one after the other.
  const columns = [0, 1, 2].map((column) => [0, 3, 6].map((row) => turn[row + column]?.toFixed(5)));
  return { transform: `matrix3d(${columns.map((column) => `${column},0`).join()},0,0,0,1)` };
};
const shadowFrame: Draw = ({ x, y, height }) => ({
  transform: `translate(${x + height * 0.1}em, ${y + height * 0.2}em) scale(${1 - height * 0.2})`,
  opacity: 1 - height * 0.5,
});

/** It ends where the die already is, so it does not have to hold on to its last frame. */
function play(element: HTMLElement | null, { ms, poses }: Move, draw: Draw) {
  return element?.animate(
    poses.map((pose) => ({ ...draw(pose), offset: pose.at, easing: pose.easing })),
    { duration: ms, fill: 'backwards' },
  );
}
