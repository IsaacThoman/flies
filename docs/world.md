# The world

[Documentation index](../README.md#documentation).

A new fly starts on the Lab bench. Choose a postcard on the
[Shelf](playing.md#the-shelf) to move the same fly, with its brain still
running. Watch stays in the current place. The [place guide](places.md)
covers how the world and drawing fit together.

| Place | Saved id | Available on |
| --- | --- | --- |
| [Lab bench](#lab-bench) | `lab` | Browser, Apple TV, iPhone and iPad |
| [Garden table](#garden-table) | `picnic` | Apple TV, iPhone and iPad |
| [Windowsill](#windowsill) | `windowsill` | Apple TV, iPhone and iPad |
| [Café table](#café-table) | `restaurant` | iPhone and iPad |

The [private rooms harness](online.md) uses Lab bench, Garden table and
Windowsill alongside [three older worlds](#private-room-fixtures).
Its [Restaurant](#restaurant) shares the Café table id but has a different
floor and coordinates.

The fly's eyes sample the objects each scene puts in `SceneSet.seen`,
with a simple sky and ground beyond them. The detailed backdrops belong
to the player's view. A change of light can still reach the fly through
the surfaces it sees.

## Lab bench

The fly starts beside a millimetre scale on an 880 × 540 mm epoxy bench,
facing the spilt food and an open vial. Walking straight ahead takes it
across the scale to one of three drips of cornmeal and molasses food.
The printed scale stays fixed on the bench. The Fader's scale bar measures
distance at the fly.

The other food is grape-juice agar. A fly can land on it and walk over
the dish's low lip to drop back to the bench. It can also land on the
microscope base and fly pad, climb the dried crumbs and crumpled wipe,
walk along the forceps, pass under the brush tip and step onto the open
notebook. A water drop magnifies the writing on the page. The drop can
wet a foot, but the pantry has no water patch here.

The fly's eyes see the bench, the paper, the larger equipment and the
food drips. Finer details such as the cornmeal grains and eggs on the
agar are for the player. By day fluorescent panels light the lab and
the window frames and blinds cast shadows across the bench. The glossy
surfaces reflect the windows and panels. At dusk the desk lamp takes
over, lighting the bench for the fly's eyes too.

## Garden table

The round enamel table by the lake is 640 mm across. The fly starts on
a striped linen napkin near crumbs, lemon pips and spilt sugar. The weave
is drawn on the level tabletop. The larger crumbs and pips are solid.
The fly can taste juice on the cut strawberry and climb the whole one
to a juicy bruise on top. It can walk under the edges of the cherries
and apple and under the overhang of the top sugar cube.
The orange slice, sugar cubes, loose sugar, honey and jam smear are food.
The jam jar has a brass lid.

An open, fluted tumbler stands in a saucer. The fly can land on the
lemonade at the lip or walk over the saucer's rounded rim to a spill at
the foot of the glass. Each is a separate pool. Rain and the fly can
start rings on either one. Condensation drips into the saucer.

Leaf shadows move across the table. Soap bubbles drift on the breeze,
reflecting the sky and catching the sun or moon, so they look faint at
night to both player and fly. They burst against the table, its objects
or the fly, which [feels the contact](simulation.md#the-flys-senses).
At dusk and at night the player can see fireflies blink over the table.

### Garden visitors

In Watch or after a minute without input, the Garden table starts
counting quiet time. The first visit needs at least 50 seconds of it.
When light and weather allow, there are roughly ten events an hour,
at least 45 seconds apart (`packages/world/src/pace.ts`).

A gust blows the bubbles along, lifts a leaf and ripples the napkin.
A falling leaf can brush the fly. The fly can see a passing gull's
shadow on the table, a butterfly settling on fruit or a ladybird
walking around it. Both insects steer clear of the nearest fly. A
sailboat crosses the lake in the backdrop. A strawberry can leak juice
and a gust can bring a biscuit crumb. These finds enter the pantry
and disappear when eaten or when their time runs out.

## Windowsill

The fly starts on the painted sill, 640 × 250 mm, between a small
potted succulent and a red wind-up clock. It can land on individual
leaves, fly under their tips and walk over the saucer rim to the
water beneath them. The fly can walk between the clock's two feet
or land on the curved case or either bell. The brass alarm hand
points to 6:30.

A plate holds half a peach and a slice of banana. The fly can walk
over the plate's rim and under the peach's overhang. On the cut face
there's juice beside the raised stone. The banana, spilt sugar, honey,
plum juice and a pool of orange juice are also food. The fly can disturb
both the orange juice and the water in the saucer. The pot sometimes
drips into the water. Crumbs, a pebble, a shell and sea glass are low
enough to climb.

The fly can land on the bottom window rail. The glass and frame block
the fly and the camera. The fly's eyes see simplified shapes for the room,
frame and larger objects on the sill. The player can see the garden,
washing line and houses beyond. The frame's shadows swing across the
sill with the sun and soften under cloud. Rain runs down the pane and
leaves streaks as it dries. At dusk the kitchen lamp lights the sill
and the glass reflects the room.

## Café table

The fly starts on bare marble between spilt sugar and drops of plain
espresso. Both are a short walk away. Each spill shrinks as the fly
feeds and grows back independently. The sugar packet rises in a shallow
arch. There is space under the saucer's edge, beneath the cup's curved
side and through its handle. The fly can land inside either rim and
taste espresso in the cup or water in the glass.

The tabletop is 660 mm across (`packages/world/src/cafe.ts`). The rest
of the café and the street outside are scenery. At dusk a street lamp
lights part of the table. Passing headlights sweep across the same
marble the fly sees. The fine grains of spilt sugar are drawn only for
the player. During quiet spells the ventilation can start a draught
towards the window, which the fly feels as wind.

## Light and weather

On the Shelf, set **Light** to an hour or return to **Now** to follow
the clock. Each place blends five palettes through the day. Outdoors
the sun sets and the moon rises. Indoors a lamp can take over and stay
lit. [Weather affects the light](places.md#the-scene) more outdoors
than indoors. A passing cloud can dim the direct light by a fifth for
a few seconds.

The default summer day has sunrise at about 5:40 and sunset at 20:10.
**Now** follows local sunrise and sunset when the Apple TV supplies them.
Whatever hour you choose, the fly's daily rhythm and the hands of the
lab and kitchen clocks still follow device time. The dial shaders draw
the hands without an extra draw call.

Weather follows [outside conditions](#outside-weather) where available.
Otherwise a forecast based on local date and hour gives the same weather
across restarts. Spells last a few hours and blend over an hour. Morning
mist burns off before noon. Clouds gather before rain and clear after it.

At the Garden table rain splashes on the fruit and rings both pools of
lemonade. It beads on the enamel, darkens the linen and speckles the
lake. As the table dries, a rainbow can appear opposite a low sun. Rain
bursts bubbles and sends the fireflies to shelter. A drop hitting the
fly reaches it through touch. Storm gusts reach it through wind.
Lightning brightens the scene and can register in an eye sample. Both
brightening and darkening can reach the escape pathway. The weather
itself issues no startle command.

The forecast assumes northern temperate seasons, with winter snow and
summer storms. Snow dusts the Garden table and the garden outside the
kitchen window. The layer is thinner than 0.35 mm and melts into wetness
without changing the walking surface. Frost forms at the edges of the
lab and kitchen panes. Snow sends no raindrop touch, and the game sends
no [temperature input](simulation.md#the-flys-senses) to the brain.
See [storms and winter precipitation](places.md#storms-and-winter-precipitation).

## Outside weather

An [Apple TV build with WeatherKit](apple-tv.md#the-weather-outside)
can follow real conditions (`apps/web/src/scene/outside.ts`). **Real weather**
is off on a fresh install. The first time you turn it on from the Shelf,
the TV asks for location access. While enabled and in use, the app asks
Apple Weather for conditions and the day's sunrise and sunset.
While the app stays active, the next timed request follows the answer's
expiry, between 20 minutes and an hour later. Failures retry sooner.
Apple Weather attribution appears in **About**.

The scene uses observed cloud cover. Fog or visibility below one
kilometre gives full mist, fading out by eight kilometres. Haze adds
mist too. Heavy rain and thunderstorms bring denser rain, with lightning
in storms. Snow and flurries fall as snow. Sleet and wintry mix combine
rain and snow. Freezing rain and hail look like rain. Wind speed up to
10 m/s sets how windy the day is. At the Garden table stronger wind
brings more frequent, harder gusts and moves the trees and lake more.

With **Light** at **Now**, the scene fits its daylight to local sunrise
and sunset. In polar daylight the light moves between noon and a low
golden sun, and in polar night between predawn and deep night. When
available, sunrise and sunset also inform the fly's
[daily rhythm](../README.md#sleep-and-the-daily-rhythm).

New observations blend in over ten minutes. Switching between observed
weather and the forecast takes a minute. Without a fresh answer the scene
falls back to the forecast after two hours and the fixed summer day after
two days. Turning **Real weather** off selects both fallbacks. The canvas
reports the sources separately in `data-weather-from` and `data-sun-from`.

## Food

Each place's own food grows back over 90 seconds from empty. The pantry
also keeps up to six landed drops, replacing the oldest when a seventh
lands. Drops and Garden finds disappear when eaten. Changing places
resets the pantry (`packages/world/src/pantry.ts`).

The Tray offers **Sugar** and **Bitter**. Each drop starts with 20 crystals
spread over a radius of 0.9 mm. The fly tastes the surviving grains where
they lie. A puff, a gust, the feather or a walking fly can slide them a
short way on the same surface. Once the brain commands feeding, the body
shuffles to bring the mouth to the nearest grain. That grain wets and
shrinks as the fly eats. Each grain holds one twentieth of the drop.
The motion and dissolving are approximations (`packages/world/src/grains.ts`).
In a shared room the amount left is shared and each device tracks the
individual grains locally. The fly sees the grains. The tightening shadow,
brief hop and landing ring are for the player (`apps/web/src/tools/contact.ts`).

While the fly stands, the body samples taste underfoot and at the
mouthparts. Each sample follows the surface supporting the food, even on
a slope. Food on a plate can't be tasted through it. Where patches overlap,
the sweetest at each sample wins. The brain receives the stronger of the
two samples for each taste. A bite needs a feeding command and food with
sugar or water in reach of the mouth. Food there takes priority even if
the feet taste something sweeter. Landing, moving or feeding in a pool
can start rings on its surface.

The tables retain the experiment's labels. **Feed** means a drop on a
bare surface, including test foods unavailable on the Tray. **Bitter sugar**
is the Tray's Bitter. **Picnic** means Garden table and **Restaurant**
means the older full-room fixture. The Café table uses plain espresso,
matching the Coffee row, and plain water.

Each [taste](simulation.md#the-flys-senses) reaches the brain as a
fraction of the [taste neurons' maximum response](../packages/brain/README.md#senses),
from 0 to 1. The model derives `sweet`, `water` and `bitter` from the
food's contents (`packages/world/src/tastes.ts`).

- **What it holds.** Its water, sugars and caffeine in 100 g, from USDA
  FoodData Central (each entry's ID is in `packages/world/src/tastes.ts`). Where an entry doesn't
  split its sugars, they are split as the nearest entry that does (raw figs as
  dried figs', toast as bread's), or taken as sucrose where the food is far
  past 1 M (jam, hard sweets), which changes nothing (below). Foods made of
  others are mixed from them: the coulis is raspberry purée with sugar, the
  lab's fly food the stock center's cornmeal and molasses recipe, its agar a
  published grape juice agar. The older restaurant’s dregs and the
  Tray’s Bitter are sugar soaked in espresso. The syrups are maple syrup (FoodData Central has no coffee
  syrup), the tart's pastry and the picnic's biscuit shortbread.
- **What the fly tastes it in.** A fly tastes what is dissolved, with sensilla
  at the tips of its labellum and feet, so a food is its sugar dissolved in its
  own water: a raspberry's 4.4 g of sugar in its 86 g of water, 0.27 M, mostly
  fructose and glucose. A food with less water than dissolves its sugar (sugar,
  honey, sweets, cake, a dried juice ring) is a saturated solution at its
  surface, as a fly's saliva on dry sugar makes one. Concentrations are per
  litre of the solution (the water and the sugar's own volume).
- **Sweet.** The labellum's sugar-sensing neuron, recorded from its L-type
  sensilla at 10 mM to 1 M of sucrose, glucose and fructose (Hiroi,
  Marion-Poll & Tanimura 2002, Zool Sci 19:1009, Figure 6, read off the
  figure): the one study to record all three from the same sensilla the same
  way. Between recordings it is interpolated on a log scale; past 1 M it holds,
  since none falls off by then. 1 is the most any sugar drove it to (84
  spikes/s, glucose at 1 M): sucrose at 1 M is 0.98, which is a lump of sugar.
  Sugars mixed are taken to add as each standing in for as much of another as
  gives the same answer (not recorded). Maltose, galactose and lactose weren't
  recorded and drive nothing.
- **Bitter.** Caffeine's answer from the bitter neurons at 1, 3 and 10 mM
  (Dweck, Sang & Carlson 2021, eLife 10:e64317, the only series across
  concentrations found), over 10 mM's, which is an espresso's and the scale's 1.
  Below 1 mM, where the threshold lies for most bitter compounds (Weiss et al.
  2011, Neuron 69:258), nothing is assumed: cola's 0.5 mM tastes of none.
  Chocolate's theobromine drives the bitter neurons at no concentration
  recorded (ibid.).
- **Water.** The water-sensing neurons answer sugar up to 0.2 M as they do
  water, and a third as much by 0.5 to 1 M (Cameron et al. 2010, Nature 465:91,
  Figure 1e, calcium imaging). Past 1 M nothing was recorded for sugar, and a
  food tastes of none (in the same figure 1 M of salt takes them to a sixth).
  Only sugar is counted, so for coffee, lemon and the like it is an upper bound.

| Food | Before (sweet / water / bitter) | Now | Sugar in its water |
|---|---|---|---|
| Sugar (Feed), sugar and spilt sugar | 1 / 0 / 0 | 0.98 / 0 / 0 | saturated (2.6 M) |
| Honey | 1 / 0 / 0 | 1 / 0 / 0 | saturated |
| Raspberry (Feed) | 0.8 / 0 / 0 | 0.73 / 0.94 / 0 | 0.27 M |
| Water: Feed's, the saucers | 0 / 1 / 0 (the greenhouse's 0.05 sweet) | 0 / 1 / 0 | none |
| Coffee (Feed) | 0 / 0 / 1 | 0 / 1 / 1 | none; 11 mM of caffeine |
| Bitter sugar (Feed), the espresso's dregs | 1 / 0 / 0.5; 0.9 / 0 / 1 | 0.98 / 0 / 0.85 | saturated; 4.9 mM of caffeine |
| Jam (Feed and picnic) | 0.95 / 0 / 0 | 0.98 / 0 / 0 | saturated |
| strawberry juice | 0.8 and 0.7 / 0 / 0 | 0.73 / 0.93 / 0 | 0.28 M |
| lemonade | 0.7, 0.65 / 0 / 0 | 0.93 / 0.37 / 0 | 0.55 M |
| orange | 0.6 / 0 / 0 | 0.89 / 0.63 / 0 | 0.40 M |
| orange juice | 0.6 to 0.7 / 0 / 0 | 0.88 / 0.71 / 0 | 0.36 M |
| juice ring (dried orange juice) | 0.55 / 0 / 0 | 1 / 0 / 0 | saturated |
| Banana (Feed, kitchen and windowsill) | 0.9, 0.95 / 0 / 0 | 0.98 / 0.36 / 0 | 0.75 M |
| Scent drops (Feed) | — | 0 / 0 / 0 | none |
| peach, peach juice | 0.85 to 0.9 / 0 / 0 | 0.89 / 0.72 / 0 | 0.36 M |
| plum juice | 0.8 / 0 / 0 | 0.97 / 0.37 / 0 | 0.54 M |
| grape juice | 0.8 / 0 / 0 | 0.98 / 0.35 / 0 | 0.84 M |
| grape | 0.85 / 0 / 0 | 0.98 / 0.34 / 0 | 0.95 M |
| tomato juice | 0.72 / 0 / 0 | 0.58 / 1 / 0 | 0.15 M |
| fig flesh | 0.95 / 0 / 0 | 0.98 / 0 / 0 | 1.01 M |
| grape agar | 0.75 / 0 / 0 | 0.7 / 0.99 / 0 | 0.25 M |
| fly food | 0.85 / 0 / 0 | 0.83 / 1 / 0 | 0.22 M |
| ketchup | 0.6 / 0 / 0 | 0.99 / 0 / 0 | 1.37 M |
| bread crumbs (restaurant) | 0.3 / 0 / 0 | 0.85 / 0.36 / 0 | 0.68 M |
| toast crumbs (kitchen) | 0.25 / 0 / 0 | 0.94 / 0.35 / 0 | 0.86 M |
| lemon | 0.3 / 0 / 0 | 0.63 / 1 / 0 | 0.14 M |
| syrup | 0.95, 0.8 / 0 / 0 | 0.98 / 0 / 0 | saturated |
| cake crumbs | 1 / 0 / 0 | 0.98 / 0 / 0 | saturated |
| coulis | 1 / 0 / 0 | 0.97 / 0.35 / 0 | 0.88 M |
| tart crumbs, biscuit crumb (found) | 1, 0.5 / 0 / 0 | 0.98 / 0 / 0 | saturated |
| mints | 0.6 / 0 / 0 | 0.98 / 0 / 0 | saturated |
| soda (cola) | 0.9 / 0 / 0 | 0.88 / 0.37 / 0 | 0.58 M; 0.5 mM of caffeine |

A raspberry is less sweet than an orange now, as its sugar is; bread, toast,
ketchup, the mints and the lemon are sweet, since what decides it is how
strong the sugar is in the water it is dissolved in, and bread holds little
water. Dilute juices and fruit taste of water too, which takes something off
sugar's answer in the brain (`packages/brain/README.md`, Senses), and a food's
water stands in for how much it quenches
([thirst](simulation.md#the-flys-senses)).

What it leaves out, and where it could be wrong:

- **Fructose and glucose.** Other recordings find the labellum's sugar neuron
  answering fructose and glucose far more weakly than sucrose (Dahanukar et al.
  2007, Neuron 56:503; Jiao et al. 2008, Curr Biol 18:1797), and how strongly
  it answers fructose differs between strains (Uchizono & Tanimura 2017, Chem
  Senses 42:287). Hiroi et al.'s flies answer both well; with those others'
  numbers, fruit, juice and bread would be much less sweet. One study is used
  so that every sugar is measured the same way.
- **Below 10 mM and past 1 M**, and how sugars mixed add: not recorded.
- **The other sensilla and organs.** `sweet` drives the taste pegs' and
  pharynx's sugar neurons too, taken to answer as the labellum's L-type
  sensilla do; nothing records theirs across concentrations.
- **Acid and salt.** Acids drive the bitter neurons and quiet the sugar ones,
  more the lower the pH (Charlu et al. 2013, Nat Commun 4:2042), and high salt
  drives the bitter neurons too (Jaeger et al. 2018, eLife 7:e37167, by
  calcium imaging). Both were recorded without sugar, and in the same study more
  sugar overcame acid's quieting of the sugar neurons; what a fruit's acid does
  to its bitterness with its sugar there isn't recorded, so neither is counted:
  a lemon's citric acid and ketchup's salt taste of nothing here.
- **Water** counts only a food's sugar, and drops to none past 1 M, where
  nothing was recorded: the fig, at 1.01 M, tastes of none, the grape, at
  0.95, of a third.
- **How well a food feeds** (hunger) still follows its `sweet`, a game unit
  (`packages/body/src/hunger.ts`).

The feeding results below are [historical measurements](measurements.md)
at `56d9f3b`. `node scripts/foods.ts` uses the six room worlds and a bare
table for drops. It sets the fly down with its mouth on each food and
watches for ten seconds at each hunger level, using seeds 1 to 3.

- **Eaten as before**: sugar, honey, jam, the syrups, cake, tart and figs,
  every time, 7.6 to 10 s of the ten; and never plain water, Coffee, Bitter
  sugar or the espresso's dregs (sweet as they are, 0.85 bitter is past where
  the brain's taste stops feeding).
- **Eaten much more**: whatever holds its sugar in little water. The bread and
  toast crumbs, which no new fly ate, every fly now eats for 6 to 10 s; ketchup,
  the mints, the dried juice ring, the orange, orange juice and lemonade, once
  taken for a second or two, for 4 to 10 s.
- **Eaten much less**: the dilute ones, sweet at 0.7 or so and tasting of water
  as much as of sugar, which takes from sugar's answer. Feed's Raspberry and
  the picnic's strawberry juice are taken by every fly but one new one, and a
  new fly feeds 0 to 1.6 s of the ten (4 to 7 before) and a starved one 1.4 to 3.4 (6 to 9); the
  lab's agar and fly food likewise. The greenhouse's tomato juice (0.58) is all
  but left: one new fly in three and two starved flies took it, for a
  second at most. The lemon (0.63) is as it was, a moment's taste for one or two flies
  in three.

| Food | New fly (hunger 0.7): ate; seconds fed, before → now | Starved (1) |
|---|---|---|
| Feed: Sugar | 3/3, 8.5–9.3 s → 3/3, 8.7–9.7 s | 3/3, 8.5–9.8 s → 3/3, 9.2–9.9 s |
| Feed: Honey | 3/3, 8.5–9.3 s → 3/3, 7.6–8.7 s | 3/3, 8.5–9.8 s → 3/3, 8.7–9.7 s |
| Feed: Raspberry | 3/3, 4.1–6.8 s → 3/3, 0.4–1.3 s | 3/3, 6.3–8.7 s → 3/3, 1.4–3.4 s |
| Feed: Water | 0/3, 0.0 s → 0/3, 0.0 s | 0/3, 0.0 s → 0/3, 0.0 s |
| Feed: Coffee | 0/3, 0.0 s → 0/3, 0.0 s | 0/3, 0.0 s → 0/3, 0.0 s |
| Feed: Bitter sugar | 0/3, 0.0 s → 0/3, 0.0 s | 0/3, 0.0 s → 0/3, 0.0 s |
| greenhouse: tomato juice | 3/3, 3.1–5.4 s → 1/3, 0.0–0.3 s | 3/3, 3.6–5.9 s → 2/3, 0.0–1.0 s |
| greenhouse: fig flesh | 3/3, 7.2–9.3 s → 3/3, 8.7–9.7 s | 3/3, 9.6–9.9 s → 3/3, 9.2–9.9 s |
| greenhouse: water | 0/3, 0.0 s → 0/3, 0.0 s | 0/3, 0.0 s → 0/3, 0.0 s |
| picnic: honey | 3/3, 8.5–9.3 s → 3/3, 7.6–8.7 s | 3/3, 8.5–9.8 s → 3/3, 8.7–9.7 s |
| picnic: jam | 3/3, 7.2–9.3 s → 3/3, 8.7–9.7 s | 3/3, 9.6–9.9 s → 3/3, 9.2–9.9 s |
| picnic: strawberry juice (and the 0.7 bruise) | 3/3, 4.1–6.8 s → 2/3, 0.0–1.6 s | 3/3, 6.4–8.7 s → 3/3, 1.4–2.8 s |
| picnic: lemonade | 3/3, 1.6–4.2 s → 3/3, 7.3–7.9 s | 3/3, 4.9–5.9 s → 3/3, 7.6–8.7 s |
| picnic: orange | 3/3, 0.0–0.9 s → 3/3, 4.0–6.0 s | 3/3, 2.2–2.7 s → 3/3, 7.2–8.9 s |
| picnic: sugar | 3/3, 8.5–9.3 s → 3/3, 8.7–9.7 s | 3/3, 8.5–9.8 s → 3/3, 9.2–9.9 s |
| picnic: spilt sugar | 3/3, 8.5–9.3 s → 3/3, 8.7–9.7 s | 3/3, 8.5–9.8 s → 3/3, 9.2–9.9 s |
| windowsill: banana | 3/3, 7.1–8.9 s → 3/3, 6.2–8.9 s | 3/3, 8.2–9.5 s → 3/3, 9.3–9.9 s |
| windowsill: peach juice | 3/3, 4.9–8.0 s → 3/3, 4.4–7.7 s | 3/3, 7.7–8.8 s → 3/3, 5.7–8.5 s |
| windowsill: plum juice | 3/3, 4.1–6.8 s → 3/3, 7.7–8.2 s | 3/3, 6.4–8.7 s → 3/3, 8.6–9.6 s |
| windowsill: honey | 3/3, 8.5–9.3 s → 3/3, 7.6–8.7 s | 3/3, 8.5–9.8 s → 3/3, 8.7–9.7 s |
| windowsill: orange juice | 3/3, 0.0–0.9 s → 3/3, 4.1–7.7 s | 3/3, 1.8–2.7 s → 3/3, 6.1–9.4 s |
| windowsill: water | 0/3, 0.0 s → 0/3, 0.0 s | 0/3, 0.0 s → 0/3, 0.0 s |
| windowsill: spilt sugar | 3/3, 8.5–9.3 s → 3/3, 8.7–9.7 s | 3/3, 8.5–9.8 s → 3/3, 9.2–9.9 s |
| lab: grape agar | 3/3, 3.7–5.4 s → 2/3, 0.0–0.8 s | 3/3, 4.8–8.0 s → 3/3, 1.6–2.5 s |
| lab: fly food | 3/3, 4.9–8.0 s → 3/3, 2.8–3.6 s | 3/3, 7.7–8.8 s → 3/3, 2.9–5.8 s |
| restaurant: sugar | 3/3, 8.5–9.3 s → 3/3, 8.7–9.7 s | 3/3, 8.5–9.8 s → 3/3, 9.2–9.9 s |
| restaurant: orange juice | 3/3, 1.6–4.2 s → 3/3, 4.1–7.7 s | 3/3, 4.9–5.9 s → 3/3, 6.1–9.4 s |
| restaurant: juice ring | 1/3, 0.0–0.9 s → 3/3, 7.6–8.7 s | 3/3, 1.3–1.8 s → 3/3, 8.7–9.7 s |
| restaurant: ketchup | 3/3, 0.0–0.9 s → 3/3, 8.9–9.3 s | 3/3, 1.8–2.7 s → 3/3, 7.8–9.5 s |
| restaurant: crumbs | 0/3, 0.0 s → 3/3, 5.5–8.1 s | 1/3, 0.0–0.3 s → 3/3, 7.3–9.0 s |
| restaurant: espresso | 0/3, 0.0 s → 0/3, 0.0 s | 0/3, 0.0 s → 0/3, 0.0 s |
| restaurant: peach | 3/3, 7.1–8.9 s → 3/3, 4.4–7.7 s | 3/3, 8.2–9.5 s → 3/3, 5.7–8.5 s |
| restaurant: lemon | 0/3, 0.0 s → 2/3, 0.0–0.4 s | 1/3, 0.0–0.3 s → 2/3, 0.0–1.0 s |
| restaurant: lemonade | 3/3, 1.0–3.4 s → 3/3, 7.3–7.9 s | 3/3, 3.1–5.3 s → 3/3, 7.6–8.7 s |
| restaurant: syrup | 3/3, 7.2–9.3 s → 3/3, 8.7–9.7 s | 3/3, 9.6–9.9 s → 3/3, 9.2–9.9 s |
| restaurant: cake crumbs | 3/3, 8.5–9.3 s → 3/3, 8.7–9.7 s | 3/3, 8.5–9.8 s → 3/3, 9.2–9.9 s |
| restaurant: coulis | 3/3, 8.5–9.3 s → 3/3, 7.4–8.4 s | 3/3, 8.5–9.8 s → 3/3, 8.4–9.6 s |
| restaurant: tart crumbs | 3/3, 8.5–9.3 s → 3/3, 8.7–9.7 s | 3/3, 8.5–9.8 s → 3/3, 9.2–9.9 s |
| restaurant: mints | 3/3, 0.0–0.9 s → 3/3, 8.7–9.7 s | 3/3, 1.8–2.7 s → 3/3, 9.2–9.9 s |
| restaurant: soda | 3/3, 7.1–8.9 s → 3/3, 4.1–7.6 s | 3/3, 8.2–9.5 s → 3/3, 6.7–9.2 s |
| restaurant: grape | 3/3, 4.9–8.0 s → 3/3, 7.0–9.3 s | 3/3, 7.7–8.8 s → 3/3, 9.4–9.9 s |
| kitchen: banana | 3/3, 7.1–9.3 s → 3/3, 6.0–8.9 s | 3/3, 9.6–9.9 s → 3/3, 9.3–9.9 s |
| kitchen: peach juice | 3/3, 7.1–8.9 s → 3/3, 4.4–7.7 s | 3/3, 8.2–9.5 s → 3/3, 5.7–8.5 s |
| kitchen: grape juice | 3/3, 4.1–6.8 s → 3/3, 8.2–9.9 s | 3/3, 6.3–8.7 s → 3/3, 8.5–9.1 s |
| kitchen: orange juice | 3/3, 1.0–3.4 s → 3/3, 4.1–7.7 s | 3/3, 3.1–5.3 s → 3/3, 6.1–9.4 s |
| kitchen: honey | 3/3, 8.5–9.3 s → 3/3, 7.6–8.7 s | 3/3, 8.5–9.8 s → 3/3, 8.7–9.7 s |
| kitchen: crumbs | 0/3, 0.0 s → 3/3, 7.1–8.9 s | 0/3, 0.0 s → 3/3, 7.9–9.7 s |

“Before” used hand-set tastes. “Now” used the model above. “3/3” with
0.0 s means a bite in the last frame.

### Smell

Food also gives off odour, which the air carries to the fly's antennae
(`packages/world/src/plume.ts`) and which reaches the brain as `odor`, each of
five odorants at each antenna, 0 to 1, where 1 is as strong as the 10⁻²
dilutions its smell neurons were recorded with
([the brain's Smell](../packages/brain/README.md#smell)). Which odorants a food
gives off is from what it is; how strongly is chosen, in three steps, since
nothing measured turns a food's own air into that scale. What the brain can't
smell (none of the five) a food doesn't give off here.

| Food | Gives off | Why |
|---|---|---|
| The lab's fly food | ethyl acetate, acetic acid, ethanol, isoamyl acetate and CO₂, each 1 | it ferments once flies and their yeasts live on it. Fermenting yeast gives off ethanol and acetic acid, which with three others make a mimic of its odour as attractive to flies as fermenting fruit (Becher et al. 2012, Funct Ecol 26:822, abstract), CO₂ one molecule for each of ethanol, and yeast's esters ethyl and isoamyl acetate (Verstrepen et al. 2003, J Biosci Bioeng 95:110, known from its abstract and citing work only). The strengths are the olfaction protocol's fermenting fruit (chosen) |
| Banana | isoamyl acetate 1, ethyl acetate and ethanol 0.1 | isoamyl acetate is among banana essence's most abundant and most often smelled volatiles (Jordán et al. 2001, J Agric Food Chem 49:4813, abstract); a ripe fruit's trace, below |
| Ketchup | acetic acid 1 | it is made with vinegar (21 CFR 155.194(a)(2)(i)) |
| Spilt soda | CO₂ 0.3 | the gas it is made fizzy with, less once spilt (chosen) |
| Ripe fruit and its juice, the coulis and the grape agar | ethyl acetate and ethanol, 0.1 each | ripe fruit makes ethanol and ethyl acetate, more as it goes off (strawberries kept short of air: Larsen and Watkins, known from abstracts only; in overripe mango ethanol and acetic acid are among what flies' antennae answer: Zhu, Park & Baker 2003, J Chem Ecol 29:899, abstract). A fresh fruit's own esters, its butanoates and hexanoates, aren't among the five: a trace (chosen) |
| Sugar, honey, syrup, jam, sweets, cake, biscuit, bread and toast, coffee, water, a dried juice ring | nothing | sugar isn't volatile; what the others smell of (honey's, coffee's and baked bread's aromas, cooked fruit's) isn't among the five, or how much of it reaches the air (coffee's acetic acid) wasn't found |

The food experiment also tests jam, banana and scent drops. Scent drops
are beads that release banana, ripe fruit, vinegar (ketchup's odour), fly
food or soda through the same plume as their food sources. The fly can smell
the bead while tasting sugar beside it. The bead has no taste, yields no
bites, and lasts until cleared or replaced by another offering.

In a 3-second run on a bare table with the fly's mouth over each drop
(`node scripts/foods.ts --part unlocks --seeds 1 --hunger 1 --seconds 3`),
the fly first bit jam at 0.12 s and banana at 0.13 s. The beads all stayed
whole. Antenna strengths below are the peak across either antenna for each
channel, in order: ethyl acetate, acetic acid, ethanol, isoamyl acetate, CO₂.

| Drop | Peak antenna strengths | Receptor spikes | Distinct Kenyon cells that fired |
|---|---|---:|---:|
| Control (no odor sent) | 0, 0, 0, 0, 0 | 0 | 0 |
| Banana scent | 0.1, 0, 0.1, 1, 0 | 282,456 | 220 |
| Ripe fruit scent | 0.1, 0, 0.1, 0, 0 | 21,817 | 101 |
| Vinegar scent | 0, 1, 0, 0, 0 | 29,750 | 47 |
| Fly food scent | 1, 1, 1, 1, 1 | 327,212 | 462 |
| Soda scent | 0, 0, 0, 0, 0.3 | 12,000 | 74 |

The model uses steady advection and diffusion from a point on a floor in
uniform air. Within the food's radius r₀ the concentration C is 1. Outside,
C = min(1, (r₀/r) · exp(−U(r − x)/2D)), where r is the distance from the
food's centre to the antenna, x its component downwind, D 10 mm²/s and U
the horizontal air speed at the fly. A gust, a draught or a puff can carry
the smell. In still air C falls as r₀/r. Each source contributes its
strength times C, fading with taste over the last quarter of the food.
Each antenna sums those contributions per odorant, caps the total at 1
and ignores totals below 0.01. The [model](smell-protocol.md) leaves out
turbulence, travel time and barriers such as walls and lids. In room
tests each device calculates smell locally from the shared food.

In still air the fly starts at the Lab bench smelling all five odorants
from the spilt food. At the Garden table it smells a trace of fruit, and
on the Windowsill it also picks up the banana's isoamyl acetate. The
Café table's sugar, espresso and water give off none of the five.
In [smell tests](../packages/brain/README.md#smell) the fly turns towards
a smell at one antenna. Fermenting food 12 mm upwind doesn't bring it
there detectably sooner, and beside such food it sleeps a little less
at night.

## Footprints

Each foot can pick up colour where the gait plants it
(`apps/web/src/scene/prints.ts`). A foot in food leaves no print there.
On leaving, it can mark the surface with its two pads. The first steps
print clearly, then more faintly and less often. After about a dozen
steps the foot is clean. Grooming also rubs the colour off the front feet
as they clean the head and the hind feet as they clean the abdomen and
wings. The middle feet lose their stain more slowly through the bout.
Dry sugar and crumbs leave no stain.

Water from the succulent's saucer, the Café glass, dew or a water drop
leaves dark prints that dry in 35 seconds. Test drops of Coffee dry as
quickly. Honey, jam, juices, lemonade, agar and fly food leave tinted
prints that fade over 100 seconds. The Tray's Bitter, the Café's plain
espresso and the private Restaurant's sugared dregs all leave sticky
brown prints.

Some raindrops landing on the bare Garden table leave a damp spot that
shrinks and fades over 16 seconds. Finishing a dropped liquid leaves a
thin ring tinted like the drop. These marks share a draw with footprints,
up to 192 marks in all. The renderer skips uneven surfaces such as the
wipe and brush tip. Changing places clears the marks and cleans the feet.

A few white or amber specks can cling to the feet and mouthparts after
contact with Sugar or Bitter. A nearby drop can dust the head, back and
wings. Grooming flicks them off in turn. A takeoff or a strong puff can
shake them all loose. With Reduce Motion they disappear in place.

As a dropped sugar or Bitter crystal dissolves, a damp spot under it
dries over eight seconds. On juicy food, small rings spread from the
mouth. At rest with a crop at least 45% full, the fly can briefly hold
a drop at its mouth and draw it back in. These animations leave the
fly's senses, appetite and rate of eating unchanged.

In close-up, dust drifts with puffs and gusts. A takeoff briefly stirs
the dust around the fly. Reduce Motion leaves only a slow drift. Only
the player sees the dust, specks and marks. They have no effect on the
fly or the amount of food.

## Private room fixtures

These three places belong to the [room tests](online.md). The six-world
registry in `packages/world/src/places.ts` pairs with
`apps/web/src/places/index.ts`. The shipping apps select their scenes in
`apps/web/src/places/edition.ts`.

### Kitchen counter

The kitchen counter is a metre-wide stone worktop with a glazed ceramic
fruit bowl, spotty bananas and purple grapes, a cut peach on a scarred wooden
chopping board, toast crumbs, a tumbler of orange juice with a splash spilt
beside it, a honey jar and a spill, and a compost caddy with its lid ajar.
A checked tea towel hangs over one corner and a wall dial tells the real
time. The fly begins on the peach's cut face. It can taste banana, peach
and grape juice, honey, orange juice and toast crumbs. Its feet disturb
the liquid pools.

A tiled splashback and a window frame the worktop, with cabinets and the
kitchen beyond. Warm pendant light takes over from window daylight at
dusk. The garden in the window is a stylised backdrop. Heavy rain
runs faster down the pane, storm flashes light the room, and snow falls
outside, dusting the garden and frosting the foot of the pane.

### Greenhouse

The greenhouse is a weathered wooden potting bench behind rain-streaked glass,
with a garden beyond its green glazing bars. Filled terracotta pots hold solid
leafy crowns, and a twelve-cell seed tray sits beside an old green watering can.
A trowel, flat plant labels, coiled string and scattered soil keep their human
scale beside the 2.5 mm fly. Fallen overripe tomatoes and an opened fig provide
food on their surfaces and in a little juice on the wood; the water in a
terracotta saucer responds with rings to the fly's feet and a roof leak. The
fly is set down on the fig's flesh, so the shared close views begin among its
seeds rather than on an empty part of the bench. The
leak starts only during quiet rainy spells, at a fixed point on the roof, and reaches
the fly through touch alone. Glazing bars lay moving shadows over the grain;
the wood darkens when damp, rain beads and runs down the panes, and condensation
clouds their lower edges at dawn. Storms send faster runoff down the glass and
lightning brightens it; snow and sleet frost the glazing bars while flakes fall
in the garden beyond. Weather reaches 70% of its light. The garden
backdrop is shared with the windowsill; there are no bubbles, and fireflies
appear at dusk. Plant crowns are solid approximations, with leaf veins drawn
in their surfaces rather than air beneath individual leaves.

### Restaurant

The original restaurant spans a small city bistro, closed
for the night. The fly starts on a round marble table in the window, between
a glass caddy of sugar packets and a tumbler with orange juice left in it, a rose
in a bud vase and an unlit votive beside them, a torn sugar packet spilt
across the marble and the ring a glass left; from there it can walk under
the table, fly to the next, to the floor's black and white penny rounds, to
the zinc bar or the kitchen's pass. Chairs are pushed in, or upturned on two
of the oak four-tops; the tables are cleared but not spotless (ketchup and a
menu on one, the bread basket on another, an espresso cup with sugar in the
bottom on the banquette's). Along the bar are leather stools under three
enamel pendants, the middle one left on; on the hammered zinc a bowl of
fruit with a bruised peach, a board with a cut lemon, a mat with syrup
spilt on it, a milk jug upturned to dry, glasses of orange juice and
lemonade and a cake under a glass cloche. Behind it, bright bottles of
coffee syrups, juice, water and oil on shelves before an old mirror over the
drinks fridge's glowing doors; at the back, a plate sent back to the pass with crumbs of tart and
raspberry coulis, under the heat lamps' faint red; by the door the host's
stand with a sticky menu and a bowl of mints, the exit sign's green over it.
The marble's veins, the cane's weave, the zinc's hammering, the oak's grain,
the floor's glaze and grout and the pressed-tin ceiling are worked out in the
shaders, crisp however close the camera comes. Outside the shop front is a
street with an ice-cream parlour's neon cone across it; by day the daylight comes in at
the glass, its frames laying their shadows across the tables and the floor,
long and gold at golden hour; after dark the street lamp throws the window's
shape in and the tables' shadows back, passing cars sweep their headlamps
across the ceiling, the pendant pools warm light on the zinc, and in the rain
water runs down the glass. Now and then, while nobody plays, the ventilation
comes on and a slow draught falls from its diffusers. The room is drawn in
areas, each in detail only while the camera is near it ([A large place](places.md#a-large-place)). There are no bubbles or fireflies indoors.

<!-- docs-check: base apps/web/src -->

<!-- docs-check: base packages/body/src -->

<!-- docs-check: generated packages/brain/data/anatomy.bin -->
