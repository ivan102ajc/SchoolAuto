import io
import unittest
import zipfile
from xml.sax.saxutils import escape

from books import read_book


SHEET = '7 «Д»'
SUBJECT = 'Труд (технология)'
GROUP = SUBJECT + ' 7-Д'
URL = 'https://www.gosuslugi.ru/lesson/demo?orderExtId=TEST-1'
REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'


def row(n=2, title='Макет', url=URL):
    return (f'<row r="{n}"><c r="E{n}" t="inlineStr"><is><t>{escape(title)}</t></is></c>'
            f'<c r="G{n}" t="inlineStr"><is><t>{escape(url)}</t></is></c></row>')


HEADER = row(1, 'Наименование урока', 'Ссылка на контент')


def book(*sheets, extra=None, target='/xl/worksheets/s1.xml'):
    buf = io.BytesIO()
    names = rels = ''
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
        for i, (name, body) in enumerate(sheets or [(SHEET, HEADER + row())], 1):
            path = f'worksheets/s{i}.xml'
            names += f'<sheet name="{name}" r:id="r{i}"/>'
            rels += f'<Relationship Id="r{i}" Type="{REL}/worksheet" Target="{target if i == 1 else path}"/>'
            z.writestr('xl/' + path, f'<worksheet xmlns="{MAIN}"><sheetData>{body}</sheetData></worksheet>')
        z.writestr('xl/workbook.xml', f'<workbook xmlns="{MAIN}" xmlns:r="{REL}"><sheets>{names}</sheets></workbook>')
        z.writestr('xl/_rels/workbook.xml.rels', f'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">{rels}</Relationships>')
        for path, data in (extra or {}).items():
            z.writestr(path, data)
    return buf.getvalue()


class Books(unittest.TestCase):
    def test_conflicting_cell_coordinates(self):
        for body in (row() + row(2, 'Другой', URL + '2'),
                     row().replace(' r="2"', '').replace('G2', 'G3'),
                     row().replace('</is>', '</is><v>TEST</v>')):
            with self.subTest(body=body):
                self.reject(book((SHEET, HEADER + body)))

    def test_xml_limits(self):
        for strings in ('<!DOCTYPE sst [<!ENTITY x "TEST">]><sst>&x;</sst>',
                        '<sst>' + '<r>' * 80 + '</r>' * 80 + '</sst>',
                        '<sst>' + '<r/>' * 210000 + '</sst>'):
            with self.subTest(length=len(strings)):
                self.reject(book(extra={'xl/sharedStrings.xml': strings}))
        self.reject(book((SHEET, HEADER + row(title='a' * 5000))))

    def test_zip_limits(self):
        for extra in ({'big': b'0' * (9 << 20)}, {str(i): '' for i in range(600)},
                      {'XL/WORKBOOK.XML': ''}, {str(i): b'0' * (4 << 20) for i in range(9)}):
            with self.subTest(count=len(extra)):
                self.reject(book(extra=extra))

    def test_bad_archive_and_relationships(self):
        for data in (b'TEST', book()[:-40], book((SHEET, HEADER + row()), (SHEET, HEADER + row())),
                     book(target='../TEST.xml'), book(target='/xl/worksheets/other.xml'),
                     book((SHEET, HEADER + '<invalid>TEST')), book(extra={'../TEST': ''}),
                     book((SHEET, HEADER + '<row><c r="G2" t="s"><v>-1</v></c></row>'))):
            with self.subTest(size=len(data)):
                self.reject(data)

    def test_structure(self):
        for body in (HEADER, HEADER.replace('урока', 'темы') + row(), HEADER + row(title=''),
                     HEADER + row(title='=TEST'), HEADER + row().replace('<is>', '<f>TEST</f><is>'),
                     HEADER + row().replace('G2', 'G3'), HEADER + row().replace('</row>', '<c r="G2"/></row>')):
            with self.subTest(body=body):
                self.reject(book((SHEET, body)))
        data = book((SHEET, HEADER + '<row r="2"/>' + row(3) + row(4, 'Б', URL + '2')))
        self.assertEqual([x['title'] for x in read_book(data, SHEET, GROUP, SUBJECT)], ['Макет', 'Б'])

    def test_duplicates(self):
        for duplicate in (row(3), row(3, url=URL + '0'), row(3, title='Другой')):
            with self.subTest(duplicate=duplicate):
                self.reject(book((SHEET, HEADER + row() + duplicate)))

    def test_cross_sheet_scope(self):
        for url in (URL, URL + '&x=2'):
            with self.subTest(url=url):
                self.reject(book((SHEET, HEADER + row()), ('7 «А»', row(url=url))))
        data = book(('Сводка', row()), (SHEET, HEADER + row()), ('7 «Б»', row(url=URL + '0')))
        self.assertEqual(len(read_book(data, SHEET, GROUP, SUBJECT)), 1)

    def reject(self, data):
        with self.assertRaisesRegex(ValueError, '[А-Яа-я]') as caught:
            read_book(data, SHEET, GROUP, SUBJECT)
        self.assertNotIn('TEST', str(caught.exception))

    def test_assigned_url_only(self):
        for url in ('https://example.invalid/?orderExtId=TEST', URL.replace('https', 'http'),
                    URL.replace('.ru', '.ru.example'), URL.replace('www.', 'TEST@www.'),
                    URL + '&orderExtId=', URL + '&orderExtId=2', URL.split('?')[0],
                    URL.split('=')[0] + '=', URL + ' x', URL + '%0A', URL + '#TEST'):
            with self.subTest(url=url):
                self.reject(book((SHEET, HEADER + row(url=url))))

    def test_shared_rich_text(self):
        strings = f'<sst xmlns="{MAIN}"><si><r><t>Ма</t></r><r><t>кет</t></r></si></sst>'
        body = f'<row r="2"><c r="E2" t="s"><v>0</v></c><c r="G2" t="str"><v>{URL}</v></c></row>'
        data = book((SHEET, HEADER + body), extra={'xl/sharedStrings.xml': strings})
        item, = read_book(data, SHEET, GROUP, SUBJECT)
        self.assertEqual((item['title'], item['url']), ('Макет', URL))

    def test_csv_group(self):
        self.assertEqual(read_book(book(), SHEET, '7-Д', SUBJECT)[0]['group'], '7-Д')

    def test_exact_scope(self):
        physics = 'Физика 7 «Д»'
        data = book((physics, HEADER + row()), target='worksheets/s1.xml')
        self.assertEqual(read_book(data, physics, 'Физика 7–Д (1)', 'Физика')[0]['url'], URL)
        for sheet, group, subject in [(physics, GROUP, SUBJECT), (physics, 'Физика 7-А', 'Физика'),
                                      (physics, GROUP, 'Физика'), (SHEET, GROUP, SUBJECT),
                                      (physics, 'Химия 7-Д', 'Химия')]:
            with self.subTest(group=group, sheet=sheet), self.assertRaisesRegex(ValueError, '[А-Яа-я]'):
                read_book(data, sheet, group, subject)

    def test_import(self):
        data = book((SHEET, HEADER + row(title='Макет &quot;А&quot;')))
        self.assertEqual(read_book(data, SHEET, GROUP, SUBJECT), [dict(
            group=GROUP, subject=SUBJECT, kind='ЦОК', topic='Макет "А"', title='Макет "А"', url=URL)])
