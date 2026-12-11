import { type Notice, onNotice } from '../../notices';

// undefined where the notice went away
const log: (Notice | undefined)[] = [];

onNotice((notice) => {
  log.push(notice);
});

export function clearLog(): void {
  log.length = 0;
}

// since the log was cleared
export function shownNotices(): readonly Notice[] {
  return log.filter((notice) => notice !== undefined);
}

// undefined while no notice shows
export function noticeNow(): Notice | undefined {
  return log.at(-1);
}
