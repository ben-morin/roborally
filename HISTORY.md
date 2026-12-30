# history

This game has been played on three generations of [Meteor](https://www.meteor.com), in three repositories, by
many hands. This page is the short version of how it got here.

| years     | repository                                                                | Meteor     | in one line                                |
| --------- | ------------------------------------------------------------------------- | ---------- | ------------------------------------------ |
| 2014–2015 | [marcelpanse/roborally](https://github.com/marcelpanse/roborally)         | up to 1.1  | the original: the whole game, playable     |
| 2017–2021 | [blinkingnoise/roborally](https://github.com/blinkingnoise/roborally)     | 1.4 to 2.1 | the fork: cleaned up, in Docker            |
| 2026–     | [ben-morin/roborally](https://github.com/ben-morin/roborally) (this repo) | 3.4 to 3.6 | the port: modernized, then largely rebuilt |

## 2014–2015: the original

Marcel Panse made the first commit on October 17, 2014. The first version was Blaze templates written in Jade,
with JavaScript and CoffeeScript for the game.

In February 2015 xithan created the first full set of robots, plain arrows in eight colors for eight players:

<img src=".github/history/robots-2015.png" width="620" alt="Eight flat arrows, each in its own color">

- **2014** — accounts, a game list and chat, then the first board, cards dealt from a deck, walls and conveyor
  belts, robots that respawn, and CSS animations.
- **January 2015** — checkpoints, and the `v1.0-beta.1` tag.
- **February 2015** — xithan and DKATyler join in: pushers, robot lasers, robot graphics, eight players, locked
  cards, a board builder and a board selector.
- **March 2015** — the busiest month, with 128 commits: pits, power down, animated lasers, the choice of where to
  re-enter, a countdown for the last player to submit, a 12-player board and the first Jasmine tests.
- **June 2015** — option cards, and 26 courses to choose from. Development stops here.

Stephan van Eijkelenburg (card images and line of sight) and Zinal001 also contributed.

## 2017–2021: the forks, and Meteor 2

For five years the game was kept alive in personal forks. Greg Bahns moved it to Meteor 1.4 in 2017, dev-sevence
and JR O'Grady (tora_kaji) fixed crashes in 2019 and 2020, and Kyrylo Shegeda moved it to Meteor 1.10. In April 2020
Thomas Hlina (blinkingnoise) started the fork that brought that work together.

Henri Wahl's teardrop robots replaced the arrows in December 2020. The small line at the nose, which shows the
direction, came a few weeks later:

<img src=".github/history/robots-2021.png" width="620" alt="Eight teardrop robots, each with a round blue lens and a line at the nose">

- **Tracking and social media removed** — analytics, Facebook login and the share buttons are gone.
- **Docker** — mooomooo added the first image and compose file in August 2020.
- **Meteor 2.1** — reached in March 2021, one release at a time, with work by Wolfgang Schnerring.
- **Easier to read** — new robot icons from Henri Wahl, direction markers, and checkpoint numbers that show through
  the markers.
- **Fairer deals** — all used cards go back before anyone is dealt a hand, and a hand of only turns or only steps is
  dealt again.
- **Community boards** — a Custom tab with nine boards, including Quarter Pounder and a set made by Loisel.

Josh Condie, Fabian Jakub, Alois Dirnaichner, asw631 and Benjamin Morin also contributed. The last commit is from
September 27, 2021.

## 2026: Meteor 3

Meteor 3 replaced the way server code waits for the database, so the update touched nearly all of the game logic. It
started in a new repository on March 30, 2026, to avoid confusion with the earlier versions. The plan was a
port with the game mostly unchanged. It grew well past that.

The teardrops stayed until December 2026, when the robots were redrawn in four shapes. From the top: Plow, Dart, Drop
and Rover. Dart comes from the 2015 arrow, and Drop from the 2020 teardrop:

<img src=".github/history/robots-2026.png" width="620" alt="Four rows of eight worn metal robots: Plow, Dart, Drop and Rover">

### spring: the port

- The game runs on Meteor 3.4 and in Docker.
- jQuery, Underscore, Moment and `Session` are replaced with plain JavaScript and browser APIs.
- ESLint and Prettier cover the whole tree.

### summer: a new foundation

- CoffeeScript and shared globals give way to ES modules, built with Rspack and SWC.
- The first broad test suite arrives, then a Playwright test that plays a register in a real browser. Both run on
  every pull request.
- **Turns survive a restart.** Each part of a turn is saved as it starts, so a server that stops mid-turn picks the
  game up again. A test stops the server at every write in a turn to prove it.
- Rules fixes: a repair space heals one damage, not three, and option cards return to the deck when they are used up
  or their owner leaves.

### September: TypeScript and React

- The models, game logic and server become TypeScript.
- React, React Router and Tailwind CSS replace Blaze, Bootstrap, jQuery and Sass, with a new look.
- Every write and every method argument is checked against a schema, and the browser can no longer write to the
  database directly.
- Destroyed robots wait in a scrapyard under the board.

### autumn and winter: new features

- **Admin screens** to manage users and games (November).
- **Unique usernames** and an Edit profile dialog (November).
- **A ranking** with a podium, where only a game with two players counts (November and December), and a stats card
  with numbers and trends (December).
- **Timed rounds**, a clock on re-entry, and one to eight players on every board (December).
- **Joining a started game**, with the owner's approval (December).
- **Robots redrawn as SVG**, in four shapes to choose from (December).
- **A layout for phones**, and a board that fits the window (December).
- **Chat in the corner** of the board, with pop-ups and a window of its own (December).
- **Tighter security** (December). McBenac contributed three fixes: games, chat and players are sent to signed-in
  users only, a sign-up without an email address is refused, and a verification email that cannot be
  sent no longer stops the server. Stricter email checks and account limits followed.

## then and now

|                | 2015                        | 2021                      | 2026                              |
| -------------- | --------------------------- | ------------------------- | --------------------------------- |
| Meteor         | 1.1                         | 2.1                       | 3.6                               |
| language       | JavaScript, CoffeeScript    | JavaScript, CoffeeScript  | TypeScript                        |
| interface      | Blaze (Jade), Bootstrap 3   | Blaze (Jade), Bootstrap 3 | React, Tailwind CSS               |
| tests          | Jasmine, for the game logic | none                      | over 2,000, plus a browser test   |
| ways to run it | Meteor                      | Meteor, Docker            | Meteor, Docker, a published image |

## thanks

The core rules of play and most of the boards still come from the original. Thank you to everybody who
built the original and kept it running.

For what changed in each version since 2026, see the
[releases](https://github.com/ben-morin/roborally/releases).
