import { TEXTS } from '../../texts';

export type RecordedText = { text: string; visible: boolean; interactive: boolean };

export function isSchoolGoal(text: string): boolean {
  return Object.values(TEXTS).some(({ school }) => text === `${school.name} · ${school.arriveBy}`);
}

export function recordSceneText({ calls, texts, text }: { readonly calls: string[]; readonly texts: RecordedText[]; readonly text: string | number }): object {
  const state: RecordedText = { text: String(text), visible: true, interactive: false };
  texts.push(state);
  calls.push('add.text');
  let fontSize = 16;
  const self: object = new Proxy(state, {
    get: (target, property) => {
      if (property in target) return Reflect.get(target, property);
      if (property === 'then') return undefined;
      if (property === 'width') return state.text.length * fontSize * 0.6;
      if (property === 'height') return fontSize * 1.2;
      return (...args: unknown[]): object => {
        calls.push(`add.text().${String(property)}`);
        if (property === 'setText') state.text = String(args[0]);
        if (property === 'setFontSize') fontSize = Number.parseFloat(String(args[0]));
        if (property === 'setVisible') state.visible = args[0] === true;
        if (property === 'setInteractive') state.interactive = true;
        if (property === 'disableInteractive') state.interactive = false;
        if (property === 'destroy') state.visible = false;
        return self;
      };
    },
  });
  return self;
}
