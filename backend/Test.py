"""简单歌曲链接爬虫 & 二级下载链接抓取

用法：
	1) 交互模式：
			 python Test.py
			 # 输入关键词后显示列表，再输入序号获取该歌曲下载链接
	2) 命令行直接搜索：
			 python Test.py 夜曲          # 仅列出搜索结果
			 python Test.py 夜曲 1        # 列出并直接抓取第 1 条结果详细页的 mp3 下载链接

功能：
	- 搜索页：https://www.gequbao.com/s/<关键词>
		抓取 class="music-link d-block" 的 <a>，列出标题与地址
	- 详情页：进入所选歌曲链接，查找 id="btn-download-mp3" 的 <a>，输出其 href（歌曲 mp3 链接）

注意：
	- 脚本仅供学习演示，请勿高频或大规模抓取。
	- 若站点结构调整，需要更新选择器。
"""

from __future__ import annotations

import sys
import time
import urllib.parse
import re
import contextlib
import os
from dataclasses import dataclass
from typing import List, Optional, Tuple

import requests
from bs4 import BeautifulSoup

BASE = "https://www.gequbao.com"
SEARCH = BASE + "/s/"  # 之后拼接 URL 编码后的关键词

HEADERS = {
	"User-Agent": (
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
		"(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
	),
	"Accept-Language": "zh-CN,zh;q=0.9",
	"Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
	"Connection": "close",
	"Upgrade-Insecure-Requests": "1",
	"DNT": "1",
	"Referer": BASE + "/"
}

DEBUG_MODE = any(arg in ("-d", "--debug") for arg in sys.argv)
BROWSER_MODE = any(arg in ("-b", "--browser") for arg in sys.argv)
OUTPUT_DIR = 'html_dump'
os.makedirs(OUTPUT_DIR, exist_ok=True)

# ---------------- Browser helper (placed early to avoid NameError) -----------------
def browser_get_html(url: str, wait_selector: str = '', wait_time: float = 10.0) -> str:
	"""使用 Playwright 轻量获取动态渲染后的 HTML。

	注意：首次使用需安装浏览器内核：
		python -m playwright install
	"""
	try:
		from playwright.sync_api import sync_playwright
	except ImportError:
		raise RuntimeError('缺少 playwright，请先安装: pip install playwright && python -m playwright install')
	html = ''
	with sync_playwright() as p:
		browser = p.chromium.launch(headless=True)
		context = browser.new_context(user_agent=HEADERS.get('User-Agent'))
		page = context.new_page()
		page.set_default_timeout(wait_time * 1000)
		page.goto(url)
		if wait_selector:
			with contextlib.suppress(Exception):
				page.wait_for_selector(wait_selector, timeout=wait_time * 1000)
		# 额外等待少量时间处理懒加载
		with contextlib.suppress(Exception):
			page.wait_for_timeout(500)
		html = page.content()
		browser.close()
	return html

def browser_fetch_detail_interactive(url: str, wait_time: float = 12.0) -> str:
	"""进入详情页后模拟点击“下载歌曲”按钮/链接，等待弹出内容，再返回最终 HTML。

	尝试步骤：
	  1. 访问页面，等待基本元素。
	  2. 查找包含“下载歌曲”文本的按钮/链接/元素并点击。
	  3. 监听弹出窗口（popup）及页面内新增的 a[download] 或 mp3 链接。
	  4. 最终返回主页面 content（必要时拼接 popup 的 HTML 注释追加末尾）。
	"""
	try:
		from playwright.sync_api import sync_playwright
	except ImportError:
		raise RuntimeError('缺少 playwright，请先安装: pip install playwright && python -m playwright install')
	combined_html = ''
	with sync_playwright() as p:
		browser = p.chromium.launch(headless=True)
		context = browser.new_context(user_agent=HEADERS.get('User-Agent'))
		page = context.new_page()
		page.set_default_timeout(wait_time * 1000)
		popup_html = []
		def _on_popup(pop):
			try:
				pop.wait_for_load_state('domcontentloaded', timeout=wait_time * 1000)
				popup_html.append(pop.content())
			except Exception:
				pass
		page.on('popup', _on_popup)
		mp3_urls = set()
		def _on_response(resp):
			try:
				u = resp.url
				if '.mp3' in u.lower():
					mp3_urls.add(u)
			except Exception:
				pass
		page.on('response', _on_response)
		page.goto(url)
		with contextlib.suppress(Exception):
			page.wait_for_selector('h1, h2, a[download]', timeout=5000)
		# 点击“下载歌曲”相关元素
		selectors_try = [
			'text="下载歌曲"',
			'text=下载歌曲',
			'button:has-text("下载")',
			'a:has-text("下载歌曲")',
			'a:has-text("下载")'
		]
		clicked = False
		for sel in selectors_try:
			try:
				el = page.query_selector(sel)
				if el:
					el.click()
					clicked = True
					break
			except Exception:
				continue
		# 若未点击成功，尝试通过 inner text 搜索所有按钮
		if not clicked:
			try:
				for btn in page.query_selector_all('button, a'):
					txt = (btn.inner_text() or '').strip()
					if '下载' in txt:
						with contextlib.suppress(Exception):
							btn.click(); clicked = True; break
			except Exception:
				pass
		# 等待弹窗或新内容渲染
		with contextlib.suppress(Exception):
			page.wait_for_timeout(1500)
		# 再等待可能出现的下载链接
		with contextlib.suppress(Exception):
			page.wait_for_selector('a[download], a[href$=".mp3" i]', timeout=4000)
		# 汇总 HTML
		main_html = page.content()
		if popup_html:
			main_html += "\n<!-- POPUP_HTML_BEGIN -->\n" + "\n<!-- NEW_POPUP -->\n".join(popup_html) + "\n<!-- POPUP_HTML_END -->\n"
		# 若捕获到 mp3 请求，附加注释
		if mp3_urls:
			main_html += "\n<!-- MP3_URLS: " + '|'.join(mp3_urls) + " -->\n"
		combined_html = main_html
		browser.close()
	return combined_html


@dataclass
class MusicLink:
	text: str
	url: str


def fetch_music_links(keyword: str, timeout: int = 10) -> List[MusicLink]:
	"""抓取搜索结果中的歌曲链接列表。

	:param keyword: 歌曲名称关键词
	:param timeout: 请求超时时间 (秒)
	:return: MusicLink 列表
	"""
	if not keyword.strip():
		return []
	q = urllib.parse.quote(keyword.strip())
	url = SEARCH + q
	if BROWSER_MODE:
		html = browser_get_html(url, wait_selector='a.music-link.d-block')
		# 保存搜索结果页面
		_search_path = os.path.join(OUTPUT_DIR, f'search_{urllib.parse.quote(keyword)}.html')
		with open(_search_path, 'w', encoding='utf-8') as f: f.write(html)
		soup = BeautifulSoup(html, 'html.parser')
	else:
		resp = requests.get(url, headers=HEADERS, timeout=timeout, allow_redirects=True)
		resp.raise_for_status()
		html = resp.text
		_search_path = os.path.join(OUTPUT_DIR, f'search_{urllib.parse.quote(keyword)}.html')
		with open(_search_path, 'w', encoding='utf-8') as f: f.write(html)
		soup = BeautifulSoup(html, 'html.parser')
	# class 同时包含 music-link 和 d-block
	anchors = soup.select('a.music-link.d-block')
	results: List[MusicLink] = []
	for a in anchors:
		href = a.get('href') or ''
		if not href:
			continue
		# 站点可能返回相对路径，补全为绝对 URL
		full_url = href if href.startswith('http') else urllib.parse.urljoin(BASE, href)
		text = (a.get_text(strip=True) or '')
		results.append(MusicLink(text=text, url=full_url))
	return results


def fetch_title_and_download(song_page_url: str, timeout: int = 10) -> Tuple[Optional[str], Optional[str]]:
	"""抓取歌曲标题以及与标题匹配的下载链接（内部复用 HTML 解析函数）。"""
	if BROWSER_MODE:
		html = browser_get_html(song_page_url, wait_selector='h1, h2, a[download]')
	else:
		resp = requests.get(song_page_url, headers=HEADERS, timeout=timeout, allow_redirects=True)
		resp.raise_for_status()
		html = resp.text
	return parse_title_and_download_from_html(html)


def parse_title_and_download_from_html(html: str) -> Tuple[Optional[str], Optional[str]]:
	"""在已获取的 HTML 上解析标题与下载链接。"""
	soup = BeautifulSoup(html, 'html.parser')
	h1 = soup.select_one('h1.badge.badge-light-green')
	title = h1.get_text(strip=True) if h1 else None
	if not title:
		alt = soup.select_one('h1, h2')
		if alt:
			title = alt.get_text(strip=True) or None
	if not title:
		meta = soup.select_one('meta[property="og:title"]')
		if meta and meta.get('content'):
			title = meta.get('content').strip()
	download_url: Optional[str] = None
	expect_attr = f"{title}.mp3" if title else None
	a_tag = None
	if expect_attr:
		a_tag = soup.select_one(f'a[download="{expect_attr}"]')
	if not a_tag:
		for a in soup.select('a[download]'):
			dval = (a.get('download') or '').strip()
			if dval.lower().endswith('.mp3'):
				a_tag = a
				break
	if a_tag:
		href = a_tag.get('href') or ''
		if href:
			download_url = href if href.startswith('http') else urllib.parse.urljoin(BASE, href)
	if not download_url:
		# 正则兜底：匹配页面里出现的 .mp3 URL
		m = re.search(r"https?://[^\s\"']+\.mp3", html)
		if m:
			download_url = m.group(0)
	# Debug: 列出所有带 download 属性的 a
	# 若需要仍可通过 DEBUG_MODE 查看 a[download] 简要数量
	if DEBUG_MODE:
		try:
			soup = BeautifulSoup(html, 'html.parser')
			count_dl = len(soup.select('a[download]'))
			print(f'[DEBUG] a[download] 数量: {count_dl}')
		except Exception:
			pass
	return title, download_url


def main():
	# 命令行参数解析
	if len(sys.argv) > 1:
		# 最后一个若是纯数字视为想直接获取该序号下载链接
		maybe_index = None
		if len(sys.argv) > 2 and sys.argv[-1].isdigit():
			maybe_index = int(sys.argv[-1])
			keyword = ' '.join(sys.argv[1:-1])
		else:
			keyword = ' '.join(sys.argv[1:])
		keyword = keyword.strip()
	else:
		keyword = input('请输入歌曲名称关键词: ').strip()
		maybe_index = None
	if not keyword:
		print('未输入关键词，退出。')
		return
	start = time.time()
	try:
		links = fetch_music_links(keyword)
	except requests.HTTPError as e:
		print('HTTP 错误:', e)
		return
	except requests.RequestException as e:
		print('网络请求失败:', e)
		return
	cost = (time.time() - start) * 1000
	if not links:
		print('未找到结果。 (耗时 %.0f ms)' % cost)
		return
	print('找到 %d 条结果 (耗时 %.0f ms)；搜索页已保存至 html_dump 目录。' % (len(links), cost))
	for i, m in enumerate(links, 1):
		print(f'{i:02d}. {m.text} -> {m.url}')

	# 如果命令行指定了序号，或交互模式中选择
	if maybe_index is None:
		choose = input('\n输入要获取下载链接的序号(直接回车跳过): ').strip()
		if choose.isdigit():
			maybe_index = int(choose)
	if maybe_index is None:
		return  # 用户选择跳过
	if not (1 <= maybe_index <= len(links)):
		print('无效的序号。')
		return
	target = links[maybe_index - 1]
	print(f'\n抓取详情页: {target.url}')
	# 先获取原始 HTML 并完整打印，便于检查结构
	try:
		if BROWSER_MODE:
			# 交互模式：点击“下载”
			html = browser_fetch_detail_interactive(target.url)
			status_info = 'browser-interactive'
		else:
			detail_resp = requests.get(target.url, headers=HEADERS, timeout=15, allow_redirects=True)
			detail_resp.raise_for_status()
			html = detail_resp.text
			status_info = f'status={detail_resp.status_code} final={detail_resp.url}'
	except requests.HTTPError as e:
		print('详情页 HTTP 错误:', e); return
	except requests.RequestException as e:
		print('请求详情页失败:', e); return

	# 保存详情页 HTML 到文件
	# 先尝试简单标题提取用于命名
	_tmp_title_match = re.search(r'<title>(.*?)</title>', html, re.IGNORECASE | re.DOTALL)
	_slug_base = _tmp_title_match.group(1).strip() if _tmp_title_match else 'detail'
	_slug_base = re.sub(r'[^0-9A-Za-z\u4e00-\u9fa5]+', '_', _slug_base)[:80] or 'detail'
	_detail_path = os.path.join(OUTPUT_DIR, f'detail_{maybe_index}_{_slug_base}.html')
	with open(_detail_path, 'w', encoding='utf-8') as f:
		f.write(html)
	print(f'详情页已保存: {_detail_path} ({status_info}, length={len(html)})')
	if DEBUG_MODE:
		print('[DEBUG] 未打印 HTML 正文，如需查看请打开保存的文件。')

	# 解析
	title, dl = parse_title_and_download_from_html(html)
	if title:
		print('标题:', title)
	else:
		print('未解析到标题(h1.badge.badge-light-green)。')
	if not dl:
		print('未找到匹配的 mp3 下载链接 (a[download="标题.mp3"])。')
		return
	print('mp3 下载链接:', dl)
	# 将下载链接追加保存到一个文本文件
	with open(os.path.join(OUTPUT_DIR, 'download_links.txt'), 'a', encoding='utf-8') as f:
		f.write(f'{keyword}\t{title or "(no-title)"}\t{dl}\n')


if __name__ == '__main__':
	if BROWSER_MODE:
		print('已启用浏览器模式 (-b)。首次运行需执行: python -m playwright install')
	main()

