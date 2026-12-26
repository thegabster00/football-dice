# Dice

Every dice sport in one app: football, basketball and baseball, with boxing coming next. The home screen is a magazine cover written from your last game.

## Install on iPhone or iPad

Open the site in Safari, tap **Share**, then **Add to Home Screen**. It runs full-screen and works offline after the first visit.

## Moving records from the separate apps

In each old app, open **Records** and save a backup file. In this app, open **Settings**, tap **Choose** next to Restore, and pick the files. You can pick all of them at once, and restoring the same file twice adds nothing.

Unfinished games don't move. Football's hours, season and custom squares aren't in the old Football app's file either.

## Files

- `index.html`: the home screen (Games, Records, Settings)
- `shared.js`: the shared sound switch and player names
- `football/`, `basketball/`, `baseball/`: each game, with its own rules, look and sounds
- `football/online.html`: online football, made from `football/index.html` by running `python3 online/build.py` inside `football/`
- `sw.js`: offline caching. Raise the number in `V` when sounds, icons or fonts change
- `fonts/`: Archivo, under the SIL Open Font License (`fonts/OFL.txt`)

## Storage

Each sport keeps its own records on the device: `fd.` football, `bd.` basketball, `bsb.` baseball. Shared settings use `dice.`.

## Adding a sport

Put it in its own folder, then add a line to `SPORTS` in `index.html`, its prefix to `PRE` in `shared.js`, and its files to `sw.js`.

## Credits

Football Dice is a fan-made tracker for the tabletop game by The Board Haus and is not affiliated with it. Sounds are real recordings; the credits are below.

### Football sounds

Real recordings from Freesound, all public domain (CC0), trimmed into `sounds/` and evened out in volume:

- Whistles: [Referee whistle sound](https://freesound.org/people/Rosa-Orenes256/sounds/538422/) by Rosa-Orenes256; [Referee whistle blow, gymnasium](https://freesound.org/people/SpliceSound/sounds/218318/) by SpliceSound
- Kicks: [Soccer Ball Kick](https://freesound.org/people/bittermelonheart/sounds/555042/) by bittermelonheart; [Soccer Kick](https://freesound.org/people/musita182/sounds/261267/) by musita182
- Tackle: [Body Hitting Stage](https://freesound.org/people/genel/sounds/395025/) by genel
- Dice: [Rolling Dice](https://freesound.org/people/qubodup/sounds/189321/) by qubodup
- Coin toss: [Coin Flip Ping](https://freesound.org/people/el_boss/sounds/677853/) by el_boss
- Touchdown: [Air Horn Hype](https://freesound.org/people/zar.265/sounds/581334/) by zar.265
- Missed kicks (doink off the upright): [hit - metallic - basketball hoop pipe 01](https://freesound.org/people/Anthousai/sounds/406490/) by Anthousai
- Kickoff: [DRUMLINE](https://freesound.org/people/exxocar/sounds/760376/) by exxocar

The chimes (first downs, field goals, extra points, your turn) are made in the browser.

### Basketball sounds

Swish: [Basketball Net Swish Sound](https://freesound.org/people/Hann90/sounds/518048/) by Hann90, public domain (CC0), three takes cut out.

Rim: [basketball.wav](https://freesound.org/people/reedhos/sounds/244348/) by reedhos, public domain (CC0), three takes cut out.

Crowd: [cheering and clapping crowd 2](https://freesound.org/people/AlaskaRobotics/sounds/221567/) by AlaskaRobotics, public domain (CC0), trimmed.

Cash register sound: [Cash Register Purchase](https://freesound.org/people/Zott820/sounds/209578/) by Zott820, public domain (CC0), trimmed and re-encoded. It is mixed from [184438](https://freesound.org/people/CapsLok/sounds/184438/) by CapsLok (CC0), [142895](https://freesound.org/people/ceremonialchapstick/sounds/142895/) by ceremonialchapstick (CC0) and [coinbank.wav](https://freesound.org/people/UncleSigmund/sounds/36328/) by UncleSigmund ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).

### Baseball sounds

Every sound is a real recording from Freesound, trimmed and re-encoded.

- Bat: [Hitting baseball w. wooden bat.wav](https://freesound.org/people/CGEffex/sounds/93136/) by CGEffex ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), four hits cut out
- Glove: [Baseball Into Glove.aif](https://freesound.org/people/keus92/sounds/432502/) by keus92 (CC0)
- Umpire: [American Baseball The Umpire.wav](https://freesound.org/people/jcookvoice/sounds/625473/) by jcookvoice (CC0)
- Organ: [baseball organ](https://freesound.org/people/treblebooster/sounds/151373/), recorded at Wrigley Field, by treblebooster (CC0)
- Home run crowd: [Crowd and field noise before and during homerun hit](https://freesound.org/people/bmadore/sounds/691975/) by bmadore (CC0)
- Applause: [BaseballGameApplause.wav](https://freesound.org/people/eeease/sounds/354056/) by eeease (CC0)
- Unhappy crowd: [S30-19 Unhappy baseball crowd.wav](https://freesound.org/people/craigsmith/sounds/675066/) by craigsmith (CC0)
- Dice: [Rolling Dice](https://freesound.org/people/qubodup/sounds/189321/) by qubodup (CC0)
