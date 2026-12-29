/**
 * What a new account starts with, so that nobody starts as "creator-c5009b" with an empty circle: a cheerful handle
 * ("velvet-otter-42"), and a little face for the profile picture until they upload their own. Neither comes from the
 * email address or the person's name.
 */
const ADJECTIVES = ['velvet', 'moonlit', 'sunny', 'cozy', 'dreamy', 'sparkly', 'gentle', 'breezy', 'mossy', 'starry', 'rosy', 'dewy', 'misty', 'golden', 'silver', 'mellow', 'minty', 'peachy', 'honey', 'amber', 'lilac', 'cloudy', 'snowy', 'bright', 'merry', 'jolly', 'quiet', 'wandering', 'twinkly', 'toasty', 'fuzzy', 'lucky', 'dapper', 'nimble', 'sleepy', 'cheery', 'plucky', 'breezy', 'candid', 'wistful'];
const FACES: Record<string, string> = {
  otter: '🦦', fox: '🦊', owl: '🦉', panda: '🐼', koala: '🐨', bunny: '🐰', hedgehog: '🦔', kitten: '🐱', puppy: '🐶', duckling: '🐥',
  penguin: '🐧', turtle: '🐢', whale: '🐳', dolphin: '🐬', bee: '🐝', ladybug: '🐞', butterfly: '🦋', snail: '🐌', frog: '🐸', deer: '🦌',
  raccoon: '🦝', sloth: '🦥', llama: '🦙', unicorn: '🦄', dragon: '🐉', mushroom: '🍄', acorn: '🌰', clover: '🍀', tulip: '🌷', sunflower: '🌻',
  cactus: '🌵', maple: '🍁', comet: '☄️', moon: '🌙', star: '⭐', cloud: '☁️', rainbow: '🌈', teacup: '🍵', cookie: '🍪', muffin: '🧁',
};
const NOUNS = Object.keys(FACES);

/** A handle like "velvet-otter-42" (the three numbers say which words and which number: any, below 2^32). */
export function funUsername(pick: [number, number, number]): string {
  return `${ADJECTIVES[pick[0] % ADJECTIVES.length]}-${NOUNS[pick[1] % NOUNS.length]}-${String(10 + (pick[2] % 90))}`;
}

/** "Velvet Otter", from "velvet-otter-42": a first name to show the person themselves until they write their own. */
export function funName(username: string): string {
  const words = username.split('-').filter((w) => /^[a-z]+$/.test(w)).slice(0, 2);
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}

/** The picture someone has until they upload one: a face and two soft colours, always the same for the same handle. */
export function funFace(username: string): { face: string; background: string } {
  let h = 0;
  for (const c of username) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const face = FACES[username.split('-')[1] ?? ''] ?? FACES[NOUNS[h % NOUNS.length]];
  const hue = h % 360;
  return { face, background: `linear-gradient(135deg, hsl(${hue} 85% 88%), hsl(${(hue + 45) % 360} 80% 80%))` };
}
