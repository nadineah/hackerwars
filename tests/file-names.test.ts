// The Theme menu: a new theme is named "My theme", "My theme 2", ... until it has a name of its own.
import { copyName, isAutoName, nextHandName } from '../src/shared/scope';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra));
};

ok('the first is "My theme"', nextHandName([]) === 'My theme' && nextHandName(['Cosy autumn']) === 'My theme');
ok('then "My theme 2", "My theme 3"', nextHandName(['My theme']) === 'My theme 2' && nextHandName(['My theme', 'My theme 2']) === 'My theme 3');
ok('a freed number is used again', nextHandName(['My theme', 'My theme 3']) === 'My theme 2');
ok('a renamed one frees its name; case and spaces do not matter', nextHandName(['Renamed', 'my theme ']) === 'My theme 2' && nextHandName(['Renamed']) === 'My theme');
ok('automatic names are told apart from chosen ones', isAutoName('My theme') && isAutoName('My theme 12') && isAutoName('My edits 2') && !isAutoName('Bamboo garden') && !isAutoName('My theme ideas'));
ok('names given before the wording changed are still automatic', isAutoName('My design') && isAutoName('My design 3') && !isAutoName('My design ideas'));
ok('a copy is the name with the next free number', copyName('Bamboo', ['Bamboo']) === 'Bamboo 2' && copyName('Bamboo', ['Bamboo', 'Bamboo 2']) === 'Bamboo 3' && copyName('Bamboo 2', ['Bamboo', 'Bamboo 2']) === 'Bamboo 3');
const long = 'x'.repeat(60);
ok('a 60-character name keeps its number (the name is shortened)', copyName(long, [long]).endsWith(' 2') && copyName(long, [long]).length <= 60 && copyName(long, [long, copyName(long, [long])]).endsWith(' 3'));

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
