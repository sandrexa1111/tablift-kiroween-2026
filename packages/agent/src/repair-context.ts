import { readApprovedSource } from './approved-source.js';

export function repairRegions(repo: string, allowed: readonly string[], modal: boolean) {
  return allowed.flatMap(path => {
    const lines = readApprovedSource(repo, allowed, path).split('\n');
    const functions = lines.flatMap((line, index) => {
      const match = /^(?:export\s+)?(?:async\s+)?function\s+(\w+)\(/.exec(line);
      return match ? [{ line: index, name: match[1] }] : [];
    });
    const indexes = functions.flatMap(({ name }, index) =>
      (modal ? /(?:open|close|dismiss|setup).*modal|dialog.*(?:open|close)/i : /focus|keyboard|continue|activate/i).test(name)
        ? [index] : []);
    const ranges: { start: number; end: number }[] = [];
    for (const index of indexes) {
      const start = functions[index].line;
      const end = functions[index + 1]?.line ?? lines.length;
      const previous = ranges.at(-1);
      if (previous && start - previous.end <= 8 && end - previous.start <= 112) previous.end = end;
      else ranges.push({ start: Math.max(0, start - 3), end: Math.min(end, start + 109) });
    }
    if (!ranges.length) {
      const firstHint = lines.findIndex(line => /(?:focus|tabindex|continue|keydown)/i.test(line));
      const start = lines.length <= 110 ? 0 : Math.max(0, firstHint - 20);
      ranges.push({ start, end: Math.min(lines.length, start + 110) });
    }
    return ranges.slice(0, 3).map(({ start, end }, index) => ({
      id: path + ':' + (index + 1), path, startLine: start + 1, endLine: end,
      symbols: functions.filter(fn => fn.line >= start && fn.line < end).map(fn => fn.name).slice(0, 10),
    }));
  });
}
