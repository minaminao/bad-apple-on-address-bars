export const columns = 59;
export const rows = 24;
export const fps = 15;
const stride = columns * rows / 8;

export function readGrid(bytes) {
  if (bytes.length !== 3286 * stride) throw Error('Invalid grid data');
  return {
    duration: bytes.length / stride / fps,
    rows(frame) {
      const index = Math.max(0, Math.min(Math.floor(frame), bytes.length / stride - 1));
      let bit = index * stride * 8;
      return Array.from({length: rows}, () => {
        let line = '';
        for (let i = 0; i < columns; i++, bit++) {
          line += bytes[bit >> 3] & (1 << (bit & 7)) ? '⬜' : '⬛';
        }
        return line;
      });
    }
  };
}

// The official video shows a single, static credit screen after the shadow cut.
const credits=[
  ['Bad Apple!! feat.nomico','(Shadow Animation Version)'],
  ['Bad Apple!! Original Score','ZUN','(Team Shang-hai Alice)'],
  ['Shadow Animation','あにら'],
  ['Vocal','nomico'],
  ['Arrange','Masayoshi Minoshima','(Alstroemeria Records)'],
  ['Lyric','Haruka'],
  ['Release','10.27.2009','(Niconico Douga)'],
  ['Address Bar','minaminao']
];

// Chrome displays spaces as %20, so black cells also serve as padding.
const cellWidth = 20;

export function creditRows(measure) {
  const lines = Array(rows).fill('');
  credits.forEach(([role, name, detail], i) => {
    lines[i * 3] = role;
    lines[i * 3 + 1] = detail ? name + ' ' + detail : name;
  });
  return lines.map(line => {
    const words = line.split(' ');
    const width = words.reduce((sum, word) => sum + measure(word), 0) + (words.length - 1) * cellWidth;
    const padding = Math.max(0, columns - width / cellWidth);
    const left = Math.round(padding / 2);
    const right = Math.round(padding) - left;
    return '⬛'.repeat(left) + words.join('⬛') + '⬛'.repeat(right);
  });
}
