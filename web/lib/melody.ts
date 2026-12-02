// Server-side melody extraction: guide / part stems → notes, or a MIDI file → notes.
import fs from 'node:fs';
import { parseMidi } from './music/midi';
import { estimateKey, segmentNotes, type Note } from './music/notes';
import { pitchTrack } from './music/pitch';
import { decodePcm } from './processing';

export async function notesFromAudio(file: string): Promise<Note[]> {
  const pcm = await decodePcm(file, 16000);
  const { hopSec, midi } = pitchTrack(pcm, 16000, 160, 1024);
  return segmentNotes(midi, hopSec);
}

export function notesFromMidiFile(file: string): Note[] {
  return parseMidi(new Uint8Array(fs.readFileSync(file)));
}

export const doPcOf = (notes: Note[]) => (notes.length ? estimateKey(notes).doPc : 0);
