// Writes the Guitar Pro file used by the tests, from an original tune of this project.
// Run with: npm run fixtures
import { readFileSync, writeFileSync } from 'node:fs';
import { exporter, importer, Settings } from '@coderline/alphatab';

const settings = new Settings();
const text = readFileSync(new URL('../src/demo/twelve-bar-errand.alphatex', import.meta.url), 'utf8');
const score = importer.ScoreLoader.loadAlphaTex(text, settings);
writeFileSync(new URL('../tests/fixtures/twelve-bar-errand.gp', import.meta.url), new exporter.Gp7Exporter().export(score, settings));
