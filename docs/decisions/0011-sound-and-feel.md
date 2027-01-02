# 0011: Sound, vibration and shaking

## A throw that you hear

- **The moments come from the paths of the dice.** `useThrow` gives `hits` next to `moves`: when each die touches the table, and how hard. So sound and picture cannot drift apart.
- **Sound and vibration get only those hits.** They know no dice, no row and no game, so they cannot give a roll away. There is no special sound for a Yahtzee.
- **More dice give more knocks.** Each knock takes another recording than the one before, a little faster or slower, and louder or softer. That randomness is never used for a roll.
- **All is silent before the dice may be used again,** whatever the length of the throw. The last die lands 100 ms before that, and a knock lasts at most 98 ms. "Faster" stops it within 10 ms, and dice that hurry make no sound. Knocks that wait, see "Less motion", are over after half a second.
- **Dice that roll longer are not a sound that is stretched or repeated.** After two or three hard bounces a die knocks softly each time it rolls onto another side, and when it bumps into another die or the
  rim. Five dice give about 50 knocks in 1.6 seconds and 70 in 2.5. Measured as below, they are at most 1 LU softer than a short throw.
- **The soft knocks are the same ten recordings, played softly.** We looked for real soft ones, but only felt had enough that stand free, and they are about as high.
- **A long throw keeps 65 ms between two pulses of the motor,** and of two close hits the harder one is felt. Otherwise many hits run together into buzzes of a tenth of a second, and you feel no single die. Chromium drops everything after 99 numbers
  (`kVibrationPatternLengthMax` in its `vibration_controller.cc`). A long throw stays below that.
- **Less motion** puts the dice down: one soft knock each, within 100 ms. Those dice do not move on the screen, so when the browser has to start its sound first, all five may come up to 0.3 seconds later.
  That is still long before the dice may be used again.
- **The leather cup** also rattles before the dice land.

## The sets

- **One WAV of 43 KB for each recorded set:** ten knocks of 90 ms, 24 kHz, one channel. Together 173 KB. Every browser plays it. Ogg would be a quarter of that, but an
  iPhone plays it only from iOS 18.4. Only the chosen set is loaded. Arcade is made in code.
- **All recordings are CC0.** Their pages, authors, licences and the date that we read them are in `scripts/sounds/cuts.ts`, and `CREDITS.md` names them.
- **`node scripts/sounds.ts <folder>` makes the files again** from the sources, which are not in the repo. A cut starts at one knock and ends before the next. Most of Freesound needs an account for the original, so
  we use the MP3 that it plays to everyone.
- **Equally loud is one number for each set,** `LOUDNESS`. We played throws of five dice in Chromium and measured them by ITU-R BS.1770: all came to about -30 LUFS. Measure in a browser, because it softens high sounds when it changes the speed. The same number for arcade is a third of that for wood. An ear may
  want other numbers: change them there. A test checks that nothing is louder than a speaker can do.

## What a browser allows

- **Sound starts only after a tap.** `AudioContext` is made in the first `pointerup`, `click` or `keydown`, never for "None". What could not be heard in time is not caught up, except dice that
  are put down, as above. Making it before the tap does not help: in Playwright's browsers Firefox then still took up to 0.7 seconds, and WebKit up to 0.5 instead of 0.05.
- **A hidden page is silent,** and nothing waits for it to be seen again. After a call or another app, the next tap brings the sound back.
- **Silent mode and other people's music:** on an iPhone we ask for `ambient`, which follows the silent switch and mixes. On Android the media volume decides, because a web page cannot read silent mode.
  We expect that music plays on there, but have no proof yet.
- **Vibration is for the throw of a person,** not of a bot. Online it must be for the person on this device only, so step 2 has to change that ([0018](0018-online-games.md)). In silent mode Chrome on Android does not vibrate. An iPhone never does in the browser.
- **A switch shows only with a finger as the main pointer.** Chrome on a laptop also has `navigator.vibrate`.

## Shaking

- **Three swings of at least 14 m/s² within 600 ms, each against the one before.** Then there must be 400 ms below 10 m/s² before the next shake. So a long shake is one roll, and you can shake again while you walk.
- **Tested with made-up movement, and once with real movement:** 100 minutes of walking and stairs by 30 people gave no shake. That is the
  [data of UCI](https://archive.ics.uci.edu/dataset/240/human+activity+recognition+using+smartphones) (CC BY 4.0), from a phone on the waist. It is not in the repo. Running can give one.
- **A shake only presses "Roll", never "Use saved roll",** because a saved roll cannot be given back. It does nothing with a row selected, under a menu, during a throw or on the turn of a bot.
- **It never rolls five of a kind away.** People wave their phone in joy. The button still can.
- **Movement is looked at and forgotten.** It is never saved, logged or sent.
- **The question of an iPhone** comes with the switch. It can forget the answer, so it comes again at the first tap in a game. After a "no" the choice stays, and the settings say why nothing happens.
  Chrome has that function too, so we first ask without a tap. A refusal or "prompt" means that the question is open. Then the switch shows, also on a phone without the sensor, because
  nothing can tell before the answer.

## In the Android app

The browser version of all three works in its WebView, with the permission `VIBRATE`. The tests in an emulator check that they reach Android. Android counts the vibration as touch feedback, so
someone who switched that off on the phone feels nothing.
