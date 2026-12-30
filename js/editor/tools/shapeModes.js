/** Что делать с нарисованной формой: новое здание, крыло к дому или вырез (внутри дома — двор). Общее для «Коробки» и «Контура». */
export const MODES = { new: 'Новое', add: 'Пристроить', cut: 'Вырезать' };
const SCOPES = { all: 'Все этажи', one: 'Этот этаж' };

export const MODE_OPTIONS = ({ mode }) => [
  { key: 'mode', label: 'Что сделать', type: 'segmented', options: MODES },
  ...(mode === 'new' ? [] : [{ key: 'scope', label: 'Где', type: 'segmented', options: SCOPES }]),
];

export const modeText = ({ mode, scope }) => `${MODES[mode]} · ${SCOPES[scope].toLowerCase()}`;

export const applyShape = (tool, points) => tool.app.commands.combineShape(points, tool.settings.mode, tool.settings.scope === 'all');
