"""Finds every English string the extension shows. Used by i18n.py."""
import re
from html.parser import HTMLParser
from pathlib import Path

EXT = Path(__file__).resolve().parent.parent / 'extension'
ATTRS = {'aria-label', 'title', 'placeholder', 'data-tip', 'data-implied-title'}
PAGES = ['options/options.html', 'popup/popup.html', 'welcome/welcome.html']
STRING = r"""('(?:[^'\\]|\.)*'|"(?:[^"\\]|\.)*")"""


def unquote(literal):
    return literal[1:-1].replace("\'", "'").replace('\\"', '"')


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.found, self.skip = [], 0

    def handle_starttag(self, tag, attrs):
        self.skip += tag in ('script', 'style')
        self.found += [v for k, v in attrs if k in ATTRS and v]

    def handle_endtag(self, tag):
        self.skip -= tag in ('script', 'style')

    def handle_data(self, data):
        text = re.sub(r'\s+', ' ', data).strip()
        if text and not self.skip:
            self.found.append(text)


def block(source, start, end):
    i = source.index(start)
    return source[i:source.index(end, i)]


def strings():
    found = []
    for name in PAGES:
        page = Page()
        page.feed((EXT / name).read_text(encoding='utf-8'))
        found += page.found
    for path in EXT.rglob('*.js'):
        source = path.read_text(encoding='utf-8')
        found += [unquote(s) for s in re.findall(r'\bt\(' + STRING, source)]
    # Text passed to t() through a variable.
    source = (EXT / 'ui/focus-map.js').read_text(encoding='utf-8')
    found += [unquote(s) for s in re.findall(r'\b(?:label|desc): ' + STRING, source)]
    source = (EXT / 'content/enhance.js').read_text(encoding='utf-8')
    for start in ('const YOU_LINKS', 'const CREATE_LINKS'):
        found += re.findall(r"\['\w+', '([^']+)'", block(source, start, '];'))
    found += re.findall(r"label: '([^']+)'", block(source, 'const MENU_GROUPS', '};'))
    source = (EXT / 'content/tools.js').read_text(encoding='utf-8')
    found += re.findall(r"\['\w+', '([^']+)'", block(source, 'const FILTERS', '];'))
    found += ['Volume boost', 'Undo', 'Redo']
    source = (EXT / 'shared/blocklist.js').read_text(encoding='utf-8')
    found += re.findall(r"'([^']+)'", block(source, 'const CATEGORIES', '];'))
    # Only text with words in it.
    return sorted({s for s in found if re.search(r'[A-Za-z]{2}', s)})


if __name__ == '__main__':
    for s in strings():
        print(s)
