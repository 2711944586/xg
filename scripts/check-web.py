from argparse import ArgumentParser
from pathlib import Path
from threading import Thread
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw
import json

args = ArgumentParser()
args.add_argument('--url')
args.add_argument('--screenshots', type=Path)
args = args.parse_args()
root = Path.cwd()/'docs'
errors = set()
server = None

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(root), **kw)
    def translate_path(self, path):
        return super().translate_path(path.removeprefix('/xg'))
    def log_message(self, *a):
        pass

url = args.url
if not url:
    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    Thread(target=server.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{server.server_port}/xg/'
if not url.endswith('/'):
    url += '/'

def listen(page):
    page.on('pageerror', lambda err: errors.add(str(err)))
    page.on('console', lambda message: errors.add(f'{message.text} {message.location}') if message.type == 'error' else None)
    page.on('response', lambda response: errors.add(f'{response.status} {response.url}') if response.status >= 400 else None)

def current(page, expected):
    page.wait_for_function("""id => {
      const book = document.querySelector('#book');
      return book.dataset.page === id && !book.classList.contains('turning');
    }""", arg=expected, timeout=10000)

def interact(browser):
    page = browser.new_page(viewport={'width':1366,'height':768})
    listen(page)
    page.goto(url,wait_until='networkidle')
    paper=page.locator('#turn-paper')
    assert page.locator('#book-model').is_visible()
    page.locator('#edge-next').click()
    paper.wait_for(state='visible')
    if args.screenshots:
        page.screenshot(path=args.screenshots/'opening.jpg')
    page.keyboard.press('ArrowRight')
    current(page,'argument')

    bounds=page.locator('#edge-next').bounding_box()
    page.mouse.move(bounds['x'] + bounds['width'] * .6, bounds['y'] + bounds['height'] * .1)
    page.locator('#book.previewing').wait_for()
    paper.wait_for(state='visible')
    page.mouse.move(20, 100)
    current(page,'argument')

    for _ in range(3):
        page.keyboard.press('ArrowRight')
    current(page,'foundations')
    for _ in range(3):
        page.keyboard.press('ArrowLeft')
    current(page,'argument')

    bounds=page.locator('#edge-next').bounding_box()
    x=bounds['x']+bounds['width']*.57
    y=bounds['y']+bounds['height']*.25
    page.mouse.move(x,y)
    page.mouse.down()
    page.mouse.move(x-62,y+12,steps=8)
    paper.wait_for(state='visible')
    page.wait_for_timeout(175)
    if args.screenshots:
        page.screenshot(path=args.screenshots/'cancel-held.jpg')
    page.mouse.up()
    current(page,'argument')

    bounds=page.locator('#edge-prev').bounding_box()
    x=bounds['x']+bounds['width']*.43
    y=bounds['y']+bounds['height']*.77
    page.mouse.move(x,y)
    page.mouse.down()
    page.mouse.move(x+390,y-38,steps=14)
    paper.wait_for(state='visible')
    if args.screenshots:
        page.screenshot(path=args.screenshots/'reverse-held.jpg')
    page.mouse.up()
    current(page,'centenary')

    page.locator('#contents').click()
    assert page.locator('#toc-body a').count()==20
    assert page.get_by_role('link', name='图版出处与许可').is_visible()
    assert page.locator('#toc a[href="#requirements"]').is_visible()
    page.locator('#toc a[href="#leadership"]').click()
    current(page,'leadership')
    page.keyboard.press('ArrowRight')
    current(page,'people')
    page.evaluate("Promise.all([...document.querySelectorAll('#spread img')].map(img=>img.decode()))")
    assert page.locator('#spread img.unavailable').count()==0

    page.locator('#fullscreen').click()
    page.wait_for_function('document.fullscreenElement === document.getElementById("reader")')
    page.wait_for_function('document.querySelector("#reader").classList.contains("controls-hidden")')
    page.mouse.move(30,100)
    page.wait_for_function('!document.querySelector("#reader").classList.contains("controls-hidden")')
    page.evaluate('document.exitFullscreen()')
    page.wait_for_function('!document.fullscreenElement')
    page.set_viewport_size({'width':1536,'height':864})
    current(page,'people')
    page.goto(url+'#references')
    current(page,'closing')
    page.locator('#next').click()
    paper.wait_for(state='visible')
    current(page,'back')
    assert page.locator('#next').is_disabled()
    page.keyboard.press('ArrowLeft')
    current(page,'closing')
    page.close()

    fallback = browser.new_page(viewport={'width':1366,'height':768})
    listen(fallback)
    fallback.add_init_script("""const context = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, ...options) {
        return type.startsWith('webgl') ? null : context.call(this, type, ...options);
      };""")
    fallback.goto(url,wait_until='networkidle')
    fallback.keyboard.press('ArrowRight')
    current(fallback,'centenary')
    assert fallback.locator('#turn-paper').is_hidden()
    assert fallback.locator('#book-model').is_hidden()
    fallback.close()
    mobile = browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
    listen(mobile)
    mobile.goto(url, wait_until='networkidle')
    touch = mobile.context.new_cdp_session(mobile)
    touch.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': 332, 'y': 420}]})
    for x in range(308, 57, -25):
        touch.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': 420}]})
    touch.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    current(mobile, 'centenary')
    mobile.close()
    print('Open, queued turns, drag cancel, reverse drag, TOC, full screen, resize, close and WebGL fallback passed.',flush=True)

def classroom(browser):
    page = browser.new_page(viewport={'width':1366,'height':768}, reduced_motion='reduce')
    listen(page)
    page.clock.install()
    page.goto(url + '#closing', wait_until='networkidle')
    page.keyboard.press('d')
    current(page, 'cover')
    for seconds, destination in [(3.57,'centenary'),(1.48,'argument'),(15,'achievements'),
                                 (20,'spirit'),(15,'requirements'),(25,'textbook'),
                                 (10,'closing'),(13.5,'back')]:
        page.clock.fast_forward(round(seconds * 1000))
        current(page, destination)
    page.clock.fast_forward(1800)
    assert page.locator('#reader').get_attribute('data-demonstration') is None
    page.keyboard.press('d')
    current(page, 'cover')
    page.clock.fast_forward(3600)
    current(page, 'centenary')
    page.keyboard.press('Escape')
    page.clock.fast_forward(120000)
    current(page, 'centenary')
    page.keyboard.press('ArrowRight')
    current(page, 'argument')
    page.close()
    print('105-second classroom sequence, cancellation and free navigation passed.', flush=True)

def capture_turns(browser):
    page = browser.new_page(viewport={'width': 1366, 'height': 768})
    listen(page)
    # Exercise the exact production meshes at fixed progress with frozen time.
    # The hook exists only in this browser response.
    inspect = '''
      window.inspectFrame = async (destination, progress, grip) => {
        const index = pages.findIndex(entry => entry.id === destination);
        await Promise.all([prepare(page).ready, prepare(index).ready, window.PaperTexture.prepare()]);
        if (!turning && !begin(index)) throw Error('Unable to start staged turn');
        turning.grip = grip;
        paint(progress);
      };
      window.resetFrame = () => finish(false, false);
    '''

    def install(route):
        response = route.fetch()
        script = response.text().replace('  buildContents();', inspect + '\n  buildContents();')
        route.fulfill(response=response, body=script)

    page.route('**/reader.js?*', install)
    page.goto(url, wait_until='networkidle')
    scenes = [
        ('open', 'cover', 'centenary', .8),
        ('forward', 'leadership', 'people', .83),
        ('reverse', 'people', 'leadership', .18),
        ('close', 'closing', 'back', .77),
    ]
    for name, source, target, grip in scenes:
        page.goto(url + '#' + source)
        current(page, source)
        for value in (0, 15, 35, 50, 70, 90, 100):
            page.evaluate('args => inspectFrame(...args)', [target, value / 100, grip])
            assert page.locator('#turn-paper').is_visible()
            page.screenshot(path=args.screenshots / f'frame-{name}-{value:03}.jpg', quality=92)
        page.evaluate('resetFrame()')
    page.close()
    print('Captured 28 animation frames at defined progress points.', flush=True)

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge')
    for width,height in [(1920,1080),(1366,768),(390,844)]:
        page = browser.new_page(viewport={'width':width,'height':height}, reduced_motion='reduce', has_touch=width<500)
        listen(page)
        page.goto(url, wait_until='networkidle')
        assert page.locator('html').get_attribute('data-edition') == 'archive-20'
        assert page.locator('#folio').inner_text() == '01 / 20'
        cover = page.locator('.cover-plate')
        assert cover.locator('img').evaluate("img => img.decode().then(() => img.src.endsWith('/flag-raising-2021.webp'))")
        assert cover.locator('figcaption').count() == 0
        assert page.locator('.cover-subtitle').is_visible()
        cover_bounds = page.locator('.cover').bounding_box()
        photo_bounds = cover.locator('img').bounding_box()
        title_bounds = page.locator('.cover h1').bounding_box()
        subtitle_bounds = page.locator('.cover-subtitle').bounding_box()
        assert photo_bounds['height'] > cover_bounds['height'] * .33
        assert title_bounds['y'] + title_bounds['height'] <= photo_bounds['y']
        assert photo_bounds['y'] + photo_bounds['height'] <= subtitle_bounds['y']
        assert subtitle_bounds['y'] + subtitle_bounds['height'] < cover_bounds['y'] + cover_bounds['height']
        ids = page.evaluate('EDITION.pages.map(page => page.id)')
        assert len(ids) == 20 and len(set(ids)) == 20 and 'references' not in ids
        layout = []
        images = set()
        for i,id in enumerate(ids):
            page.goto(url+'#'+id)
            current(page,id)
            assert page.locator('#folio').inner_text()==f'{i+1:02} / 20'
            page_images = page.locator('#spread img').evaluate_all('items => items.map(img => img.src)')
            assert page.locator('#spread .plate figcaption a').count() == 0
            assert len(page_images) == len(set(page_images))
            assert not images.intersection(page_images), (id, images.intersection(page_images))
            images.update(page_images)
            result = page.evaluate("""async () => {
                await document.fonts.ready;
                await Promise.all([...document.querySelectorAll('#spread img')].map(img => img.decode()));
                const leaves = [...document.querySelectorAll('#spread .leaf:not(.empty)')].filter(l=>!l.classList.contains('jacket'));
                return [document.documentElement.scrollWidth,document.documentElement.scrollHeight,
                  leaves.map(leaf => {
                    const b=leaf.getBoundingClientRect();
                    const content=[...leaf.querySelectorAll('p,li,dd,dt,figure,img,table,h2,h3')];
                    return [Math.max(...content.map(c=>c.getBoundingClientRect().bottom-b.bottom),0),
                      Math.max(...content.map(c=>c.getBoundingClientRect().right-b.right),0),
                      leaf.scrollHeight - leaf.clientHeight];
                  })];
            }""")
            if result[0] > width or (width > 920 and result[1] > height) or any(max(leaf) > 2 for leaf in result[2]):
                layout.append((i+1,id,result))
            if id == 'achievements' and width > 920:
                left, right = [page.locator(f'.leaf-{side} .era-matrix tr').evaluate_all(
                    'rows => rows.map(row => [row.getBoundingClientRect().top, row.getBoundingClientRect().height])'
                ) for side in ('left', 'right')]
                assert max(abs(a-b) for l, r in zip(left, right) for a, b in zip(l, r)) < 2, (left, right)
            if args.screenshots:
                args.screenshots.mkdir(exist_ok=True,parents=True)
                page.screenshot(path=args.screenshots/f'{width}-{i+1:02}.jpg',full_page=width<500, quality=91)
        print(width,height,'ALL 20','layout overflows:',json.dumps(layout),flush=True)
        if args.screenshots:
            card_w,card_h,cols = (264,179,4) if width>500 else (174,220,5)
            sheet=Image.new('RGB',(card_w*cols,card_h*(20//cols)), '#322a27')
            draw=ImageDraw.Draw(sheet)
            for i in range(20):
                im=Image.open(args.screenshots/f'{width}-{i+1:02}.jpg').convert('RGB')
                im.thumbnail((card_w-4,card_h-18))
                x=i%cols*card_w;y=i//cols*card_h
                sheet.paste(im,(x,y+16))
                draw.text((x+4,y+2),str(i+1),fill='white')
            sheet.save(args.screenshots/f'{width}-contact.jpg',quality=92)
        assert not layout, layout
        page.close()
    interact(browser)
    classroom(browser)
    if args.screenshots:
        capture_turns(browser)
    assert not errors, sorted(errors)
    print('No browser errors.', flush=True)
    browser.close()

if server:
    server.shutdown()
