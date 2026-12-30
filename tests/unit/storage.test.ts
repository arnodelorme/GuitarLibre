import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { BackupError, readBackup, writeBackup } from '../../src/storage/backup';
import { fileId, Library } from '../../src/storage/library';
import { findSongs, newSong } from '../../src/storage/songs';
import { DEFAULT_SETTINGS, type Song, type VideoLink } from '../../src/storage/types';

const summary = { title: 'Tune', artist: 'Someone', copyright: 'CC0', bars: 4, tracks: ['Guitar'] };

const RUN = { at: 5000, track: 1, speed: 0.75, firstBar: 0, lastBar: 3, right: 9, offTime: 2, wrong: 1, missed: 0, unsure: 4 };

async function entry(seed: number, part: Partial<Song> = {}) {
  const bytes = Uint8Array.from({ length: 70_000 }, (_, i) => (i * seed) % 256);
  return { song: { ...newSong(await fileId(bytes), `file${seed}.gp`, summary, '', 1000 + seed), ...part }, bytes };
}

let library: Library;
let count = 0;
beforeEach(async () => {
  library = await Library.open(`test-${count++}`);
});

describe('Library', () => {
  it('keeps songs and files after it is closed', async () => {
    const one = await entry(1);
    await library.add([one]);
    library.close();
    const again = await Library.open(`test-${count - 1}`);
    expect(await again.song(one.song.id)).toEqual(one.song);
    expect(await again.file(one.song.id)).toEqual(one.bytes);
  });
  it('changes only the given fields', async () => {
    const one = await entry(1);
    await library.add([one]);
    await Promise.all([library.update(one.song.id, { speed: 0.5 }), library.update(one.song.id, { favorite: true })]);
    expect(await library.song(one.song.id)).toEqual({ ...one.song, speed: 0.5, favorite: true });
  });
  it('does not bring back a deleted song', async () => {
    const one = await entry(1);
    await library.add([one]);
    await library.remove(one.song.id);
    expect(await library.update(one.song.id, { speed: 0.5 })).toBeUndefined();
    expect(await library.songs()).toEqual([]);
    expect(await library.file(one.song.id)).toBeUndefined();
  });
  it('keeps the settings', async () => {
    expect(await library.settings()).toEqual(DEFAULT_SETTINGS);
    await library.saveSettings({ ...DEFAULT_SETTINGS, theme: 'dark', zoom: 1.2 });
    expect(await library.settings()).toEqual({ ...DEFAULT_SETTINGS, theme: 'dark', zoom: 1.2 });
  });
});

describe('backup', () => {
  const settings = { ...DEFAULT_SETTINGS, theme: 'dark' as const };
  const make = async () => {
    const entries = [
      await entry(3, { title: 'Quote " and <b>', videos: [{ videoId: 'abcDEF_-123', offset: 1.25, tempo: 0.98, points: [{ at: 12, score: 11.7 }, { at: 16.5, score: 16.125 }], linedUp: true }], activeVideo: 'abcDEF_-123', position: 960, scores: [RUN] }),
      await entry(5, { favorite: true, openedAt: 2000 }),
    ];
    return { entries, text: await writeBackup({ entries, settings }, new Date(0)).text() };
  };

  it('comes back the same', async () => {
    const { entries, text } = await make();
    expect(await readBackup(text)).toEqual({ entries, settings });
  });
  it('reads videos kept before they had a tempo', async () => {
    const { entries, text } = await make();
    const data = JSON.parse(text);
    delete data.songs[0].song.videos[0].tempo;
    expect((await readBackup(JSON.stringify(data))).entries[0].song.videos).toEqual([{ ...entries[0].song.videos[0], tempo: 1 }]);
    const { tempo, ...old } = entries[0].song.videos[0];
    expect(tempo).toBe(0.98);
    await library.add([{ ...entries[0], song: { ...entries[0].song, videos: [old as VideoLink] } }]);
    expect((await library.song(entries[0].song.id))?.videos[0].tempo).toBe(1);
  });
  it('reads videos kept before they had points, and knows which were lined up', async () => {
    const { entries, text } = await make();
    const old = [
      { videoId: 'abcDEF_-123', offset: 1.25, tempo: 1 },
      { videoId: 'abcDEF_-124', offset: 0, tempo: 0.98 },
      { videoId: 'abcDEF_-125', offset: 0, tempo: 1 },
      { videoId: 'abcDEF_-126', offset: 0 },
    ];
    const expected = [true, true, false, false].map((linedUp, i) => ({ tempo: 1, ...old[i], points: [], linedUp }));
    const data = JSON.parse(text);
    data.songs[0].song.videos = old;
    expect((await readBackup(JSON.stringify(data))).entries[0].song.videos).toEqual(expected);
    await library.add([{ ...entries[0], song: { ...entries[0].song, videos: old as VideoLink[] } }]);
    expect((await library.song(entries[0].song.id))?.videos).toEqual(expected);
  });
  it('drops the points of a video that go back', async () => {
    const data = JSON.parse((await make()).text);
    data.songs[0].song.videos[0].points = [{ at: 5, score: 5 }, { at: 9, score: 4 }, { at: 12, score: 12 }];
    expect((await readBackup(JSON.stringify(data))).entries[0].song.videos[0].points).toEqual([{ at: 5, score: 5 }, { at: 12, score: 12 }]);
  });
  it('reads songs kept before there were scores', async () => {
    const { entries, text } = await make();
    const data = JSON.parse(text);
    delete data.songs[0].song.scores;
    expect((await readBackup(JSON.stringify(data))).entries[0].song).toEqual({ ...entries[0].song, scores: [] });
    const old = entries[1].song as Partial<Song>;
    delete old.scores;
    await library.add([entries[1]]);
    expect((await library.song(entries[1].song.id))?.scores).toEqual([]);
    expect((await library.songs())[0].scores).toEqual([]);
  });
  it('accepts an empty library', async () => {
    const text = await writeBackup({ entries: [], settings }, new Date(0)).text();
    expect((await readBackup(text)).entries).toEqual([]);
  });

  const broken: [string, (data: { app: string; format: number; songs: { song: Record<string, unknown>; file: string }[] }) => void][] = [
    ['another program', (data) => (data.app = 'Other')],
    ['another format', (data) => (data.format = 2)],
    ['a changed file', (data) => (data.songs[1].file = 'AAAA' + data.songs[1].file.slice(4) + 'AAAA')],
    ['a file that is not base64', (data) => (data.songs[0].file = '***')],
    ['a wrong speed', (data) => (data.songs[0].song.speed = 900)],
    ['a missing field', (data) => delete data.songs[0].song.title],
    ['a wrong video', (data) => (data.songs[0].song.videos = [{ videoId: '"><script>', offset: 0 }])],
    ['a wrong point', (data) => (data.songs[0].song.videos = [{ videoId: 'abcDEF_-123', offset: 0, points: [{ at: 'x', score: 1 }] }])],
    ['too many points', (data) => (data.songs[0].song.videos = [{ videoId: 'abcDEF_-123', offset: 0, points: Array.from({ length: 401 }, (_, i) => ({ at: i + 1, score: i + 1 })) }])],
    ['a wrong score', (data) => (data.songs[0].song.scores = [{ ...RUN, right: 'many' }])],
    ['a wrong id', (data) => (data.songs[0].song.id = '../x')],
  ];
  it.each(broken)('refuses %s', async (_, damage) => {
    const data = JSON.parse((await make()).text);
    damage(data);
    await expect(readBackup(JSON.stringify(data))).rejects.toThrow(BackupError);
  });
  it.each(['', 'hello', '[]', 'null', '{"app":"GuitarLibre"}'])('refuses the text %j', async (text) => {
    await expect(readBackup(text)).rejects.toThrow(BackupError);
  });
  it('keeps that the search steps were seen, and shows them again after an older backup', async () => {
    const text = await writeBackup({ entries: [], settings: { ...settings, searchStepsSeen: true } }, new Date(0)).text();
    expect((await readBackup(text)).settings.searchStepsSeen).toBe(true);
    const older = JSON.parse(text);
    delete older.settings.searchStepsSeen;
    expect((await readBackup(JSON.stringify(older))).settings).toEqual(settings);
  });
  it('keeps that the words are hidden, and shows them after an older backup', async () => {
    const text = await writeBackup({ entries: [], settings: { ...settings, showWords: false } }, new Date(0)).text();
    expect((await readBackup(text)).settings.showWords).toBe(false);
    const older = JSON.parse(text);
    delete older.settings.showWords;
    expect((await readBackup(JSON.stringify(older))).settings).toEqual(settings);
    await library.saveSettings(older.settings);
    expect((await library.settings()).showWords).toBe(true);
  });
  it('drops unknown fields and wrong settings', async () => {
    const data = JSON.parse((await make()).text);
    data.songs[0].song.extra = 'x';
    data.settings = { theme: 'neon', zoom: 1.5, volume: 'loud', micDelay: -5, timing: 1e9, tuning: 30 };
    const read = await readBackup(JSON.stringify(data));
    expect(read.entries[0].song).not.toHaveProperty('extra');
    expect(read.settings).toEqual({ ...DEFAULT_SETTINGS, zoom: 1.5, tuning: 30 });
  });
});

describe('findSongs', () => {
  it('searches without accents or case, and sorts', async () => {
    const songs = [
      (await entry(1, { title: 'Été', artist: 'Zoé', openedAt: 5000 })).song,
      (await entry(2, { title: 'Song 10', artist: '' })).song,
      (await entry(3, { title: 'Song 2', artist: 'Ann', favorite: true })).song,
    ];
    const titles = (list: Song[]) => list.map((song) => song.title);
    expect(titles(findSongs(songs, 'ZOE ete', 'title', false))).toEqual(['Été']);
    expect(titles(findSongs(songs, '', 'title', false))).toEqual(['Été', 'Song 2', 'Song 10']);
    expect(titles(findSongs(songs, '', 'artist', false))).toEqual(['Song 2', 'Été', 'Song 10']);
    expect(titles(findSongs(songs, '', 'recent', false))).toEqual(['Été', 'Song 2', 'Song 10']);
    expect(titles(findSongs(songs, '', 'recent', true))).toEqual(['Song 2']);
  });
});
