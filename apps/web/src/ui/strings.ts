// Every word the new interface shows, in one place, so a translation is one
// file. Few words: labels are a name or two, a teaching card is one sentence.
// The kit's components carry no words of their own; screens take them from
// here.

export const STRINGS = {
  home: {
    fly: "Your fly",
    notebook: "Notebook",
    album: "Album",
    places: "Places",
    lessons: "Lessons",
    visit: "Visit",
    watch: "Watch",
    settings: "Settings",
  },
  ring: {
    food: "Food",
    feather: "Feather",
    finger: "Fingertip",
    breeze: "Breeze",
    ball: "Ball",
    camera: "Camera",
    build: "Build",
    sky: "Sky",
  },
  food: {
    sugar: "Sugar",
    honey: "Honey",
    water: "Water",
    berry: "Raspberry",
    coffee: "Coffee",
    laced: "Bitter sugar",
    jam: "Jam",
    banana: "Banana",
    "scent-drops": "Scent drops",
    clear: "Clear",
  },
  breeze: { gentle: "Gentle", strong: "Strong" },
  framing: { close: "Close", follow: "Follow", wide: "Wide", whole: "Whole place" },
  needs: { hungry: "Hungry", thirsty: "Thirsty", crop: "Full crop", sleepy: "Sleepy", awake: "Awake", asleep: "Asleep" },
  chapters: {
    meals: "Meals",
    feet: "On its feet",
    air: "In the air",
    resting: "Resting",
    weather: "Weather & visitors",
    hand: "Your hand",
    together: "Together",
    places: "Places",
    memories: "Memories",
  },
  settings: {
    screensaver: "Screensaver",
    display: "Display",
    controls: "Controls",
    about: "About",
  },
  actions: {
    back: "Back",
    home: "Home",
    undo: "Undo",
    rotate: "Turn",
    bin: "Remove",
    close: "Close",
    ok: "OK",
    go: "Go",
  },
  notebook: {
    /** An unseen entry's name. */
    unseen: "? ? ?",
    /** The count in a spread's corner. */
    count: (seen: number, all: number) => `${seen}/${all}`,
  },
  soon: "Coming soon",
} as const;
