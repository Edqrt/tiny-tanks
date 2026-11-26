// Original compositions. MasterMOD informs orchestration, tempo and rhythm only.
// Notes: [tick, BGM instrument, MIDI pitch, length ticks, velocity, volume].
export const RESULT_SCORE = {
  clear: {
    bpm:80,
    notes:[
      // D major pickup: stepwise motion, then a turn before the cadence.
      [0,'piccolo',62,39,78,127],
      [40,'piccolo',64,39,84,127],
      [80,'piccolo',66,39,92,127],
      [120,'piccolo',69,39,100,127],
      [160,'piccolo',67,39,88,127],
      [160,'piccolo',71,39,106,127],
      [200,'piccolo',69,39,96,127],
      [200,'piccolo',73,39,114,127],
      // G -> A7 -> D; the upper voice rises B-C#-D.
      [240,'piccolo',62,119,106,127],
      [240,'piccolo',67,119,112,127],
      [240,'piccolo',71,119,120,127],
      [480,'piccolo',61,119,104,127],
      [480,'piccolo',67,119,110,127],
      [480,'piccolo',73,119,122,127],
      [720,'piccolo',62,179,112,127],
      [720,'piccolo',66,179,118,127],
      [720,'piccolo',74,179,125,127],
      // A softer F#-D answer closes on the tonic.
      [1080,'piccolo',66,59,90,127],
      [1200,'piccolo',62,239,78,127],
    ],
  },
  fail: {
    bpm:120,
    notes:[
      // A-G-F-E-D against E-C#-D-Bb-Ab.
      [0,'piccolo',69,159,120,127],
      [0,'piccolo',76,159,124,127],
      [160,'piccolo',67,159,116,127],
      [160,'piccolo',73,159,120,127],
      [320,'piccolo',65,159,110,127],
      [320,'piccolo',74,159,116,127],
      [480,'piccolo',64,239,106,127],
      [480,'piccolo',70,239,112,127],
      // A diminished D chord fades, followed by a distant A chime.
      [960,'piccolo',62,239,100,127],
      [960,'piccolo',65,239,104,127],
      [960,'piccolo',68,239,108,127],
      [1440,'chimes',69,479,67,78],
    ],
  },
};
