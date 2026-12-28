"""Safari-engine mobile checks using isolated data, never the live catalog."""
from pathlib import Path
import unittest
from playwright.sync_api import sync_playwright, expect
from support import Sandbox, PASSWORD, catalog_db


class MobileTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.webkit.launch()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def test_iphone_layouts_and_touch_journeys(self):
        with Sandbox() as sandbox:
            for width, height in ((393, 852), (430, 932), (402, 874), (440, 956), (852, 393)):
                with self.subTest(viewport=(width, height)):
                    context = self.browser.new_context(
                        viewport={"width": width, "height": height},
                        is_mobile=True, has_touch=True, device_scale_factor=3,
                        reduced_motion="reduce",
                    )
                    try:
                        page = context.new_page()
                        errors = []
                        page.on("pageerror", lambda error: errors.append(str(error)))
                        for path in ("index.html", "randomizer.html", "admin.html"):
                            page.goto(sandbox.url + "/" + path)
                            if path == "admin.html":
                                page.locator("#password").fill(PASSWORD)
                                page.get_by_role("button", name="Unlock").tap()
                                expect(page.locator("#adminPanel")).to_be_visible()
                                expect(page.locator("#resultCount")).to_have_text("3 games")
                            else:
                                expect(page.locator(".combo-options button").first).to_be_attached()
                                combo = page.locator(".filter-combo").first
                                combo.locator(".combo-toggle").tap()
                                expect(combo.locator(".combo-panel")).to_be_visible()
                                if width < 600:
                                    size = combo.locator(".combo-search").evaluate("el => parseFloat(getComputedStyle(el).fontSize)")
                                    self.assertGreaterEqual(size, 16)
                                combo.locator('.combo-option[data-value="4"]').tap()
                                expect(combo.locator(".combo-panel")).to_be_hidden()
                                combo.locator(".combo-toggle").tap()
                                page.keyboard.press("Escape")
                                expect(combo.locator(".combo-panel")).to_be_hidden()
                                if path == "randomizer.html":
                                    page.get_by_role("button", name="Pull the randomizer handle").tap()
                                    expect(page.locator("#winnerCard")).to_be_visible(timeout=1000)
                                    expect(page.locator("#slotReel")).not_to_have_class("spinning")
                                else:
                                    expect(page.locator("#resultCount")).to_have_text("2 games")
                            self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
                            if width < 600 and path != "randomizer.html":
                                self.assertTrue(page.locator("table").evaluate("el => el.scrollWidth <= innerWidth"))
                                expect(page.get_by_role("table")).to_be_visible()
                            folder = Path("test-results/mobile")
                            folder.mkdir(parents=True, exist_ok=True)
                            page.screenshot(path=str(folder / f"{width}-{path}.png"), full_page=True)
                        self.assertEqual(errors, [])
                    finally:
                        context.close()

    def test_long_titles_and_large_text(self):
        with Sandbox() as sandbox:
            game = catalog_db.load_seed_games()[0]
            game["name"] = "Very long board game title " + "Extraordinary" * 8
            catalog_db.replace_games([game])
            context = self.browser.new_context(viewport={"width": 393, "height": 852}, is_mobile=True, has_touch=True, reduced_motion="reduce")
            try:
                page = context.new_page()
                for path in ("index.html", "randomizer.html"):
                    page.goto(sandbox.url + "/" + path)
                    expect(page.locator(".combo-options button").first).to_be_attached()
                    page.add_style_tag(content="html { font-size: 24px; }")
                    if path == "randomizer.html":
                        page.locator("#randomize").tap()
                        expect(page.locator("#winnerCard")).to_be_visible()
                    self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
            finally:
                context.close()
