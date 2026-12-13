"""Offline import of a classroom library, not a general Excel reader."""
import html
import io
import re
import zipfile
from urllib.parse import parse_qs, urlsplit
from xml.etree import ElementTree as ET


_RID = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'


class _LimitedTree(ET.TreeBuilder):
    depth = count = 0

    def doctype(self, name, pubid, system):
        raise ValueError

    def start(self, tag, attrs):
        self.depth += 1
        self.count += 1
        if self.depth > 48 or self.count > 200_000 or len(attrs) > 128 or len(tag) > 512:
            raise _BookError('Превышены ограничения структуры XML.')
        return super().start(tag, attrs)

    def end(self, tag):
        self.depth -= 1
        return super().end(tag)


def _xml(z, path):
    parser = ET.XMLParser(target=_LimitedTree())
    with z.open(path) as source:
        while chunk := source.read(65536):
            parser.feed(chunk)
    return parser.close()


def _sheets(z):
    rels = _xml(z, 'xl/_rels/workbook.xml.rels')
    targets = {}
    for r in rels:
        if r.get('Type', '').endswith('/worksheet'):
            rid = r.attrib['Id']
            if rid in targets or r.get('TargetMode', 'Internal') != 'Internal':
                raise ValueError
            targets[rid] = r.attrib['Target']
    paths = {}
    for node in _xml(z, 'xl/workbook.xml').findall('{*}sheets/{*}sheet'):
        target = targets[node.attrib[_RID]]
        path = target[1:] if target.startswith('/') else 'xl/' + target
        name = node.attrib['name']
        if (not re.fullmatch(r'xl/worksheets/[^/]+\.xml', path) or path not in z.NameToInfo
                or name in paths or path in paths.values()):
            raise ValueError
        paths[name] = path
    return paths


def _text(node):
    return ''.join(t.text or '' for t in node.iterfind('.//{*}t'))


def _cell(cell, shared):
    inline = cell.get('t') == 'inlineStr'
    if (cell.find('{*}f') is not None or len(cell.findall('{*}is')) > int(inline)
            or len(cell.findall('{*}v')) > int(not inline)):
        raise _BookError('Неоднозначная ячейка или формула в библиотеке.')
    value = _text(cell) if inline else cell.findtext('{*}v', '')
    if cell.get('t') == 's':
        if not re.fullmatch('[0-9]{1,7}', value):
            raise ValueError
        value = shared[int(value)]
    if len(value) > 4096:
        raise _BookError('Слишком длинное значение в библиотеке.')
    return value


def _rows(z, path, shared):
    seen = set()
    for row in _xml(z, path).iterfind('{*}sheetData/{*}row'):
        values = {}
        number = row.get('r')
        for cell in row.iterfind('{*}c'):
            address = cell.attrib['r']
            col = address.rstrip('0123456789')
            if col not in ('E', 'G'):
                continue
            ref = re.fullmatch(r'[EG]([1-9][0-9]{0,6})', address)
            if not ref or (number is not None and number != ref[1]) or address in seen:
                raise _BookError('Проверьте адреса ячеек в библиотеке.')
            seen.add(address)
            number = ref[1]
            values[col] = _cell(cell, shared)
        yield values.get('E', ''), values.get('G', '')


def _assignment(url):
    if (len(url) > 4096 or not url.isprintable() or re.search(r'\s|[#\\]|%(?![\da-fA-F]{2})', url)
            or not url.startswith(('https://www.gosuslugi.ru/', 'https://www.gosuslugi.ru?'))):
        return None
    ids = parse_qs(urlsplit(url).query, keep_blank_values=True).get('orderExtId', [])
    if len(ids) == 1 and ids[0] and ids[0].isprintable() and not re.search(r'\s|�', ids[0]):
        return ids[0]
    return None


def read_book(data: bytes, sheet: str, group: str, subject: str) -> list[dict]:
    prefixes = {'Труд (технология)': '', 'Физика': 'Физика '}
    if not all(isinstance(s, str) and s == s.strip() and s.isprintable() for s in (group, subject, sheet)) or subject not in prefixes:
        raise ValueError('Проверьте класс и предмет.')
    match = re.fullmatch(r'([0-9]{1,2})[-–]([А-ЯЁа-яё]+)(?: .+)?', group.removeprefix(subject + ' '))
    if not match or sheet != f'{prefixes[subject]}{match[1]} «{match[2]}»':
        raise ValueError('Лист не соответствует группе и предмету.')
    try:
        return _read(data, sheet, group, subject)
    except _BookError as exc:
        raise ValueError(str(exc)) from None
    except Exception:
        # Never expose untrusted filenames, cell values or XML parser diagnostics.
        raise ValueError('Некорректная или повреждённая книга XLSX.') from None


class _BookError(ValueError):
    pass


def _read(data, sheet, group, subject):
    if not isinstance(data, bytes) or len(data) > 10 << 20 or data.count(b'PK\x01\x02') > 512:
        raise _BookError('Превышен размер книги или число файлов.')
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        seen = set()
        total = 0
        for entry in z.infolist():
            total += entry.file_size
            if entry.file_size > 8 << 20 or total > 32 << 20:
                raise _BookError('Превышен размер распакованной книги.')
            if entry.flag_bits & 1 or entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
                raise ValueError
            name = entry.filename
            if (name.casefold() in seen or name != entry.orig_filename or '\\' in name
                    or ':' in name or set(name.rstrip('/').split('/')) & {'', '.', '..'}):
                raise ValueError
            seen.add(name.casefold())
        paths = _sheets(z)
        if sheet not in paths:
            raise _BookError('Лист класса не найден.')
        strings = 'xl/sharedStrings.xml'
        shared = [_text(s) for s in _xml(z, strings).iterfind('{*}si')] if strings in z.namelist() else []
        rows = _rows(z, paths[sheet], shared)
        if next(rows, None) != ('Наименование урока', 'Ссылка на контент'):
            raise _BookError('Проверьте заголовки столбцов E и G.')
        result = []
        assigned = set()
        titles = set()
        for name, url in rows:
            if not name and not url:
                continue
            key = _assignment(url)
            if not key:
                raise _BookError('Некорректная ссылка на назначенный урок.')
            title = html.unescape(name)
            if not title or title != title.strip() or not title.isprintable() or title[0] in '=+-@':
                raise _BookError('Некорректное название урока.')
            if key in assigned or title in titles:
                raise _BookError('Повтор названия урока или назначения.')
            assigned.add(key)
            titles.add(title)
            result.append(dict(group=group, subject=subject, topic=title, kind='ЦОК', title=title, url=url))
        if not result:
            raise _BookError('На листе нет назначенных уроков.')
        for other, path in paths.items():
            if other not in (sheet, 'Сводка'):
                for _, url in _rows(z, path, shared):
                    if _assignment(url) in assigned:
                        raise _BookError('Назначение встречается на другом листе.')
        return result
