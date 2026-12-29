import rain from './rain-on-the-skylight.alphatex?raw';
import errand from './twelve-bar-errand.alphatex?raw';
import walk from './two-string-walk.alphatex?raw';

export interface DemoTune {
  title: string;
  about: string;
  fileName: string;
  text: string;
}

/** Original tunes written for GuitarLibre, under the license of the project. */
export const DEMO_TUNES: DemoTune[] = [
  {
    title: 'Two String Walk',
    about: 'A first melody on strings 1 and 2, with chords to strum.',
    fileName: 'two-string-walk.alphatex',
    text: walk,
  },
  {
    title: 'Rain on the Skylight',
    about: 'A slow fingerstyle study in A minor, with bass.',
    fileName: 'rain-on-the-skylight.alphatex',
    text: rain,
  },
  {
    title: 'Twelve Bar Errand',
    about: 'A shuffle in A for lead, rhythm, bass and drums.',
    fileName: 'twelve-bar-errand.alphatex',
    text: errand,
  },
];

export const DEMO_SOURCE = 'Original tune written for GuitarLibre';
