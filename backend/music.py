"""Music search & download helper.

Provides simple HTML scraping (non-JS) for gequbao search.
Keeps logic lightweight and synchronous (requests + BeautifulSoup).

Note: This module must remain standalone (no importing of Flask blueprints)
so that relative import resolution works both when imported as
`backend.music` and when the package is relocated (e.g. copied to /app
and launched via run.py fallback path). Avoid importing `backend.routes`
or `api_bp` here; route registration happens in `routes/music.py`.
"""
from __future__ import annotations

import os, re, urllib.parse, time, contextlib, html as _html
from dataclasses import dataclass
from typing import List, Optional, Tuple

import requests
from bs4 import BeautifulSoup

BASE = "https://www.gequbao.com"
SEARCH = BASE + "/s/"
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")

HEADERS = {
    "User-Agent": UA,
    "Accept-Language": "zh-CN,zh;q=0.9",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
    "Connection": "close",
    "Referer": BASE + "/",
    "DNT": "1",
    "Upgrade-Insecure-Requests": "1",
}

@dataclass
class MusicSearchItem:
    title: str
    page_url: str
    download_url: Optional[str] = None
    cover_url: Optional[str] = None


def _sanitize_filename(name: str) -> str:
    name = name.strip().replace('\n',' ').replace('\r',' ')
    name = re.sub(r'[\\/:*?"<>|]+', '_', name)
    name = re.sub(r'\s+', ' ', name).strip()
    return name or 'track'


def search(keyword: str, limit: int = 15, timeout: int = 10) -> List[MusicSearchItem]:
    if not keyword.strip():
        return []
    q = urllib.parse.quote(keyword.strip())
    url = SEARCH + q
    r = requests.get(url, headers=HEADERS, timeout=timeout)
    r.raise_for_status()
    soup = BeautifulSoup(r.text, 'html.parser')
    items: List[MusicSearchItem] = []
    for a in soup.select('a.music-link.d-block'):
        href = a.get('href') or ''
        if not href:
            continue
        full = href if href.startswith('http') else urllib.parse.urljoin(BASE, href)
        title = a.get_text(strip=True) or '未知歌曲'
        items.append(MusicSearchItem(title=title, page_url=full))
        if len(items) >= limit:
            break
    return items


def _parse_title_and_download_from_html(html: str) -> Tuple[Optional[str], Optional[str], Optional[str]]:
    """复制 Test.py 里的解析思路：
    1. 标题优先取 h1.badge.badge-light-green；再退 h1/h2；再退 og:title。
    2. 期望存在 a[download="标题.mp3"]；若无则找任意 a[download$=".mp3" i]；再退找任意 a[download] 里值以 .mp3 结尾。
    3. 再无则用正则匹配页面中出现的 mp3 链接。
    """
    soup = BeautifulSoup(html, 'html.parser')
    title_el = soup.select_one('h1.badge.badge-light-green')
    title = title_el.get_text(strip=True) if title_el else None
    if not title:
        alt = soup.select_one('h1, h2')
        if alt:
            title = alt.get_text(strip=True) or None
    if not title:
        meta = soup.select_one('meta[property="og:title"]')
        if meta and meta.get('content'):
            title = meta.get('content').strip()
    download_url: Optional[str] = None
    cover_url: Optional[str] = None
    expect_attr = f"{title}.mp3" if title else None
    a_tag = None
    if expect_attr:
        a_tag = soup.select_one(f'a[download="{expect_attr}"]')
    if not a_tag:
        # 任何以 .mp3 结尾的 download
        a_tag = soup.select_one('a[download$=".mp3" i]')
    if not a_tag:
        for a in soup.select('a[download]'):
            dval = (a.get('download') or '').strip()
            if dval.lower().endswith('.mp3'):
                a_tag = a
                break
    if a_tag:
        href = a_tag.get('href') or ''
        if href:
            if not href.startswith('http'):
                href = urllib.parse.urljoin(BASE, href)
            download_url = href
    # 尝试获取封面：div.aplayer-pic 可能含有 style="background-image:url(...)"
    try:
        pic_div = soup.select_one('div.aplayer-pic')
        if pic_div:
            raw_style = pic_div.get('style') or ''
            # 解码 HTML 实体（&quot; 等）
            style = _html.unescape(raw_style)
            # 统一去掉多余空白
            # 先尝试匹配 background(-image): url(...) 形式
            patterns = [
                r"background(?:-image)?\s*:[^;]*?url\((['\"]?)(.+?)\1\)",
                r"url\((['\"]?)(.+?)\1\)"
            ]
            cu = None
            for pat in patterns:
                m = re.search(pat, style, re.I)
                if m:
                    cu = m.group(2).strip()
                    break
            if cu:
                # 过滤空 / data URI / css variables
                if cu and not cu.startswith(('data:', 'var(')):
                    if not cu.startswith('http'):
                        cu = urllib.parse.urljoin(BASE, cu)
                    cover_url = cu
    except Exception:
        pass
    if not cover_url:
        # 兜底尝试 og:image
        meta_cover = soup.select_one('meta[property="og:image"], meta[name="og:image"]')
        if meta_cover and meta_cover.get('content'):
            cu = meta_cover.get('content').strip()
            if cu:
                if not cu.startswith('http'):
                    cu = urllib.parse.urljoin(BASE, cu)
                cover_url = cu

    if not download_url:
        m = re.search(r"https?://[^\s\"']+\.mp3", html)
        if m:
            download_url = m.group(0)
    return title, download_url, cover_url


def _browser_fetch_detail_interactive(url: str, wait_time: float = 12.0, debug: Optional[list] = None) -> str:
    """Browser mode similar to Test.py: open page, click potential download elements, capture mp3 URLs, return final HTML (with popup/html annotations if any)."""
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        raise RuntimeError('playwright not installed. Run: pip install playwright && python -m playwright install chromium')
    combined_html = ''
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(user_agent=HEADERS.get('User-Agent'))
        page = context.new_page()
        page.set_default_timeout(wait_time * 1000)
        popup_html: List[str] = []
        def _on_popup(pop):
            with contextlib.suppress(Exception):
                pop.wait_for_load_state('domcontentloaded', timeout=wait_time * 1000)
                popup_html.append(pop.content())
        page.on('popup', _on_popup)
        mp3_urls = set()
        def _on_response(resp):
            with contextlib.suppress(Exception):
                u = resp.url
                if '.mp3' in u.lower():
                    mp3_urls.add(u)
        page.on('response', _on_response)
        if debug is not None: debug.append('browser: goto')
        page.goto(url)
        with contextlib.suppress(Exception):
            page.wait_for_selector('h1, h2, a[download]', timeout=5000)
        if debug is not None: debug.append('browser: base selectors appeared')
        selectors_try = [
            'text="下载歌曲"',
            'text=下载歌曲',
            'button:has-text("下载")',
            'a:has-text("下载歌曲")',
            'a:has-text("下载")'
        ]
        clicked = False
        for sel in selectors_try:
            if clicked: break
            with contextlib.suppress(Exception):
                el = page.query_selector(sel)
                if el:
                    el.click(); clicked = True
                    if debug is not None: debug.append(f'browser: clicked {sel}')
        if not clicked:
            with contextlib.suppress(Exception):
                for btn in page.query_selector_all('button, a'):
                    txt = (btn.inner_text() or '').strip()
                    if '下载' in txt:
                        btn.click(); clicked = True; break
            if debug is not None and clicked: debug.append('browser: clicked fallback button')
        with contextlib.suppress(Exception):
            page.wait_for_timeout(2000)
        with contextlib.suppress(Exception):
            page.wait_for_selector('a[download], a[href$=".mp3" i]', timeout=4000)
        if debug is not None: debug.append(f'browser: mp3 candidates collected={len(mp3_urls)}')
        main_html = page.content()
        if popup_html:
            main_html += "\n<!-- POPUP_HTML_BEGIN -->\n" + "\n<!-- NEW_POPUP -->\n".join(popup_html) + "\n<!-- POPUP_HTML_END -->\n"
        if mp3_urls:
            main_html += "\n<!-- MP3_URLS: " + '|'.join(mp3_urls) + " -->\n"
        combined_html = main_html
        browser.close()
    return combined_html


def resolve_download(item: MusicSearchItem, timeout: int = 10, use_browser: Optional[bool] = None, collect_debug: bool = False) -> MusicSearchItem | tuple[MusicSearchItem, list]:
    if item.download_url:
        return (item, []) if collect_debug else item
    if use_browser is None:
        # 若未显式指定：
        #   没有环境变量 -> 默认启用浏览器模式
        #   有环境变量  -> 仅当其不是 0/false/off/no 时启用
        env_flag = os.environ.get('MUSIC_BROWSER')
        if env_flag is None:
            use_browser = True
        else:
            use_browser = env_flag.lower() not in ('0','false','off','no')
    debug: list = [] if collect_debug else []
    if collect_debug: debug.append(f'start: browser={use_browser}')
    browser_tried = False
    if use_browser:
        try:
            if collect_debug: debug.append('browser: attempt')
            browser_html = _browser_fetch_detail_interactive(item.page_url, debug=debug)
            browser_tried = True
            b_title, b_dl, b_cover = _parse_title_and_download_from_html(browser_html)
            if collect_debug: debug.append(f'browser: parsed title={b_title} dl={bool(b_dl)} cover={bool(b_cover)}')
            if b_title and b_title.strip() and b_title != item.title:
                item.title = b_title.strip()
            if b_dl:
                item.download_url = b_dl
            if b_cover and not item.cover_url:
                item.cover_url = b_cover
            if item.download_url:
                return (item, debug) if collect_debug else item
        except Exception as e:
            if collect_debug: debug.append(f'browser: error {e}')
    # fallback to plain HTML request
    try:
        if collect_debug: debug.append('plain: request')
        r = requests.get(item.page_url, headers=HEADERS, timeout=timeout)
        r.raise_for_status()
        html = r.text
    except Exception as e:
        if collect_debug: debug.append(f'plain: error {e}')
        return (item, debug) if collect_debug else item
    title, dl, cover = _parse_title_and_download_from_html(html)
    if collect_debug: debug.append(f'plain: parsed title={title} dl={bool(dl)} cover={bool(cover)}')
    if title and title.strip() and title != item.title:
        item.title = title.strip()
    if dl:
        item.download_url = dl
    if cover and not item.cover_url:
        item.cover_url = cover
    if item.download_url:
        return (item, debug) if collect_debug else item
    # legacy single a[download$=".mp3"]
    try:
        soup = BeautifulSoup(html, 'html.parser')
        a = soup.select_one('a[download$=".mp3" i]')
        if a:
            href = a.get('href') or ''
            if href:
                item.download_url = href if href.startswith('http') else urllib.parse.urljoin(BASE, href)
                if collect_debug: debug.append('legacy: matched download attr')
    except Exception as e:
        if collect_debug: debug.append(f'legacy: error {e}')
    return (item, debug) if collect_debug else item


def download_to_library(url: str, title: str, library_root: str) -> str:
    os.makedirs(library_root, exist_ok=True)
    safe = _sanitize_filename(title)
    # ensure extension
    if not re.search(r'\.(mp3|m4a|aac|wav|flac|ogg|opus)$', safe, re.I):
        safe += '.mp3'
    target = os.path.join(library_root, safe)
    # stream download
    with requests.get(url, headers=HEADERS, timeout=15, stream=True) as resp:
        resp.raise_for_status()
        total = int(resp.headers.get('Content-Length') or 0)
        written = 0
        with open(target, 'wb') as f:
            for chunk in resp.iter_content(chunk_size=8192):
                if not chunk:
                    continue
                f.write(chunk)
                written += len(chunk)
                # optional: early abort if file suspiciously large (>100MB)
                if written > 100 * 1024 * 1024:
                    break
    return target


def list_tracks(library_root: str):
    exts = {'.mp3','.wav','.flac','.m4a','.aac','.ogg','.oga','.opus','.mp4','.webm'}
    out = []
    if not os.path.isdir(library_root):
        return out
    for name in sorted(os.listdir(library_root)):
        p = os.path.join(library_root, name)
        if not os.path.isfile(p):
            continue
        ext = os.path.splitext(name)[1].lower()
        if ext in exts:
            out.append({'name': name, 'url': f'/uploaded/music/{urllib.parse.quote(name)}'})
    return out

__all__ = ['search','resolve_download','download_to_library','list_tracks','MusicSearchItem']
