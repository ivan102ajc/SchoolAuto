import {allowed, schedule, group, scan, csv} from './core.mjs';

const get = id => document.getElementById(id);
const read = get('read'), status = get('status'), download = get('download');
const drafts = [];
function invalidate() {
  download.hidden = true;
  if (download.href) URL.revokeObjectURL(download.href);
  status.textContent = '';
}
function add(values = []) {
  invalidate();
  const row = document.createElement('div');
  row.className = 'grid';
  const check = document.createElement('input');
  check.type = 'checkbox';
  check.title = 'Подтверждаю урок и отсутствие данных учеников';
  check.onchange = invalidate;
  row.append(check);
  const fields = ['Дата','Время','Класс','Предмет','Тема','Срок'].map((title,i) => {
    const field = document.createElement('input');
    field.type = i === 0 || i === 5 ? 'date' : 'text';
    field.autocomplete = 'off';
    field.title = title;
    field.placeholder = ['','08:30','7-А','Предмет','Тема',''][i];
    field.value = values[i] || '';
    field.oninput = () => { check.checked = false; invalidate(); };
    row.append(field);
    return field;
  });
  get('rows').append(row);
  drafts.push({check, fields});
}
read.onclick = async () => {
  read.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({active:true, currentWindow:true});
    if (!allowed(tab?.url)) throw Error();
    const [{result}] = await chrome.scripting.executeScript({
      target:{tabId:tab.id}, func:scan, args:[schedule.source, group.source]
    });
    if (!Array.isArray(result)) throw Error();
    get('editor').hidden = false;
    result.forEach(add);
    status.textContent = result.length ? 'Черновики: ' + result.length + '. Дополните пропуски.' : 'Уроки не распознаны. Добавьте их вручную.';
  } catch {
    read.disabled = false;
    status.textContent = 'Не удалось проверить расписание. Нужна открытая вкладка расписания и видимая кнопка школы «Учитель».';
  }
};
get('add').onclick = () => add();
get('prepare').onclick = () => {
  invalidate();
  try {
    const text = csv(drafts.map(({check,fields}) => ({confirmed:check.checked, values:fields.map(f=>f.value)})));
    download.href = URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));
    download.hidden = false;
  } catch (error) { status.textContent = error.message; }
};
