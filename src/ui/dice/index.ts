/** The dice. Both looks use only this. See decision 0008. */
export { DiePicture, DieView } from './die-view.tsx';
export type { DiceColour, DiceMaterial, DiceSkin } from './skins.ts';
export { DICE_COLOURS, DICE_MATERIALS } from './skins.ts';
export type { Hit } from './throw.ts';
export { hitsOf, hitsOfDice, planMove, putDown, REACH, THROW_MS } from './throw.ts';
export { useThrow } from './use-throw.ts';
